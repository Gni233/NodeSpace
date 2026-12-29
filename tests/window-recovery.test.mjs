import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(compile(source)).toString('base64');
const keysUrl = moduleUrl(await read('storage-keys.ts'));
const { createRecoveryStorage } = await import(moduleUrl((await read('recovery-storage.ts'))
  .replace("'./storage-keys'", JSON.stringify(keysUrl))));
const { isReadableGraphSnapshot, serializeGraphSnapshot } = await import(moduleUrl(await read('graph-snapshot.ts')));
const { GraphRuntime, GraphRuntimeRegistry } = await import(moduleUrl(await read('graph-runtime.ts')));
const { UndoManager } = await import(moduleUrl((await read('undo-redo.ts'))
  .replace("'./toast'", JSON.stringify(moduleUrl('export const showToast = () => {};')))));
const orderModule = moduleUrl(await read('node-order.ts'));
const { repairCreatedOrders } = await import(orderModule);
const { normalizeStructureNodeSizing, normalizeStructureRelations, setStructureCollapsed } = await import(moduleUrl(
  (await read('structure-nodes.ts')).replace("'./node-order'", JSON.stringify(orderModule)),
));

const main = ts.createSourceFile('main.ts', await read('main.ts'), ts.ScriptTarget.ES2022, true);
let unload, home, readGraph, recoveredReads, desktopDiskReads, rememberDesktopDiskRead, externalChange, undo;
function visit(node) {
  if (ts.isCallExpression(node) && node.expression.getText(main) === 'window.addEventListener'
    && node.arguments[0]?.getText(main) === "'beforeunload'" && node.getText(main).includes('graphRecovery(')) {
    unload = node.getText(main);
  }
  if (ts.isBinaryExpression(node) && node.left.getText(main) === 'showWorkbench' && ts.isArrowFunction(node.right)) {
    home = node.right.getText(main);
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => decl.name.getText(main) === 'readGraphData')) {
    readGraph = node.getText(main);
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => decl.name.getText(main) === 'recoveredGraphReads')) {
    recoveredReads = node.getText(main);
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => decl.name.getText(main) === 'desktopDiskReads')) {
    desktopDiskReads = node.getText(main);
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => decl.name.getText(main) === 'rememberDesktopDiskRead')) {
    rememberDesktopDiskRead = node.getText(main);
  }
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'handleExternalGraphChange') externalChange = node.getText(main);
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(decl => decl.name.getText(main) === 'runFocusedHistory')) {
    undo = node.getText(main);
  }
  ts.forEachChild(node, visit);
}
visit(main);
assert.ok(home && unload);
assert.ok(readGraph && externalChange && undo);
const bindWindow = new Function('context', `with (context) {
  let showingWorkbench = false;
  ${compile(`${unload}; const showWorkbench = ${home};`)}
  return showWorkbench;
}`);
const bindExternalGraph = new Function('context', `with (context) {
  const desktopWorkspaceIssue = null;
  ${compile(`${recoveredReads ?? ''}\n${desktopDiskReads ?? ''}\n${rememberDesktopDiskRead ?? ''}\n${readGraph}\n${externalChange}\n${undo}`)}
  return { readGraphData, handleExternalGraphChange, runFocusedHistory };
}`);

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

const runtime = (fileName, label, dirty = false) => ({
  fileName, dirty, graph: { nodes: [{ id: 'node', label }], edges: [], groups: [] },
});
const labelOf = storage => JSON.parse(storage.readSnapshot()).nodes[0].label;

test('desktop recovery retains exact unedited disk bytes for its own mount', async () => {
  const runtime = new GraphRuntime('legacy.json');
  const scope = 'electron:d:/temporary/workspace';
  const raw = '{\r\n  "nodes": [], "edges": [], "groups": []\r\n}\r\n';
  assert.equal(runtime.expectedDesktopDiskVersion(scope), null);
  runtime.rememberDesktopDiskVersion(scope, raw);
  assert.equal(runtime.expectedDesktopDiskVersion(scope), raw);
  assert.equal(runtime.expectedDesktopDiskVersion('electron:d:/temporary/other'), null);

  runtime.markDirty();
  runtime.recoveryExpectedDisk = runtime.expectedDesktopDiskVersion(scope);
  await runtime.invalidateSaves();
  assert.equal(runtime.recoveryExpectedDisk, raw);
  const saved = '{"nodes":[],"edges":[],"groups":[]}';
  runtime.rememberDesktopDiskVersion(scope, saved);
  assert.equal(runtime.markSaved(), true);
  assert.equal(runtime.recoveryExpectedDisk, undefined);
  assert.equal(runtime.expectedDesktopDiskVersion(scope), saved);
});

