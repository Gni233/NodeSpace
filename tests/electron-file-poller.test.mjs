import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import fsSync from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';

const { createFilePoller } = createRequire(import.meta.url)('../electron/file-poller.cjs');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const ioError = code => Object.assign(new Error(code), { code });
const fileEntry = name => ({ name, isSymbolicLink: () => false, isDirectory: () => false, isFile: () => true });
const directoryEntry = name => ({ name, isSymbolicLink: () => false, isDirectory: () => true, isFile: () => false });
const fakeStat = (mtimeMs = 1, size = 20) => ({ mtimeMs, size, isSymbolicLink: () => false, isFile: () => true });

async function withDirectory(run) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nodespace-poller-test-'));
  try { await run(directory); }
  finally {
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('nodespace-poller-test-'));
    await fs.rm(resolved, { recursive: true, force: true });
  }
}

test('polling establishes a quiet baseline and detects modified, created and deleted graph and Vault resources', async () => withDirectory(async directory => {
  await fs.mkdir(path.join(directory, '资料'));
  await fs.mkdir(path.join(directory, '.obsidian'));
  await fs.mkdir(path.join(directory, 'node_modules'));
  const graph = path.join(directory, '想法.json'), note = path.join(directory, '资料', '原文.md'), audio = path.join(directory, '资料', '雨声.mp3');
  await fs.writeFile(graph, '{"nodes":[],"edges":[],"groups":[]}');
  await fs.writeFile(note, '# 原文\n保留所有空格  \n');
  await fs.writeFile(audio, 'audio');
  await fs.writeFile(path.join(directory, '.obsidian', 'config.json'), '{}');
  await fs.writeFile(path.join(directory, 'node_modules', 'ignored.json'), '{}');
  await fs.writeFile(path.join(directory, 'unrelated.txt'), 'ignored');
  const events = [];
  const poller = createFilePoller({ getRoots: () => [directory], onChange: (...event) => events.push(event) });
  const first = await poller.poll();
  assert.equal(first.files, 3);
  assert.deepEqual(events, []);
  await fs.writeFile(graph, '{"nodes":[{"id":"a"}],"edges":[],"groups":[]}');
  await fs.writeFile(path.join(directory, '资料', '新想法.md'), '# 新想法');
  await fs.unlink(audio);
  await poller.poll();
  assert.deepEqual(events.map(([file, , kind]) => [file, kind]).sort(), [
    ['想法.json', 'modified'], ['资料/新想法.md', 'created'], ['资料/雨声.mp3', 'deleted'],
  ].sort());
  assert.ok(events.every(([, root]) => root === directory));
  assert.equal(await fs.readFile(note, 'utf8'), '# 原文\n保留所有空格  \n');
  assert.equal((await poller.poll()).changes, 0);
  poller.stop();
}));

test('polling refreshes an externally replaced Vault note even when its size and mtime are preserved', async () => withDirectory(async directory => {
  const sourcePath = path.join(directory, 'note.md');
  const replacementPath = path.join(directory, 'replacement.tmp');
  await fs.mkdir(path.join(directory, '.obsidian'));
  const stale = '# Old heading\n\nBody stays the same.';
  const updated = '# New heading\n\nBody stays the same.';
  const originalDate = new Date('2020-01-01T12:00:00.000Z');
  await fs.writeFile(sourcePath, stale);
  await fs.utimes(sourcePath, originalDate, originalDate);
  const initial = await fs.lstat(sourcePath);

  const { createVaultScanner } = createRequire(import.meta.url)('../electron/vault-service.cjs');
  const scan = createVaultScanner();
  let index = scan(directory);
  assert.equal(index.notes[0].documentTitle, 'Old heading');
  const events = [];
  const poller = createFilePoller({ getRoots: () => [directory], onChange(file, root, kind) {
    events.push([file, kind]);
    index = scan(root);
  } });
  try {
    assert.equal((await poller.poll()).changes, 0);
    await fs.writeFile(replacementPath, updated);
    await fs.utimes(replacementPath, originalDate, originalDate);
    await fs.rename(replacementPath, sourcePath);
    const replaced = await fs.lstat(sourcePath);
    assert.deepEqual([replaced.size, replaced.mtimeMs], [initial.size, initial.mtimeMs]);
    assert.notEqual(replaced.ino, initial.ino);

    assert.equal((await poller.poll()).changes, 1);
    assert.deepEqual(events, [['note.md', 'modified']]);
    assert.equal(index.notes[0].documentTitle, 'New heading');
    assert.equal((await poller.poll()).changes, 0);
    assert.equal(await fs.readFile(sourcePath, 'utf8'), updated);
  } finally {
    poller.stop();
  }
}));

