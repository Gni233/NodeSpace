import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
let ts;
try { ts = require('typescript'); } catch { /* Node 24 can import the TS module directly. */ }
const source = name => readFile(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
const url = code => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(code, {
  compilerOptions: { module: ts.ModuleKind.ESNext },
}).outputText).toString('base64');
const adapterUrl = ts ? url(await source('file-adapter')) : new URL('../src/file-adapter.ts', import.meta.url).href;
const { createFileWithFallback, ok, err } = await import(adapterUrl);
const { WorkspaceMutationCoordinator } = await import(ts ? url(await source('workspace-mutation-coordinator')) : new URL('../src/workspace-mutation-coordinator.ts', import.meta.url).href);

function store(files) {
  return {
    files: new Map(Object.entries(files)),
    async listFiles() { return ok([...this.files.keys()].map(name => ({ name, kind: 'file', children: [] }))); },
    async readFile(path) { return ok(this.files.get(path) ?? null); },
    async writeFile(path, data) { this.files.set(path, data); return ok(true); },
    async deleteFile(path) { this.files.delete(path); return ok(true); },
  };
}
test('the actual file-tree new callback refuses same-name creation and stays in the current view on rejection', async () => {
  const main = (await source('main')).replace(/\r\n/g, '\n');
  const callbackText = main.match(/onNewFile: (async \(path\) => \{[\s\S]+?\n    \}),\n    onDeleteFile:/)[1];
  const js = ts ? ts.transpileModule('const callback = ' + callbackText, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
    : 'const callback = ' + callbackText.replace('empty: GraphData', 'empty');
  const adapter = store({ 'A.json': '{"nodes":[{"id":"keep"}]}' });
  const navigated = [], errors = [];
  const workspaceMutations = new WorkspaceMutationCoordinator(() => ({adapter,scope:null,paused:false}));
  const callback = new Function('blockForTextDraft','presetDefaults','DEFAULT_SETTINGS','workspaceMutations','writeNewGraphInLease','refreshFileTree','openTab','reportWorkbenchActionError',
    js + '; return callback;')(
    () => false, {}, {}, workspaceMutations,
    async (lease, dest, path, graph) => {
      assert.equal(lease.isCurrent(), true);
      const result = await createFileWithFallback(dest, path, JSON.stringify(graph));
      if (!result.ok || result.value !== 'created') throw Error('cannot create');
    },
    async () => {}, async path => navigated.push(path), error => errors.push(error));
  await callback('A.json');
  assert.equal(JSON.parse(adapter.files.get('A.json')).nodes[0].id, 'keep');
  assert.equal(navigated.length, 0);
  assert.equal(errors.length, 1);
  await callback('B.json');
  assert.deepEqual(navigated, ['B.json']);
});
test('workspace switch cannot cross pending create/move or start a new operation while picking', async () => {
  const main = (await source('main')).replace(/\r\n/g, '\n');
  const save = main.match(/  const saveBeforeWorkspaceSwitch = async \(\) => \{[\s\S]*?\n  \};/)[0];
  const js = ts ? ts.transpileModule(save, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText : save;
  const state = new WorkspaceMutationCoordinator(() => ({adapter:null,scope:null,paused:false}));
  const saveBefore = new Function('workspaceMutations','showToast','flushAllGraphs','hasActiveTextDraft','markdownSourceEditor',
    js + '; return saveBeforeWorkspaceSwitch;')(state, () => {}, async () => true, () => false, undefined);
  let release;
  const pending = state.run(() => new Promise(resolve => release = resolve));
  assert.equal(await saveBefore(), false);
  assert.equal(state.tryBeginSwitch(), null);
  release(); await pending;
  const releaseSwitch = state.tryBeginSwitch();
  assert.ok(releaseSwitch);
  await assert.rejects(state.run(async () => assert.fail('new operation while picking')), /资料库正在切换/);
  assert.equal(await saveBefore(), true); // queued saves still drain
  releaseSwitch();
  await assert.rejects(state.run(async () => { throw Error('disk'); }), /disk/);
  assert.equal(await saveBefore(), true);
});
test('fallback refuses a path whose bytes cannot be decoded but metadata exists', async () => {
  const adapter = store({});
  adapter.statFile = async () => ok({ size: 10, mtime: 1 });
  assert.deepEqual(await createFileWithFallback(adapter, 'A.json', 'replacement'), ok('exists'));
  assert.equal(adapter.files.size, 0);
  adapter.statFile = async () => err('denied');
  assert.equal((await createFileWithFallback(adapter, 'A.json', 'replacement')).ok, false);
  adapter.statFile = async () => ok(null);
  assert.deepEqual(await createFileWithFallback(adapter, 'A.json', 'fresh'), ok('created'));
});
