import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const read = name => readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText).toString('base64');
const adapterUrl = moduleUrl(await read('file-adapter'));
const storageKeysUrl = moduleUrl(await read('storage-keys'));
const adapterHelpers = await import(adapterUrl);
const { ok, err } = adapterHelpers;
const { GRAPH_STORAGE_PREFIX } = await import(storageKeysUrl);
const { createFSAAdapter } = await import(moduleUrl((await read('file-system')).replace("'./file-adapter'", JSON.stringify(adapterUrl))));
const storageUrl = moduleUrl((await read('data/storage'))
  .replace("'../file-adapter'", JSON.stringify(adapterUrl))
  .replace("'../storage-keys'", JSON.stringify(storageKeysUrl)));
const { createStorageAdapter } = await import(storageUrl);
const { createHarmonyAdapter } = await import(moduleUrl((await read('fs-harmony'))
  .replace("'./file-adapter'", JSON.stringify(adapterUrl))
  .replace("'./data/storage'", JSON.stringify(storageUrl))));
const mobileSource = (await read('fs-mobile')).replace(/^import .+;\r?\n/gm, '').replace(/^export /gm, '');
const mobileFactory = new Function('Filesystem', 'Capacitor', 'registerPlugin', ...Object.keys(adapterHelpers),
  ts.transpileModule(mobileSource, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText + '\nreturn createCapacitorAdapter;');

const absent = () => new DOMException('File not found', 'NotFoundError');

function directory({ failsRemoval, afterWrite } = {}) {
  const files = new Map(), folders = new Map();
  const addFile = (name, content) => {
    const state = { bytes: Buffer.from(content) };
    const handle = {
      name,
      async isSameEntry(other) { return other === handle; },
      async getFile() { return new File([state.bytes], name); },
      async createWritable() {
        let pending;
        return {
          async write(value) { pending = Buffer.from(value); },
          async close() { state.bytes = pending; afterWrite?.(name, state); },
          async abort() { pending = undefined; },
        };
      },
    };
    files.set(name, { handle, state });
    return state;
  };
  return {
    files, folders, addFile,
    async getFileHandle(name, { create = false } = {}) {
      if (folders.has(name)) throw new DOMException('Destination is a directory', 'TypeMismatchError');
      if (create && !files.has(name)) addFile(name, '');
      if (!files.has(name)) throw absent();
      return files.get(name).handle;
    },
    async getDirectoryHandle(name, { create = false } = {}) {
      if (files.has(name)) throw new DOMException('Destination is a file', 'TypeMismatchError');
      if (create && !folders.has(name)) folders.set(name, directory());
      if (!folders.has(name)) throw absent();
      return folders.get(name);
    },
    async removeEntry(name) {
      if (failsRemoval?.(name)) throw new Error(failsRemoval(name));
      if (!files.delete(name)) throw absent();
    },
    content(name) { return files.get(name)?.state.bytes.toString('utf8'); },
  };
}

test('browser folders keep both graphs on a conflict and transfer the exact source bytes', async () => {
  const root = directory(), source = directory(), target = directory();
  root.folders.set('源', source);
  root.folders.set('目标', target);
  const original = '\uFEFF{ "nodes": [{"id":"原内容"}] }\r\n';
  source.addFile('标题.json', original);
  target.addFile('标题.json', 'Malformed data is still a file');
  const adapter = createFSAAdapter(() => root);

  assert.deepEqual(await adapter.moveFile('源/标题.json', '目标'), err('Destination already exists'));
  assert.equal(source.content('标题.json'), original);
  assert.equal(target.content('标题.json'), 'Malformed data is still a file');
  assert.deepEqual(await adapter.moveFile('源/标题.json', '源'), ok(true));

  target.files.delete('标题.json');
  assert.deepEqual(await adapter.moveFile('源/标题.json', '目标'), ok(true));
  assert.equal(source.content('标题.json'), undefined);
  assert.equal(target.content('标题.json'), original);
  assert.deepEqual(await adapter.renameFile('目标/标题.json', '改名'), ok(true));
  assert.equal(target.content('改名.json'), original);
});

test('browser folders roll back failed transfers and preserve a destination that has changed', async () => {
  let sourceLocked = true, targetLocked = false, outsideChange = false;
  const root = directory(), source = directory({ failsRemoval: () => sourceLocked && '源文件正在使用' });
  const target = directory({
    failsRemoval: () => targetLocked && '目标副本正在使用',
    afterWrite: (_name, state) => { if (outsideChange) state.bytes = Buffer.from('outside change'); },
  });
  root.folders.set('源', source);
  root.folders.set('目标', target);
  source.addFile('移动.json', '{}');
  const adapter = createFSAAdapter(() => root);
  assert.deepEqual(await adapter.moveFile('源/移动.json', '目标'), err('源文件正在使用'));
  assert.equal(source.content('移动.json'), '{}');
  assert.equal(target.content('移动.json'), undefined);

  targetLocked = true;
  const failedCleanup = await adapter.moveFile('源/移动.json', '目标');
  assert.equal(failedCleanup.ok, false);
  assert.match(failedCleanup.error, /源文件正在使用.*目标副本正在使用/);
  assert.equal(source.content('移动.json'), '{}');
  assert.equal(target.content('移动.json'), '{}');

  sourceLocked = targetLocked = false;
  outsideChange = true;
  target.files.delete('移动.json');
  assert.equal((await adapter.moveFile('源/移动.json', '目标')).ok, false);
  assert.equal(source.content('移动.json'), '{}');
  assert.equal(target.content('移动.json'), 'outside change');
});

test('two browser transfers to a common destination leave the losing source intact', async () => {
  const root = directory(), left = directory(), right = directory(), target = directory();
  root.folders.set('left', left); root.folders.set('right', right); root.folders.set('target', target);
  left.addFile('graph.json', '{"nodes":[1]}');
  right.addFile('graph.json', '{"nodes":[2]}');
  const adapter = createFSAAdapter(() => root);
  const results = await Promise.all([
    adapter.moveFile('left/graph.json', 'target'),
    adapter.moveFile('right/graph.json', 'target'),
  ]);
  assert.deepEqual(results, [ok(true), err('Destination already exists')]);
  assert.equal(left.content('graph.json'), undefined);
  assert.equal(right.content('graph.json'), '{"nodes":[2]}');
  assert.equal(target.content('graph.json'), '{"nodes":[1]}');
});

test('browser transfers serialize two requests to move the same source', async () => {
  const root = directory(), source = directory(), left = directory(), right = directory();
  root.folders.set('source', source); root.folders.set('left', left); root.folders.set('right', right);
  source.addFile('graph.json', '{}');
  const adapter = createFSAAdapter(() => root);
  const results = await Promise.all([
    adapter.moveFile('source/graph.json', 'left'),
    adapter.moveFile('source/graph.json', 'right'),
  ]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.deepEqual(results.find(result => !result.ok), err('Source not found'));
  assert.deepEqual([left.content('graph.json'), right.content('graph.json')].filter(Boolean), ['{}']);
  assert.equal(source.content('graph.json'), undefined);
});

test('local storage protects existing and same-path graphs and rolls back a failed source removal', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const key = name => GRAPH_STORAGE_PREFIX + name;
  const storage = new Map([[key('一/同名.json'), '{}'], [key('二/同名.json'), '']]);
  let locked = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: name => storage.get(name) ?? null,
    setItem: (name, content) => storage.set(name, content),
    removeItem(name) {
      if (name === key('一/同名.json') && locked) throw new Error('Storage is locked');
      storage.delete(name);
    },
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const adapter = createStorageAdapter();
  assert.deepEqual(await adapter.readFile('二/同名.json'), ok(''));
  assert.deepEqual(await adapter.moveFile('一/同名.json', '一'), ok(true));
  assert.deepEqual(await adapter.renameFile('一/同名.json', '同名.json'), ok(true));
  assert.deepEqual(await adapter.moveFile('一/同名.json', '二'), err('Destination already exists'));
  assert.equal(storage.get(key('二/同名.json')), '');
  locked = true;
  assert.deepEqual(await adapter.moveFile('一/同名.json', '三'), err('Storage is locked'));
  assert.equal(storage.get(key('一/同名.json')), '{}');
  assert.equal(storage.has(key('三/同名.json')), false);
  locked = false;
  assert.deepEqual(await adapter.moveFile('一/同名.json', '三'), ok(true));
  assert.equal(storage.has(key('一/同名.json')), false);
  assert.equal(storage.get(key('三/同名.json')), '{}');
});

function mobileStorage(move, available = true) {
  const calls = [], fallbacks = [];
  const filesystem = new Proxy({}, { get: (_, method) => { fallbacks.push(method); } });
  const capacitor = { isPluginAvailable: name => name === 'GraphStorage' && available };
  const register = name => {
    assert.equal(name, 'GraphStorage');
    return { async move(paths) { calls.push(paths); return move(paths); } };
  };
  const adapter = mobileFactory(filesystem, capacitor, register, ...Object.values(adapterHelpers))();
  return { adapter, calls, fallbacks };
}

test('mobile app storage sends normalized paths to the native graph move and reports its failures', async () => {
  const { adapter, calls, fallbacks } = mobileStorage(({ to }) => {
    if (to === 'target/图.json') throw new Error('Destination already exists');
    if (to === 'source/新名.json') throw new Error('Original is locked (Unable to remove destination: Copy is locked)');
  });
  assert.deepEqual(await adapter.moveFile('source/图.json', 'target'), err('Destination already exists'));
  assert.deepEqual(await adapter.moveFile('source/图.json', 'source'), ok(true));
  const failure = await adapter.renameFile('source/图.json', '新名.json');
  assert.equal(failure.ok, false);
  assert.match(failure.error, /Original is locked.*Copy is locked/);
  assert.deepEqual(await adapter.renameFile('source/图.json', '../图'), err('Invalid file path'));
  assert.deepEqual(await adapter.moveFile('source/图.json', '../target'), err('Invalid file path'));
  assert.deepEqual(calls, [
    { from: 'source/图.json', to: 'target/图.json' },
    { from: 'source/图.json', to: 'source/图.json' },
    { from: 'source/图.json', to: 'source/新名.json' },
  ]);
  assert.deepEqual(fallbacks, []);
});

test('mobile app storage rejects moves when no non-overwriting bridge is present', async () => {
  const { adapter, calls, fallbacks } = mobileStorage(() => {}, false);
  assert.deepEqual(await adapter.moveFile('source/graph.json', 'target'), err('当前设备无法安全移动文件'));
  assert.deepEqual(calls, []);
  assert.deepEqual(fallbacks, []);
});

test('Harmony uses the same exact-byte, no-replace transfer as local storage', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const key = name => GRAPH_STORAGE_PREFIX + name;
  const storage = new Map([[key('source/A.json'), ' { "nodes": [] }\n'], [key('target/A.json'), 'existing']]);
  let locked = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: name => storage.get(name) ?? null,
    setItem: (name, content) => storage.set(name, content),
    removeItem(name) {
      if (locked && name === key('source/A.json')) throw Error('locked');
      storage.delete(name);
    },
  } });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'localStorage', original); else delete globalThis.localStorage; });
  const adapter = createHarmonyAdapter();
  assert.deepEqual(await adapter.moveFile('source/A.json', 'target'), err('Destination already exists'));
  assert.equal(storage.get(key('target/A.json')), 'existing');
  storage.delete(key('target/A.json'));
  locked = true;
  assert.deepEqual(await adapter.moveFile('source/A.json', 'target'), err('locked'));
  assert.equal(storage.get(key('source/A.json')), ' { "nodes": [] }\n');
  assert.equal(storage.has(key('target/A.json')), false);
  locked = false;
  assert.deepEqual(await adapter.moveFile('source/A.json', 'target'), ok(true));
  assert.equal(storage.get(key('target/A.json')), ' { "nodes": [] }\n');
  assert.equal(storage.has(key('source/A.json')), false);
});