test('internal writes stay quiet while unrelated changes during writing are retained for the next poll', async () => withDirectory(async directory => {
  const own = path.join(directory, 'own.json'), external = path.join(directory, 'external.md'), removed = path.join(directory, 'removed.md');
  for (const file of [own, external, removed]) await fs.writeFile(file, 'before');
  const events = []; let writing = false;
  const poller = createFilePoller({ getRoots: () => [directory], isWriting: () => writing, onChange: (file, root, kind) => events.push([file, kind]) });
  await poller.poll(); writing = true;
  await fs.writeFile(own, 'saved by app');
  poller.remember(process.platform === 'win32' ? own.toUpperCase() : own, await fs.lstat(own));
  await fs.writeFile(external, 'external change with a different size');
  await fs.writeFile(path.join(directory, 'created.md'), 'created externally');
  await fs.unlink(removed);
  await poller.poll(); assert.deepEqual(events, []);
  writing = false; await poller.poll();
  assert.deepEqual(events.sort(), [['created.md', 'created'], ['external.md', 'modified'], ['removed.md', 'deleted']].sort());
  assert.equal((await poller.poll()).changes, 0);
  poller.stop();
}));

test('a completed app save wins over an older in-flight stat and overlapping ticks share one scan', async () => withDirectory(async directory => {
  const file = path.join(directory, '想法.json'); await fs.writeFile(file, 'before');
  const waiting = deferred(), release = deferred(), events = [];
  let hold = false;
  const io = { ...fs, async lstat(target) {
    const stat = await fs.lstat(target);
    if (hold && target === file) { waiting.resolve(); await release.promise; }
    return stat;
  } };
  const poller = createFilePoller({ getRoots: () => [directory], io, onChange: (...event) => events.push(event) });
  await poller.poll(); hold = true;
  const running = poller.poll(); await waiting.promise;
  assert.equal(poller.poll(), running);
  await fs.writeFile(file, 'new app content'); poller.remember(file, await fs.lstat(file));
  hold = false; release.resolve(); await running;
  await poller.poll(); assert.deepEqual(events, []);
  poller.stop();
}));

test('an app file created after directory enumeration is not mistaken for a deletion', async () => withDirectory(async directory => {
  const waiting = deferred(), release = deferred(), events = [];
  let hold = false;
  const io = { ...fs, async readdir(target, options) {
    const entries = await fs.readdir(target, options);
    if (hold) { waiting.resolve(); await release.promise; }
    return entries;
  } };
  const poller = createFilePoller({ getRoots: () => [directory], io, onChange: (...event) => events.push(event) });
  await poller.poll(); hold = true;
  const running = poller.poll(); await waiting.promise;
  const file = path.join(directory, 'new.json');
  await fs.writeFile(file, '{}'); poller.remember(file, await fs.lstat(file));
  hold = false; release.resolve(); await running; await poller.poll();
  assert.deepEqual(events, []);
  poller.stop();
}));

test('temporary permission failures preserve known files instead of reporting false deletions', async () => withDirectory(async directory => {
  const folder = path.join(directory, '资料'), file = path.join(folder, '原文.md');
  await fs.mkdir(folder); await fs.writeFile(file, 'before');
  let inaccessible = false;
  const events = [];
  const io = { ...fs, async readdir(target, options) {
    if (inaccessible && target === folder) throw ioError('EACCES');
    return fs.readdir(target, options);
  } };
  const poller = createFilePoller({ getRoots: () => [directory], io, onChange: (file, root, kind) => events.push([file, kind]) });
  await poller.poll(); inaccessible = true;
  await fs.writeFile(file, 'changed while inaccessible');
  await poller.poll(); assert.deepEqual(events, []);
  inaccessible = false; await poller.poll();
  assert.deepEqual(events, [['资料/原文.md', 'modified']]);
  poller.stop();
}));

