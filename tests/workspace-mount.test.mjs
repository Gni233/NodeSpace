import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const url = source => `data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`;
const keys = url(await read('storage-keys.ts'));
const recovery = await import(url((await read('recovery-storage.ts')).replace('./storage-keys', keys)));
const { createWorkbenchHistory } = await import(url(await read('workbench-history.ts')));
const { WorkspaceMutationCoordinator } = await import(url(await read('workspace-mutation-coordinator.ts')));
const { userFacingGraphPaths } = await import(url(await read('file-tree-visibility.ts')));
const fileAdapterUrl = url(await read('file-adapter.ts'));
const { joinPath, replacePathName } = await import(fileAdapterUrl);
const { desktopWorkspacePathMatches } = await import(url((await read('fs-electron.ts'))
  .replace("'./file-adapter'", JSON.stringify(fileAdapterUrl))));
const main = ts.createSourceFile('main.ts', await read('main.ts'), ts.ScriptTarget.ES2022, true);

function createClosures(names, context) {
  const declarations = [];
  const wanted = new Set(names);
  const visit = node => {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => wanted.has(d.name.getText(main)))) {
      declarations.push(node.getText(main));
    }
    ts.forEachChild(node, visit);
  };
  visit(main);
  assert.equal(declarations.length, names.length);
  return new Function('context', `with(context){${compile(declarations.join('\n'))}\nreturn {${names.join(',')}};}`)(context);
}