function fixture(store, scope, ...runtimes) {
  const noop = () => {};
  const wall = { open: false };
  const panes = runtimes.map(runtime => ({ runtime }));
  const state = {
    runtimeRegistry: runtimes, allPaneOwners: () => panes, extraPanes: [], disposePane0CanvasEvents: null,
    markdownSourceEditor: null, markdownReferenceVisit: null, hasActiveTextDraft: () => false,
    saveSpaceViewportForPane: noop, serializeGraphSnapshot, collectRuntimeSettings: () => ({}),
    isVaultLocationTabId: name => name.startsWith('vault:'),
    graphRecovery: fileName => createRecoveryStorage(fileName, store, scope),
    workbenchHome: { element: wall, setVisible: value => { wall.open = value; }, visibleCover: noop },
    openingGraphFromWall: false, committedWorkbenchEntry: undefined, blockForTextDraft: () => false, draftComparison: null,
    closeNodeRelations: noop, closeSearchNeighbors: noop, closeEvidenceComparison: noop, closeTidyPreview: noop, closeGraphPath: noop,
    clearPaneMedia: noop, closeManualNotePreview: noop, imagePreviews: { sync: noop }, wordSea: { repaint: noop },
    overview: { hide: noop }, workbenchPanePick: null,
    invalidateWorkbenchCovers: noop, updateWorkbench: noop, refreshFileTree: async () => {},
    focusedPaneState: () => panes[0], paneLoadedTab: pane => pane.runtime.fileName,
    reportWorkbenchActionError: error => { throw error; }, searchReturn: null, workbenchSearch: null,
  };
  let close;
  state.window = { addEventListener(_type, listener) { close = listener; } };
  const showWorkbench = bindWindow(state);
  return { wall, returnHome: () => showWorkbench(true), close: () => close({}), recovery: state.graphRecovery };
}

test('closing an unchanged window from home preserves another window’s unsynced graph', async () => {
  const store = memoryStorage();
  const first = fixture(store, 'mounted-demo', runtime('shared.json', 'new draft', true));
  const second = fixture(store, 'mounted-demo', runtime('shared.json', 'old view'), runtime('unmodified.json', 'untouched'));
  await first.returnHome();
  await second.returnHome();
  assert.equal(first.wall.open, true);
  assert.equal(second.wall.open, true);
  first.close();
  second.close();
  const shared = first.recovery('shared.json');
  assert.equal(labelOf(shared), 'new draft');
  assert.equal(shared.hasUnsynced(), true);
  assert.equal(second.recovery('unmodified.json').readSnapshot(), null);
});

test('closing a clean browser graph from home leaves the newer saved file intact', async () => {
  const store = memoryStorage();
  const browser = fixture(store, null, runtime('shared.json', 'older open view'));
  const persisted = browser.recovery('shared.json');
  persisted.writeSnapshot(serializeGraphSnapshot(runtime('shared.json', 'last saved').graph, {}));
  await browser.returnHome();
  assert.equal(browser.wall.open, true);
  browser.close();
  assert.equal(labelOf(persisted), 'last saved');
  assert.equal(persisted.hasUnsynced(), false);
});

test('an unsaved window only flags its recovery after the new snapshot is stored', () => {
  const store = memoryStorage();
  const browser = fixture(store, 'mount', runtime('draft.json', 'pending changes', true));
  const persisted = browser.recovery('draft.json');
  persisted.writeSnapshot(serializeGraphSnapshot(runtime('draft.json', 'last saved').graph, {}));
  const write = store.setItem;
  store.setItem = function (key, value) {
    if (key.startsWith('fg-mounted-data:')) throw new Error('Storage quota exceeded');
    write.call(this, key, value);
  };
  browser.close();
  assert.equal(labelOf(persisted), 'last saved');
  assert.equal(persisted.hasUnsynced(), false);
});