test('nested allowed roots scan once and metadata I/O remains bounded', async () => {
  const root = path.resolve(os.tmpdir(), 'nodespace-fake-root');
  let active = 0, maximum = 0, reads = 0;
  const io = {
    async readdir(target) { reads++; assert.equal(target, root); return Array.from({ length: 50 }, (_, index) => fileEntry(`${index}.md`)); },
    async lstat() { active++; maximum = Math.max(maximum, active); await new Promise(setImmediate); active--; return fakeStat(); },
  };
  const poller = createFilePoller({ getRoots: () => [path.join(root, 'nested'), root, root], io, concurrency: 8, onChange() { assert.fail('Initial scan must be quiet'); } });
  const result = await poller.poll();
  assert.equal(result.files, 50); assert.equal(reads, 1); assert.equal(maximum, 8);
  poller.stop();
});

test('a directory replaced by a link is never traversed and unrelated extensions are not statted', async () => {
  const root = path.resolve(os.tmpdir(), 'nodespace-fake-links'), child = path.join(root, 'link');
  const io = {
    async readdir(target) { assert.equal(target, root); return [directoryEntry('link'), directoryEntry('.git'), directoryEntry('node_modules'), fileEntry('ignored.txt')]; },
    async lstat(target) { assert.equal(target, child); return { isSymbolicLink: () => true }; },
  };
  const poller = createFilePoller({ getRoots: () => [root], io, onChange() { assert.fail('No followed links'); } });
  assert.equal((await poller.poll()).files, 0);
  poller.stop();
});

test('stopping during an asynchronous scan cancels notifications and future timer work', async () => {
  const root = path.resolve(os.tmpdir(), 'nodespace-fake-stop'), waiting = deferred(), release = deferred();
  let reads = 0;
  const io = {
    async readdir() { reads++; waiting.resolve(); await release.promise; return [fileEntry('note.md')]; },
    async lstat() { assert.fail('Stopped work must not continue'); },
  };
  const poller = createFilePoller({ getRoots: () => [root], io, onChange() { assert.fail('Stopped scans must stay quiet'); } });
  const running = poller.poll(); await waiting.promise;
  poller.stop(); release.resolve(); await running;
  assert.equal(await poller.poll(), null); assert.equal(reads, 1);
});

test('file sizes detect changes on coarse timestamp filesystems and failed file stats do not delete known files', async () => {
  const root = path.resolve(os.tmpdir(), 'nodespace-fake-stat');
  const events = []; let size = 20, failure = false;
  const io = {
    async readdir() { return [fileEntry('note.md')]; },
    async lstat() { if (failure) throw ioError('EACCES'); return fakeStat(1000, size); },
  };
  const poller = createFilePoller({ getRoots: () => [root], io, onChange: (file, owner, kind) => events.push([file, kind]) });
  await poller.poll(); failure = true; size = 40;
  await poller.poll(); assert.deepEqual(events, []);
  failure = false; await poller.poll();
  assert.deepEqual(events, [['note.md', 'modified']]);
  poller.stop();
});