// Use the production lease owner, not hand-toggled pending/picker variables.
// The existing main closure harness still verifies platform-specific IO order.
function attachWorkspaceMutations(context) {
  context.workspaceMutations = new WorkspaceMutationCoordinator(() => ({
    adapter: context.adapter,
    scope: context.mountedStorageScope ?? null,
    paused: context.mountWritesPaused,
  }));
  return context.workspaceMutations;
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function assertMutationBlocked(mutations) {
  let invoked = false;
  await assert.rejects(mutations.run(async () => { invoked = true; }));
  assert.equal(invoked, false, 'blocked operation must not enter its IO body');
}

function fixture() {
  const calls = [];
  const context = {
    adapter: {}, fileSystemMountPath: 'D:/Old', mountedStorageScope: 'electron:d:/old', mountWritesPaused: false,
    desktopWorkspaceIssue: null, desktopWorkspacePathMatches,
    safIsAvailable: () => false,
    markdownSourceEditor: null, hasActiveTextDraft: () => false,
    flushAllGraphs: async () => (calls.push('flush:old'), true),
    showToast: (...message) => calls.push(message),
    window: {
      electronAPI: {
        openFolder: async () => (calls.push('picker'), 'D:/New'),
        configWrite: async value => (calls.push(value), { ok: true }),
      },
      location: { reload: () => calls.push('reload') },
    },
  };
  const mutations = attachWorkspaceMutations(context);
  return { calls, context, mutations, ...createClosures(['saveBeforeWorkspaceSwitch', 'reloadMountedWorkspace', 'openWorkspaceFolder'], context) };
}

test('desktop selects without changing scope, flushes the old workspace, then commits and starts a fresh renderer', async () => {
  const f = fixture();
  await f.openWorkspaceFolder();
  assert.deepEqual(f.calls, ['picker', 'flush:old', { folderPath: 'D:/New', graphFolderRelative: null }, 'reload']);
  assert.equal(f.context.fileSystemMountPath, 'D:/Old');
  assert.equal(f.context.mountedStorageScope, 'electron:d:/old');
  assert.equal(f.context.mountWritesPaused, true);
  assert.equal(f.mutations.switching, false);
  assert.equal(f.mutations.pending, 0);
  await assertMutationBlocked(f.mutations);
});

test('a failed flush or canceled selection cannot change the configured desktop workspace', async () => {
  const failed = fixture();
  failed.context.flushAllGraphs = async () => (failed.calls.push('failed'), false);
  await failed.openWorkspaceFolder();
  assert.deepEqual(failed.calls.slice(0, 2), ['picker', 'failed']);
  assert.equal(failed.calls.length, 3);
  assert.equal(failed.context.mountWritesPaused, false);
  assert.equal(failed.mutations.switching, false);
  assert.equal(await failed.mutations.run(async lease => lease.isCurrent()), true);

  const canceled = fixture();
  canceled.context.window.electronAPI.openFolder = async () => null;
  await canceled.openWorkspaceFolder();
  assert.deepEqual(canceled.calls, []);
  assert.equal(canceled.mutations.switching, false);
});

test('selecting the same offline desktop workspace retries without replacing its registered graph folder', async () => {
  const online = fixture();
  online.context.window.electronAPI.openFolder = async () => (online.calls.push('picker'), 'd:\\old\\');
  await online.openWorkspaceFolder();
  assert.deepEqual(online.calls, ['picker']);
  assert.equal(online.mutations.switching, false);

  const offline = fixture();
  offline.context.desktopWorkspaceIssue = '资料库暂不可用';
  offline.context.window.electronAPI.openFolder = async () => (offline.calls.push('picker'), 'd:\\old\\');
  await offline.openWorkspaceFolder();
  assert.deepEqual(offline.calls, ['picker', 'flush:old', 'reload']);
  assert.equal(offline.context.mountedStorageScope, 'electron:d:/old');
});

test('a desktop picker holds the real switch reservation and cancellation restores mutation access', async () => {
  const f = fixture();
  const picked = deferred();
  f.context.window.electronAPI.openFolder = async () => {
    f.calls.push('picker');
    return picked.promise;
  };
  const opening = f.openWorkspaceFolder();
  try {
    assert.equal(f.mutations.switching, true);
    await assertMutationBlocked(f.mutations);
    await f.openWorkspaceFolder();
    assert.deepEqual(f.calls, ['picker']);
    assert.equal(f.context.mountedStorageScope, 'electron:d:/old');
  } finally {
    picked.resolve(null);
    await opening;
  }
  assert.equal(f.mutations.switching, false);
  assert.equal(f.context.mountWritesPaused, false);
  assert.equal(await f.mutations.run(async lease => lease.isCurrent()), true);
});

test('desktop configuration failure releases reservation without changing recovery scope or reloading', async () => {
  const f = fixture();
  const initial = f.context.window.electronAPI.configWrite;
  f.context.window.electronAPI.configWrite = async value => {
    f.calls.push(value);
    return { ok: false, error: 'write denied' };
  };
  await assert.rejects(f.openWorkspaceFolder(), /write denied/);
  assert.deepEqual(f.calls, ['picker', 'flush:old', { folderPath: 'D:/New', graphFolderRelative: null }]);
  assert.equal(f.context.fileSystemMountPath, 'D:/Old');
  assert.equal(f.context.mountedStorageScope, 'electron:d:/old');
  assert.equal(f.context.mountWritesPaused, false);
  assert.equal(f.mutations.switching, false);
  assert.equal(await f.mutations.run(async lease => lease.isCurrent()), true);
  f.context.window.electronAPI.configWrite = initial;
  await f.openWorkspaceFolder();
  assert.deepEqual(f.calls.slice(3), ['picker', 'flush:old', { folderPath: 'D:/New', graphFolderRelative: null }, 'reload']);
});

test('Android cancellation after flush releases the reservation and resumes the old adapter', async () => {
  const f = fixture();
  f.context.safIsAvailable = () => true;
  f.context.safPickDirectory = async () => {
    assert.equal(f.mutations.switching, true);
    assert.equal(f.context.mountWritesPaused, true);
    await assertMutationBlocked(f.mutations);
    f.calls.push('android picker');
    return null;
  };
  await f.openWorkspaceFolder();
  assert.deepEqual(f.calls, ['flush:old', 'android picker']);
  assert.equal(f.context.mountedStorageScope, 'electron:d:/old');
  assert.equal(f.context.mountWritesPaused, false);
  assert.equal(f.mutations.switching, false);
  assert.equal(await f.mutations.run(async lease => lease.isCurrent()), true);
});

test('space renaming protects existing names and stays inside the source folder', async () => {
  const calls = [];
  const context = {
    adapter: {
      readFile: async path => ({ ok: true, value: path === '课程/已有.json' ? '{}' : null }),
      renameFile: async (...paths) => (calls.push(paths), { ok: true, value: true }),
    },
    blockForTextDraft: () => false, replacePathName, mountWritesPaused: false,
    isNewGraphPathReserved: () => false,
    showToast() {},
    migrateOpenFile: async (_oldPath, _newPath, operation) => (await operation()).ok,
    refreshFileTree: async () => calls.push('refresh'),
  };
  const { renameSpaceFile } = createClosures(['renameSpaceFile'], context);
  assert.equal(await renameSpaceFile('课程/讲义.json', '../已有'), false);
  assert.equal(await renameSpaceFile('课程/讲义.json', '已有'), false);
  assert.deepEqual(calls, []);
  assert.equal(await renameSpaceFile('课程/讲义.json', '总结.JSON'), true);
  assert.deepEqual(calls, [['课程/讲义.json', '总结.json'], 'refresh']);
});

test('file tree moves respect same-name files, recovery copies, and a changed mount', async () => {
  const calls = [];
  const errors = [];
  let occupied = true;
  let reserved = false;
  let switchOnRead = false;
  const adapter = {
    readFile: async () => {
      if (switchOnRead) context.adapter = {};
      return { ok: true, value: occupied ? '{}' : null };
    },
    moveFile: async (src, dst) => (calls.push([src, dst]), { ok: true, value: true }),
  };
  const context = {
    adapter, joinPath, mountWritesPaused: false,
    blockForTextDraft: () => false,
    isNewGraphPathReserved: () => reserved,
    migrateOpenFile: async (_src, _dst, operation) => {
      const result = await operation();
      if (!result.ok) errors.push(result.error);
      return result.ok;
    },
    refreshFileTree: async () => calls.push('refresh'),
  };
  const { moveSpaceFile } = createClosures(['moveSpaceFile'], context);
  await moveSpaceFile('课程/讲义.json', '归档');
  occupied = false;
  reserved = true;
  await moveSpaceFile('课程/讲义.json', '归档');
  reserved = false;
  switchOnRead = true;
  await moveSpaceFile('课程/讲义.json', '归档');
  assert.deepEqual(calls, []);
  assert.deepEqual(errors, ['目标名称已存在', '目标名称已存在或有恢复副本', '存储位置已切换']);
  context.adapter = adapter;
  switchOnRead = false;
  await moveSpaceFile('课程/讲义.json', '归档');
  assert.deepEqual(calls, [['课程/讲义.json', '归档'], 'refresh']);
});

test('space copies use the live graph and exclusive creation, and reject a missing source', async () => {
  const graph = { nodes: [{ id: 'note' }], edges: [], groups: [] };
  const context = {
    adapter: { suggestCopyName: async () => ({ ok: true, value: '课程/讲义 2.json' }) },
    runtimeRegistry: { get: path => path === '课程/讲义.json' ? { graph } : undefined },
    readGraphData: async () => null,
    writeNewGraphInLease: async (lease, ...values) => {
      assert.equal(lease.isCurrent(), true);
      calls.push(values);
    },
    refreshFileTree: async () => calls.push('refresh'),
  };
  const calls = [];
  attachWorkspaceMutations(context);
  const { copySpaceFile } = createClosures(['copySpaceFile'], context);
  assert.equal(await copySpaceFile('课程/讲义.json'), '课程/讲义 2.json');
  assert.deepEqual(calls, [[context.adapter, '课程/讲义 2.json', graph], 'refresh']);
  await assert.rejects(copySpaceFile('课程/找不到.json'), /无法读取源空间/);
  assert.equal(calls.length, 2);
});

test('the actual copy path holds its workspace lease through delayed reads and skips stale destinations', async () => {
  const graph = { nodes: [{ id: 'keep' }], edges: [], groups: [] };
  const context = {
    mountedStorageScope: 'test-vault', mountWritesPaused: false,
    adapter: { suggestCopyName: async () => ({ ok: true, value: 'A 2.json' }) },
    runtimeRegistry: { get: () => undefined },
    readGraphData: async () => read.promise,
    writeNewGraphInLease: async (lease, ...values) => {
      assert.equal(lease.isCurrent(), true);
      written.push(values);
    },
    refreshFileTree: async () => written.push('refresh'),
  };
  let read = deferred();
  const written = [];
  const mutations = attachWorkspaceMutations(context);
  const { copySpaceFile } = createClosures(['copySpaceFile'], context);
  const copying = copySpaceFile('A.json');
  assert.equal(mutations.pending, 1);
  assert.equal(mutations.tryBeginSwitch(), null);
  read.resolve(graph);
  assert.equal(await copying, 'A 2.json');
  assert.deepEqual(written, [[context.adapter, 'A 2.json', graph], 'refresh']);
  assert.equal(mutations.pending, 0);
  const release = mutations.tryBeginSwitch();
  assert.equal(typeof release, 'function');
  release();

  read = deferred();
  written.length = 0;
  const stale = copySpaceFile('A.json');
  context.mountedStorageScope = 'other-vault';
  read.resolve(graph);
  await assert.rejects(stale);
  assert.deepEqual(written, [], 'a delayed read must not copy into a different workspace');
  assert.equal(mutations.pending, 0);
});

test('deleting a space from the wall rechecks the confirmed contents and removes only a file', async () => {
  const calls = [];
  let contents = 'replaced by another app';
  const context = {
    adapter: {
      readFile: async () => ({ ok: true, value: contents }),
      deleteFile: async (path, options) => (calls.push([path, options]), { ok: true, value: true }),
    },
    blockForTextDraft: () => false, mountWritesPaused: false,
    mountedStorageScope: 'test-vault',
    runtimeRegistry: { get: () => null, delete() {} },
    graphRecovery: () => ({ delete() {} }),
    readingRouteMemory: { remove: path => calls.push(['routes', path]) },
    graphDraftStore: { remove: async (scope, path) => calls.push(['drafts', scope, path]) },
    graphPrintStore: { remove: async (scope, path) => calls.push(['prints', scope, path]) },
    moveReadingRouteSessions: (from, to) => calls.push(['route session', from, to]),
    removeOpenFile: async () => {}, showToast() {}, syncSpaceNavigation() {}, persistTabs() {},
    refreshFileTree: async () => calls.push('refresh'),
  };
  attachWorkspaceMutations(context);
  const { deleteSpaceFile } = createClosures(['deleteSpaceFile'], context);
  assert.equal(await deleteSpaceFile('笔记.json', 'confirmed graph'), false);
  assert.deepEqual(calls, []);
  contents = 'confirmed graph';
  assert.equal(await deleteSpaceFile('笔记.json', contents), true);
  assert.deepEqual(calls, [
    ['笔记.json', { recursive: false }], ['routes', '笔记.json'], ['route session', '笔记.json', null],
    ['drafts', 'test-vault', '笔记.json'], ['prints', 'test-vault', '笔记.json'], 'refresh',
  ]);
});

test('closing the last deleted space displays a blank graph instead of seeding a demo', async () => {
  const opened = [];
  const context = {
    _flatTreePaths: ['未命名.json'], openTabs: ['未命名.json'], activeTab: '未命名.json',
    dirtyTabs: new Set(), extraPanes: [], loadGraphData: async path => opened.push(path),
  };
  const { removeOpenFile } = createClosures(['removeOpenFile'], context);
  await removeOpenFile('未命名.json');
  assert.deepEqual(opened, ['未命名 2.json']);
});

test('Android drains writes and pauses the old adapter before the native picker can change its URI', async () => {
  const f = fixture();
  f.context.safIsAvailable = () => true;
  f.context.safPickDirectory = async () => {
    assert.equal(f.context.mountWritesPaused, true);
    f.calls.push('android picker');
    return { name: 'Notes', path: 'content://new' };
  };
  await f.openWorkspaceFolder();
  assert.deepEqual(f.calls, ['flush:old', 'android picker', 'reload']);
  assert.equal(f.context.mountWritesPaused, true);
  assert.equal(f.mutations.switching, false);
});

test('browser selects under user activation, keeps the previously saved folder ID, and flushes before persisting it', async () => {
  const f = fixture();
  const newHandle = { name: 'Notes' };
  f.context.window.electronAPI = null;
  f.context.window.showDirectoryPicker = async () => (f.calls.push('browser picker'), newHandle);
  f.context.findSavedFolderId = async handle => (assert.equal(handle, newHandle), 'prior-id');
  f.context.saveFolderHandle = async (handle, id) => (assert.equal(handle, newHandle), f.calls.push(`persist:${id}`), true);
  await f.openWorkspaceFolder();
  assert.deepEqual(f.calls, ['browser picker', 'flush:old', 'persist:prior-id', 'reload']);
  assert.equal(f.mutations.switching, false);
  assert.equal(f.context.mountWritesPaused, true);
});

test('an empty or unreachable mount never shows the browser-local graphs', async () => {
  const results = [{ ok: true, value: [] }, { ok: false, error: 'denied' }];
  const calls = [];
  let wallRefreshes = 0;
  const context = {
    mountedStorageScope: 'electron:d:/new', activeTab: '未命名.json', _flatTreePaths: ['old.json'],
    fileTreeAdapter: null, fileTreeRevision: 0,
    workbenchSearch: undefined,
    adapter: { listFiles: async () => results.shift() }, reinitAdapter() {},
    userFacingGraphPaths,
    buildFileTree: entries => entries,
    sidebar: { updateFileTree: (...args) => calls.push(args) },
    updateOpenWorkbench: () => { wallRefreshes++; },
    localStorage: new Proxy({}, { get: () => { throw new Error('must not read unscoped storage'); } }),
  };
  const { refreshFileTree } = createClosures(['refreshFileTree'], context);
  await refreshFileTree();
  await refreshFileTree();
  assert.deepEqual(calls, [[[], '未命名.json']]);
  assert.deepEqual(context._flatTreePaths, []);
  assert.equal(wallRefreshes, 1);
});

test('Android uses app storage until a SAF folder has actually been restored', () => {
  const appFiles = {};
  const selectedFolder = {};
  const safAdapterArgs = [];
  const context = {
    window: {}, fileSystemMountPath: 'graphs', graphStorageMountPath: null, mountedStorageScope: null,
    mountedSAFVault: null, safVaultDetectionFailed: false,
    adapter: {}, adapterScope: 'storage', capApp: true, isHarmony: false,
    safIsAvailable: () => true, getDirHandle: () => null,
    createCapacitorAdapter: () => appFiles,
    createSAFAdapter: (...args) => (safAdapterArgs.push(args), selectedFolder),
  };
  const { selectAdapter } = createClosures(['selectAdapter'], context);
  selectAdapter();
  assert.equal(context.adapter, appFiles);
  assert.equal(context.adapterScope, 'capacitor');
  context.fileSystemMountPath = 'Notes';
  context.mountedStorageScope = 'saf:content://provider/tree/Notes';
  context.mountedSAFVault = { graphDirectory: 'NodeSpace', legacyRootGraphs: ['legacy.json'] };
  selectAdapter();
  assert.equal(context.adapter, selectedFolder);
  assert.equal(context.adapterScope, 'saf');
  assert.deepEqual(safAdapterArgs, [['NodeSpace', ['legacy.json']]]);
});

test('library inventory normalizes flat paths and native entries already relative to parent folders', () => {
  const file = name => ({ name, kind: 'file', children: [] });
  const directory = (name, children) => ({ name, kind: 'directory', children });
  const input = [
    directory('Projects', [
      file('opened.json'),
      file('Projects/Unopened.json'),
      directory('Projects/archive', [file('Projects/archive/old.json'), file('nested.json')]),
      file('Projects/__reference_preview.json'),
    ]),
    file('Projects/archive/old.json'), file('flat/FSA.json'),
  ];
  assert.deepEqual(userFacingGraphPaths(input), [
    'Projects/opened.json', 'Projects/Unopened.json', 'Projects/archive/old.json', 'Projects/archive/nested.json', 'flat/FSA.json',
  ]);
});

test('workbench keeps the full inventory in stable order and does not carry order across mounts', () => {
  const adapter = {};
  const inventory = Array.from({ length: 42 }, (_, index) => `nested/space ${String(index).padStart(2, '0')}.json`);
  const models = [];
  const context = {
    adapter, fileTreeAdapter: adapter, _flatTreePaths: [...inventory].reverse(),
    workbenchOrderAdapter: null, workbenchOrder: [], vaultIndex: null, workbenchVaultPath: null,
    workbenchPanePick: null, workbenchIdea: null,
    startupGraphUnavailable: undefined, desktopWorkspaceIssue: null,
    focusedPaneState: () => ({ graphTheme: 'paper-light' }), paneLoadedTab: () => 'old-mount-tab.json',
    isBuiltin: id => id === 'demo', isVaultLocationTabId: id => id.startsWith('vault:'), graphTabLabel: id => id.replace(/\.json$/, ''),
    demoEnabled: true, BUILTIN_NAMES: ['demo'], getTheme: () => ({}), workbenchHistory: { showAtStartup: true },
    workbenchHome: { element: { style: { removeProperty() {} } }, update: model => models.push(model) },
  };
  context.workbenchPositionMemory = { load: () => null };
  const { updateWorkbench } = createClosures(['isWorkbenchSpace', 'workbenchSpace', 'updateWorkbench'], context);
  updateWorkbench();
  assert.deepEqual(models[0].spaces.map(space => space.id), inventory);
  assert.equal(models[0].current, null);
  assert.equal(models[0].canReturnToCanvas, true);
  assert.deepEqual(models[0].spaces[0], { id: inventory[0], title: 'space 00', detail: 'nested' });

  context._flatTreePaths = ['topical.json', ...inventory.slice(1).reverse()];
  context.paneLoadedTab = () => inventory[2];
  updateWorkbench();
  assert.deepEqual(models[1].spaces.map(space => space.id), [...inventory.slice(1), 'topical.json']);
  assert.equal(models[1].current.id, inventory[2]);

  context.startupGraphUnavailable = inventory[2];
  updateWorkbench();
  assert.equal(models.at(-1).canReturnToCanvas, false);
  assert.deepEqual(models.at(-1).spaces.map(space => space.id), [...inventory.slice(1), 'topical.json']);
  context.startupGraphUnavailable = undefined;

  context.adapter = {};
  context.paneLoadedTab = () => 'demo';
  updateWorkbench();
  assert.deepEqual(models.at(-1).spaces, [{ id: 'demo', title: 'demo', detail: undefined, example: true }]);
  assert.equal(models.at(-1).current.id, 'demo');
});

test('a slow older inventory cannot overwrite a newer scan of the mounted adapter', async () => {
  let finishOld;
  const indexed = [];
  const entries = names => ({ ok: true, value: names.map(name => ({ name, kind: 'file', children: [] })) });
  const context = {
    adapter: { listFiles: () => new Promise(resolve => { finishOld = resolve; }) },
    fileTreeAdapter: null, fileTreeRevision: 0, _flatTreePaths: [], activeTab: '',
    reinitAdapter() {}, userFacingGraphPaths, buildFileTree: paths => paths,
    sidebar: { updateFileTree() {} }, updateOpenWorkbench() {},
  };
  context.workbenchSearch = { adapter: context.adapter, index: { setFiles: paths => indexed.push(paths) } };
  const { refreshFileTree } = createClosures(['refreshFileTree'], context);
  const older = refreshFileTree();
  context.adapter = { listFiles: async () => entries(['new/space.json']) };
  await refreshFileTree();
  finishOld(entries(['old/space.json']));
  await older;
  assert.deepEqual(context._flatTreePaths, ['new/space.json']);
  assert.deepEqual(indexed, [[]]);
  assert.equal(context.workbenchSearch, undefined);
});

test('search comparison validates both results before switching and restores the first pane if the second cannot open', async () => {
  const left = { index: 0, file: 'earlier-left.json' }, right = { index: 1, file: 'earlier-right.json' };
  const pair = [{ file: 'alpha.json', label: '线索', nodeId: 'a' }, { file: 'beta.json', label: '观察', nodeId: 'b' }];
  const calls = [];
  const index = { invalidate: file => calls.push(['invalidate', file]) };
  const adapter = {};
  const context = {
    adapter, fileTreeAdapter: adapter, mountWritesPaused: false, workbenchPanePick: null,
    workbenchSearch: { index }, _flatTreePaths: pair.map(result => result.file), workbenchHome: { element: { open: true } },
    pane1: right, focusedPaneState: () => left, allPaneOwners: () => [left, right],
    openingGraphFromWall: false, splitPending: false, splitActive: true, PANE_LEFT: 0,
    blockForTextDraft: () => false, cancelWorkbenchReturn: undefined, syncSplitControls() {},
    workbenchPickFor: pane => ({ pane }), paneLoadedTab: pane => pane.file, isWorkbenchPickAvailable: () => true,
    collectSettings() {}, collectPaneSettings() {}, commitAppearanceInput() {}, saveRuntimeNow: async () => true,
    prepareGraphForOpen: async file => ({ nodes: file === pair[0].file ? [{ id: 'a' }] : [] }),
    openWorkbenchPane: async (file, { pane }) => {
      calls.push(['open', file]);
      if (pane === right) return false;
      pane.file = file;
      return true;
    },
    openTab: async (file, pane) => { calls.push(['restore', file]); pane.file = file; return true; },
    switchFocusedPane() {},
  };
  const { openWorkbenchSearchComparison } = createClosures(['workspaceSearchNode', 'openWorkbenchSearchComparison'], context);
  assert.match(await openWorkbenchSearchComparison(pair, index, () => true), /已不在原图/);
  assert.deepEqual(calls, [['invalidate', 'beta.json']]);
  assert.equal(left.file, 'earlier-left.json');
  assert.equal(right.file, 'earlier-right.json');

  calls.length = 0;
  context.prepareGraphForOpen = async file => ({ nodes: [{ id: file === pair[0].file ? 'a' : 'b' }] });
  assert.match(await openWorkbenchSearchComparison(pair, index, () => true), /无法打开/);
  assert.deepEqual(calls, [['open', 'alpha.json'], ['open', 'beta.json'], ['restore', 'earlier-left.json']]);
  assert.equal(left.file, 'earlier-left.json');
  assert.equal(right.file, 'earlier-right.json');
  assert.equal(context.openingGraphFromWall, false);
  assert.equal(context.splitPending, false);
});

test('same-named graphs keep separate recovery snapshots and recent ordering across mounts', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const browser = recovery.createRecoveryStorage('notes.json', storage);
  const old = recovery.createRecoveryStorage('notes.json', storage, 'electron:d:/old');
  const next = recovery.createRecoveryStorage('notes.json', storage, 'electron:d:/new');
  browser.writeSnapshot('browser');
  old.writeSnapshot('old draft');
  old.markUnsynced();
  assert.equal(next.readSnapshot(), null);
  assert.equal(next.hasUnsynced(), false);
  next.writeSnapshot('new file');
  assert.equal(browser.readSnapshot(), 'browser');
  assert.equal(old.readSnapshot(), 'old draft');
  assert.deepEqual([...values.keys()].filter(key => key.startsWith('fg-data-')), ['fg-data-notes.json']);

  const history = createWorkbenchHistory(storage, 'electron:d:/old');
  history.visit('second.json');
  history.setShowAtStartup(false);
  const another = createWorkbenchHistory(storage, 'electron:d:/new');
  const candidates = ['first.json', 'second.json'];
  const revisited = createWorkbenchHistory(storage, 'electron:d:/old');
  assert.deepEqual(revisited.list(null, candidates), ['second.json']);
  assert.deepEqual(another.list(null, candidates), []);
  assert.equal(another.showAtStartup, false);
});

test('Android must not open its URI-changing picker while a closed-file operation is pending', async () => {
  const f = fixture();
  f.context.safIsAvailable = () => true;
  f.context.safPickDirectory = async () => assert.fail('must not change the URI');
  const write = deferred();
  const pending = f.mutations.run(() => write.promise);
  try {
    await f.openWorkspaceFolder();
    assert.equal(f.context.mountWritesPaused, false);
    assert.equal(f.mutations.switching, false);
    assert.equal(f.mutations.pending, 1);
    assert.equal(f.calls.length, 1);
    assert.match(f.calls[0][0], /文件操作尚未完成/);
  } finally {
    write.resolve();
    await pending;
  }
  assert.equal(f.mutations.pending, 0);
});