async function reopenRecoveredGraph(useReplacement, mountedDesktop = false) {
  const file = 'shared.json';
  const store = memoryStorage();
  const scope = mountedDesktop ? 'electron:d:/temporary/workspace' : 'mounted-demo';
  const recovery = createRecoveryStorage(file, store, scope);
  const withAttachment = label => ({
    nodes: [{ id: 'node', label, mediaType: 'image', mediaUrl: `nodespace-attachment:${label}` }],
    edges: [], groups: [],
  });
  recovery.writeSnapshot(serializeGraphSnapshot(withAttachment('recovered')));
  recovery.markUnsynced();
  let disk = withAttachment('disk');
  const runtimeRegistry = new GraphRuntimeRegistry();
  const choices = [];
  const noop = () => {};
  const adapter = { readFile: async () => ({ ok: true, value: serializeGraphSnapshot(disk) }) };
  if (mountedDesktop) adapter.writeFileIfUnchanged = () => assert.fail('accepting an external refresh never writes it back');
  const external = bindExternalGraph({
    mountedStorageScope: scope,
    isVaultLocationTabId: () => false, graphRecovery: () => recovery, isReadableGraphSnapshot,
    adapter,
    confirmAction: async (_message, options) => { choices.push(options.confirm); return choices.length === 1 || useReplacement; },
    readRecoveryGraph: () => JSON.parse(recovery.readSnapshot()),
    repairGraphCreatedOrders: graph => graph, clearTransientCategoryVisuals: noop,
    normalizeVaultPath: path => path, vaultIndex: null,
    internalGraphWriteGuard: { shouldIgnore: () => false }, workbenchSearch: null,
    blockExternalForTextDraft: () => false, _extChangeLast: new Map(), EXT_CHANGE_DEBOUNCE: 500, setTimeout: noop,
    runtimeRegistry, refreshFileTree: noop, syncSpaceNavigation: noop, showToast: noop,
    hydrateGraphSpaceReferences: noop, refreshOpenSpaceReferences: noop, clearRuntimeDirty: noop, refreshWorkbenchGraphCover: noop,
    primaryRuntime: null, extraPanes: [], normalizeStructureRelations: noop, refreshStructureViews: noop, draw: noop,
  });
  const reopened = await external.readGraphData(file);
  const live = runtimeRegistry.acquire(file, {}, () => new GraphRuntime(file, reopened, new UndoManager()));
  assert.equal(live.dirty, false);
  assert.equal(live.graph.nodes[0].mediaUrl, 'nodespace-attachment:recovered');
  live.undoManager.pushSnapshot(withAttachment('previous-edit'));
  disk = withAttachment('replacement');
  await external.handleExternalGraphChange(file);
  return { live, recovery, choices, scope, diskVersion: serializeGraphSnapshot(disk) };
}

test('keeping the local version during an external replacement preserves a reopened draft and its attachment history', async () => {
  const { live, recovery, choices } = await reopenRecoveredGraph(false);
  assert.equal(live.graph.nodes[0].mediaUrl, 'nodespace-attachment:recovered');
  assert.deepEqual(choices, ['使用恢复副本', '使用磁盘版本']);
  assert.equal(live.externalConflict, true);
  assert.equal(recovery.hasUnsynced(), true);
  assert.equal(labelOf(recovery), 'recovered');
  assert.equal(live.undoManager.undo(live.graph), true);
  assert.equal(live.graph.nodes[0].mediaUrl, 'nodespace-attachment:previous-edit');
});

test('accepting the external replacement retains the reopened draft in undo history', async () => {
  const { live, recovery, choices } = await reopenRecoveredGraph(true);
  assert.deepEqual(choices, ['使用恢复副本', '使用磁盘版本']);
  assert.equal(live.externalConflict, false);
  assert.equal(live.graph.nodes[0].mediaUrl, 'nodespace-attachment:replacement');
  assert.equal(recovery.hasUnsynced(), false);
  assert.equal(live.undoManager.undo(live.graph), true);
  assert.equal(live.graph.nodes[0].mediaUrl, 'nodespace-attachment:recovered');
});

test('an accepted desktop replacement becomes the exact baseline for a subsequent outage', async () => {
  const { live, scope, diskVersion } = await reopenRecoveredGraph(true, true);
  assert.equal(live.recoveryExpectedDisk, undefined);
  assert.equal(live.expectedDesktopDiskVersion(scope), diskVersion);
  assert.equal(live.graph.nodes[0].label, 'replacement');
});

test('the external snapshot check accepts legacy optional fields and persisted endpoint objects', () => {
  const legacy = { nodes: [{ id: 'a' }, { id: 1 }] };
  assert.equal(isReadableGraphSnapshot(legacy), true);
  assert.equal(isReadableGraphSnapshot({ ...legacy, edges: [{ source: { id: 'a' }, target: 1 }], groups: null, settings: null }), true);
  assert.equal(isReadableGraphSnapshot({ ...legacy, edges: [{ source: 'a', target: null }] }), false);
  assert.equal(isReadableGraphSnapshot({ ...legacy, edges: [null] }), false);
  assert.equal(isReadableGraphSnapshot({ ...legacy, groups: ['invalid'] }), false);
  assert.equal(isReadableGraphSnapshot({ ...legacy, settings: ['invalid'] }), false);
  assert.equal(isReadableGraphSnapshot({ nodes: [null] }), false);
  assert.equal(isReadableGraphSnapshot({}), false);
});