async function desktopWatcher(directory) {
  const require = createRequire(import.meta.url), handlers = new Map(), lifecycle = new Map(), timeouts = new Map(), intervals = new Map();
  const watchers = [], messages = [], asynchronousReads = [];
  let ready, poller, timerId = 0;
  const nativeFs = { ...fsSync, promises: { ...fsSync.promises, async readFile(...args) {
    asynchronousReads.push(args[0]); return fsSync.promises.readFile(...args);
  } }, watch(directory, _options, notify) {
    const watcher = new EventEmitter(); watcher.closed = 0; watcher.close = () => watcher.closed++;
    watcher.notify = notify; watcher.directory = directory;
    watchers.push(watcher); return watcher;
  } };
  class BrowserWindow {
    webContents = { send: (...message) => messages.push(message), on() {} };
    loadFile() {} on() {} isDestroyed() { return false; }
  }
  const electron = {
    app: { getPath: () => directory, requestSingleInstanceLock: () => true,
      whenReady: () => ({ then(callback) { ready = callback; } }), on: (event, callback) => lifecycle.set(event, callback) },
    BrowserWindow, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [path.join(directory, '选择的原文.txt')] }) }, Menu: { setApplicationMenu() {} }, shell: {},
    ipcMain: { handle: (name, callback) => handlers.set(name, callback), on() {} },
  };
  const source = await fs.readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  const sandbox = {
    require: name => name === 'electron' ? electron : name === 'fs' ? nativeFs
      : name === './file-poller.cjs' ? { createFilePoller(options) { poller = createFilePoller(options); return poller; } }
        : name.startsWith('./') ? require(`../electron/${name.slice(2)}`) : require(name),
    __dirname: path.resolve('electron'), process: { platform: process.platform, pid: process.pid, argv: [], env: {} }, console,
    setTimeout: (callback, delay) => { const id = ++timerId; timeouts.set(id, { callback, delay }); return { id, unref() {} }; },
    clearTimeout: timer => timeouts.delete(timer?.id),
    setInterval: (callback, delay) => { const id = ++timerId; intervals.set(id, { callback, delay }); return { id, unref() {} }; },
    clearInterval: timer => intervals.delete(timer?.id),
  };
  vm.runInNewContext(source, sandbox, { filename: 'electron/main.cjs' });
  return { ready, get poller() { return poller; }, watchers, messages, asynchronousReads, handlers, lifecycle, timeouts, intervals };
}

function deliverWatchTimers(timeouts) {
  for (const [id, timer] of [...timeouts]) {
    if (timer.delay !== 500) continue;
    timeouts.delete(id);
    timer.callback();
  }
}

test('the preload preserves the relative-path argument and forwards the optional watch scope', async () => {
  const handlers = new Map();
  let api;
  vm.runInNewContext(await fs.readFile(new URL('../electron/preload.cjs', import.meta.url), 'utf8'), {
    require: () => ({
      contextBridge: { exposeInMainWorld(_name, value) { api = value; } },
      ipcRenderer: { on: (name, handler) => handlers.set(name, handler) },
    }),
  });
  const scope = { workspaceRoot: 'workspace', graphRoot: 'workspace/graphs' };
  const paths = [], scopes = [];
  api.onExternalFileChange(relativePath => paths.push(relativePath));
  api.onVaultFileChange((relativePath, owner) => scopes.push([relativePath, owner]));
  handlers.get('file-external-change')(null, 'graphs/同名图', scope);
  handlers.get('vault-file-change')(null, '同名笔记.md', scope);
  handlers.get('vault-file-change')(null, '原格式.md');
  assert.deepEqual(paths, ['graphs/同名图']);
  assert.deepEqual(scopes, [['同名笔记.md', scope], ['原格式.md', undefined]]);
});

test('Electron boot, self-write suppression, watcher retry and quit cleanup use the asynchronous poller', async () => withDirectory(async directory => {
  const fixture = await desktopWatcher(directory);
  const { ready, watchers, messages, asynchronousReads, handlers, lifecycle, timeouts, intervals } = fixture;
  try {
    ready();
    const poller = fixture.poller;
    await poller.poll();
    const attachment = path.join(directory, '选择的原文.txt'), sibling = path.join(directory, '旁边的原文.txt');
    await fs.writeFile(attachment, '# 原文\n\n  保留空白  \n');
    await fs.writeFile(sibling, 'unselected');
    assert.equal((await handlers.get('fs-read-file')(null, attachment)).error, 'Access denied');
    assert.equal(await handlers.get('dialog-open-file')(), attachment);
    assert.equal(await handlers.get('fs-read-file')(null, attachment), '# 原文\n\n  保留空白  \n');
    assert.ok(asynchronousReads.includes(attachment));
    assert.equal((await handlers.get('fs-read-file')(null, sibling)).error, 'Access denied');
    assert.equal((await handlers.get('fs-write-file')(null, attachment, 'overwrite')).error, 'Access denied');
    assert.equal((await handlers.get('fs-delete')(null, attachment)).error, 'Access denied');
    assert.equal((await handlers.get('fs-rename')(null, attachment, sibling)).error, 'Access denied');
    assert.equal(await fs.readFile(attachment, 'utf8'), '# 原文\n\n  保留空白  \n');
    assert.equal(watchers.length, 1);
    assert.equal(intervals.size, 1);
    const root = path.join(directory, 'NodeSpace'), own = path.join(root, '自己的图.json');
    assert.equal((await handlers.get('fs-write-file')(null, own, '{"nodes":[]}')).ok, true);
    watchers[0].notify('rename', path.basename(own));
    await poller.poll(); assert.deepEqual(messages, []);
    assert.ok(![...timeouts.values()].some(timer => timer.delay === 500));

    // While the last save can still echo, other files and later versions are external changes.
    await fs.writeFile(path.join(root, '原文.md'), '# 外部原文');
    watchers[0].notify('change', '原文.md');
    const [noteEvent] = messages.splice(0);
    assert.deepEqual(noteEvent.slice(0, 2), ['vault-file-change', '原文.md']);
    assert.equal(noteEvent[2].workspaceRoot, root);
    await fs.writeFile(own, '{"nodes":[],"edges":[]}');
    watchers[0].notify('change', path.basename(own));
    assert.ok([...timeouts.values()].some(timer => timer.delay === 500));
    await fs.writeFile(path.join(root, '外部图.json'), '{}');
    await poller.poll();
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages[0].slice(0, 2), ['vault-file-change', '原文.md']);
    assert.deepEqual(new Set(messages.slice(1).map(message => message.slice(0, 2).join(':'))),
      new Set(['file-external-change:自己的图', 'file-external-change:外部图']));
    watchers[0].emit('error', new Error('Watcher disconnected'));
    assert.equal(watchers[0].closed, 1);
    assert.ok([...timeouts.values()].some(timer => timer.delay === 5000));
    lifecycle.get('will-quit')();
    assert.equal(intervals.size, 0);
    assert.equal(timeouts.size, 0);
    assert.equal(await poller.poll(), null);
    watchers[0].notify('change', '延迟通知.json');
    watchers[0].notify('change', '延迟通知.md');
    assert.equal(timeouts.size, 0);
    assert.equal(messages.length, 3);
  } finally { lifecycle.get('will-quit')?.(); }
}));

test('exclusive graph creation suppresses its own watcher echo and reports a replacement immediately', async () => withDirectory(async directory => {
  const fixture = await desktopWatcher(directory);
  const { ready, watchers, handlers, lifecycle, timeouts, messages } = fixture;
  const root = path.join(directory, 'NodeSpace');
  const name = '第一张图.json';
  const file = path.join(root, name);
  const initial = '{"nodes":[],"edges":[],"groups":[]}';
  const outside = '{"nodes":[{"id":"outside","label":"外部修改"}],"edges":[],"groups":[]}';
  const create = handlers.get('fs-create-graph');
  try {
    ready();
    await fixture.poller.poll();
    assert.equal((await create(null, root, name, initial)).outcome, 'created');
    assert.equal(await fs.readFile(file, 'utf8'), initial);
    watchers[0].notify('rename', name);
    watchers[0].notify('change', name);
    await fixture.poller.poll();
    assert.ok(![...timeouts.values()].some(timer => timer.delay === 500));
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages, []);

    await fs.writeFile(file, outside);
    assert.equal((await create(null, root, name, initial)).outcome, 'exists');
    watchers[0].notify('change', name);
    await fixture.poller.poll();
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages.map(([channel, graph]) => [channel, graph]), [['file-external-change', '第一张图']]);
    assert.equal(await fs.readFile(file, 'utf8'), outside);
  } finally { lifecycle.get('will-quit')?.(); }
}));

async function createWatchVault(directory, name, graphFolder = 'NodeSpace') {
  const root = path.join(directory, name);
  const graphs = path.join(root, graphFolder);
  await fs.mkdir(path.join(root, '.obsidian'), { recursive: true });
  await fs.mkdir(graphs);
  await fs.writeFile(path.join(root, '同名笔记.md'), '# 当前原文');
  await fs.writeFile(path.join(graphs, '同名图.json'), '{"nodes":[]}');
  return { root, graphs };
}