test('a malformed external replacement leaves a shared folded graph and its next undo intact', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nodespace-folded-undo-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(folder)), path.resolve(tmpdir()));
    assert.ok(path.basename(folder).startsWith('nodespace-folded-undo-'));
    await rm(folder, { recursive: true, force: true });
  });
  const file = 'shared.json';
  const filePath = path.join(folder, file);
  const graph = {
    nodes: [
      { id: 'a', label: 'guide', resourceRef: { provider: 'vault', version: 1, kind: 'markdown', path: 'guide.md' } },
      { id: 'b', label: 'related', spaceRef: { provider: 'nodespace', version: 1, kind: 'node', graph: 'related.json', nodeId: 'ref' } },
      { id: 's', label: 'structure', structure: { memberIds: ['a', 'b'], collapsed: false } },
    ],
    edges: [{ source: 'a', target: 'b', label: 'real relationship' }], groups: [],
  };
  repairCreatedOrders(graph.nodes);
  normalizeStructureRelations(graph);
  const expanded = structuredClone(graph);
  const history = new UndoManager();
  history.pushSnapshot(graph);
  assert.equal(setStructureCollapsed(graph, 's', true), true);
  const collapsed = structuredClone(graph);
  await writeFile(filePath, serializeGraphSnapshot(collapsed), 'utf8');

  const registry = new GraphRuntimeRegistry();
  const first = { index: 1, activeMode: 'auto', graph, undoManager: history };
  const second = { index: 2, activeMode: 'auto', graph, undoManager: history };
  const live = registry.acquire(file, first, () => new GraphRuntime(file, graph, history));
  first.runtime = second.runtime = registry.acquire(file, second);
  const invalid = JSON.stringify({ ...collapsed, nodes: [{ id: 'replaced', label: 'external partial version' }], edges: [null] });
  await writeFile(filePath, invalid, 'utf8');

  const store = memoryStorage();
  const noop = () => {};
  const messages = [];
  let hydrationCalls = 0;
  const routes = bindExternalGraph({
    mountedStorageScope: 'mount',
    isVaultLocationTabId: () => false, graphRecovery: name => createRecoveryStorage(name, store, 'mount'), isReadableGraphSnapshot,
    adapter: { async readFile(name) { assert.equal(name, file); return { ok: true, value: await readFile(filePath, 'utf8') }; } },
    repairGraphCreatedOrders(data) { repairCreatedOrders(data.nodes || []); normalizeStructureNodeSizing(data); return data; },
    clearTransientCategoryVisuals: noop, normalizeVaultPath: value => value, vaultIndex: null,
    internalGraphWriteGuard: { shouldIgnore: () => false }, workbenchSearch: null,
    blockExternalForTextDraft: () => false, _extChangeLast: new Map(), EXT_CHANGE_DEBOUNCE: 500, setTimeout: noop,
    runtimeRegistry: registry, refreshFileTree: noop, syncSpaceNavigation: noop,
    showToast: message => messages.push(message), hydrateGraphSpaceReferences() { hydrationCalls++; }, refreshOpenSpaceReferences: noop,
    primaryRuntime: null, extraPanes: [first, second], normalizeStructureRelations,
    refreshStructureViews: noop, draw: noop, focusedExtraPane: () => second,
    paneRuntime: pane => pane.runtime, allPaneOwners: () => [first, second], retainRuntimeMedia: noop,
    reframeTidyRegions: noop, reinitializeRuntimeViews: noop, syncFocusedCommands: noop,
    scheduleSaveForPane(pane) {
      assert.equal(pane, second);
      assert.equal(pane.runtime.externalConflict, true);
      pane.runtime.markDirty();
    },
  });
  const failure = await routes.handleExternalGraphChange(file).catch(error => error);
  assert.deepEqual(live.graph, collapsed);
  assert.equal(failure, undefined);
  assert.equal(hydrationCalls, 0);
  assert.equal(live.externalConflict, true);
  assert.equal(messages.some(message => message.includes('保留本地内容')), true);
  assert.equal(await readFile(filePath, 'utf8'), invalid);

  routes.runFocusedHistory('undo');
  assert.equal(first.runtime, second.runtime);
  assert.deepEqual(first.graph, expanded);
  assert.deepEqual(second.graph, expanded);
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), true);
  assert.equal(live.dirty, true);
  assert.equal(await readFile(filePath, 'utf8'), invalid);
});