test('changing the selected Vault drops pending and future notifications from the previous same-name files', async () => withDirectory(async directory => {
  const old = await createWatchVault(directory, '旧资料库');
  const current = await createWatchVault(directory, '新资料库');
  await fs.writeFile(path.join(directory, 'config.json'), JSON.stringify({ folderPath: old.root, graphFolderRelative: 'NodeSpace' }));
  const fixture = await desktopWatcher(directory);
  const { ready, watchers, handlers, lifecycle, timeouts, messages } = fixture;
  const graph = 'NodeSpace/同名图.json';
  try {
    ready();
    await fixture.poller.poll();
    const previousWatcher = watchers.find(w => w.directory === old.root);
    previousWatcher.notify('change', graph);
    const delayedPreviousNotification = [...timeouts.values()].find(timer => timer.delay === 500)?.callback;
    assert.ok(delayedPreviousNotification);
    await handlers.get('fs-add-allowed-dir')(null, current.root);
    assert.equal((await handlers.get('config-write')(null, { folderPath: current.root, graphFolderRelative: 'NodeSpace' })).ok, true);
    await fixture.poller.poll();
    await fs.writeFile(path.join(old.graphs, '同名图.json'), '{"nodes":[{"id":"old"}]}');
    await fs.writeFile(path.join(old.root, '同名笔记.md'), '# 旧库改了');
    previousWatcher.notify('change', graph);
    previousWatcher.notify('change', '同名笔记.md');
    await fixture.poller.poll();
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages, []);
    assert.equal(previousWatcher.closed, 1);
    assert.equal(await handlers.get('fs-read-file')(null, path.join(old.root, '同名笔记.md')), '# 旧库改了');

    const activeWatcher = watchers.find(w => w.directory === current.root);
    await fs.writeFile(path.join(current.graphs, '同名图.json'), '{"nodes":[{"id":"current"}]}');
    await fs.writeFile(path.join(current.root, '同名笔记.md'), '# 新库改了');
    activeWatcher.notify('change', graph);
    activeWatcher.notify('change', '同名笔记.md');
    delayedPreviousNotification();
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages.map(([channel, filename]) => [channel, filename]), [
      ['vault-file-change', '同名笔记.md'],
      ['file-external-change', 'NodeSpace/同名图'],
    ]);
    assert.ok(messages.every(([, , scope]) => scope.workspaceRoot === current.root && scope.graphRoot === current.graphs));
  } finally { lifecycle.get('will-quit')?.(); }
}));

test('permission for the graph subdirectory does not add a watcher or notify for another graph directory', async () => withDirectory(async directory => {
  const active = await createWatchVault(directory, '工作区', '图');
  await fs.mkdir(path.join(active.root, '备用图'));
  await fs.writeFile(path.join(active.root, '备用图', '同名图.json'), '{"nodes":[]}');
  await fs.writeFile(path.join(directory, 'config.json'), JSON.stringify({ folderPath: active.root, graphFolderRelative: '图' }));
  const fixture = await desktopWatcher(directory);
  const { ready, watchers, handlers, lifecycle, timeouts, messages } = fixture;
  try {
    ready();
    await fixture.poller.poll();
    assert.equal((await handlers.get('fs-add-allowed-dir')(null, active.graphs)).ok, true);
    assert.deepEqual(watchers.map(w => w.directory), [active.root]);
    const watcher = watchers[0];
    watcher.notify('change', '备用图/同名图.json');
    watcher.notify('change', '图/同名图.json');
    await fs.writeFile(path.join(active.root, '备用图', '同名图.json'), '{"nodes":[{"id":"other"}]}');
    await fixture.poller.poll();
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages.map(([channel, filename]) => [channel, filename]), [
      ['file-external-change', '图/同名图'],
    ]);

    assert.equal((await handlers.get('config-write')(null, { graphFolderRelative: '备用图' })).ok, true);
    await fixture.poller.poll();
    messages.length = 0;
    assert.equal(watcher.closed, 1);
    const nextWatcher = watchers.at(-1);
    nextWatcher.notify('change', '图/同名图.json');
    nextWatcher.notify('change', '备用图/同名图.json');
    deliverWatchTimers(timeouts);
    assert.deepEqual(messages.map(([channel, filename]) => [channel, filename]), [
      ['file-external-change', '备用图/同名图'],
    ]);
  } finally { lifecycle.get('will-quit')?.(); }
}));
