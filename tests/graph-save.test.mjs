import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inlineNodeRadiusModule } from './helpers/node-radius-module.mjs';

const ts = createRequire(import.meta.url)('typescript');
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(compile(source)).toString('base64')}`;
const importTs = async name => import(moduleUrl(await read(name)));
const { GraphRuntime, GraphRuntimeRegistry } = await importTs('graph-runtime.ts');
const { writeFileAgainstVersion } = await importTs('file-adapter.ts');
const { WorkspaceMutationCoordinator } = await importTs('workspace-mutation-coordinator.ts');
const { mergeGraphSettingsWithDefaults, mergeGraphViewSettings, restoreLegacyFixedPositions, serializeGraphSnapshot } = await importTs('graph-snapshot.ts');
const { getExplicitGraphColor } = await importTs('utils/color.ts');
const semanticCode = compile(inlineNodeRadiusModule(await read('layouts/semantic.ts')));
const { computeSemanticLayout, stabilizeSemanticLayout } = await import(`data:text/javascript;base64,${Buffer.from(semanticCode).toString('base64')}`);
const toastModule = `data:text/javascript;base64,${Buffer.from('export const showToast = () => {};').toString('base64')}`;
const undoModule = compile((await read('undo-redo.ts')).replace("'./toast'", JSON.stringify(toastModule)));
const { UndoManager } = await import(`data:text/javascript;base64,${Buffer.from(undoModule).toString('base64')}`);
const { createRecoveryStorage } = await import(moduleUrl((await read('recovery-storage.ts'))
  .replace("'./storage-keys'", JSON.stringify(moduleUrl(await read('storage-keys.ts'))))));
const main = ts.createSourceFile('main.ts', await read('main.ts'), ts.ScriptTarget.ES2022, true);
const names = new Set(['clearRuntimeDirty', 'persistRuntimeSnapshot', 'saveRuntimeNow',
  'saveFocusedGraphWithFeedback', 'writeGraphSnapshot', 'reportSaveFailure', 'lastSaveErrorAt',
  'scheduleSaveForRuntime', 'scheduleSaveForPane', 'moveSavedSpaceViews',
  'migrateOpenFileCore']);
const declarations = [];
const paneSettingsNames = new Set(['DEFAULT_SETTINGS', 'applyPaneSettings', 'applyPrimaryPaneSettings',
  'normalizeLayoutMode', 'collectSettings', 'collectPaneSettings']);
const paneSettingsDeclarations = [];
const recoveryDeclarations = [];
const recoveryNames = new Set(['readGraphData', 'flushAllGraphs', 'recoveredGraphReads', 'markRecoveredRuntimeDirty', 'desktopDiskReads', 'rememberDesktopDiskRead']);
let beforeDesktopClose;
let loadExtraPaneSource;
let loadPrimaryPaneSource, loadRightPaneSource, openTabSource, migrateOpenFileSource;
function visit(node) {
  if ((ts.isVariableStatement(node) && node.declarationList.declarations.some(d => paneSettingsNames.has(d.name.getText(main))))
    || (ts.isFunctionDeclaration(node) && paneSettingsNames.has(node.name?.text))) {
    paneSettingsDeclarations.push(node.getText(main).replace(/^export /, ''));
  }
  if ((ts.isVariableStatement(node) && node.declarationList.declarations.some(d => recoveryNames.has(d.name.getText(main))))
    || (ts.isFunctionDeclaration(node) && recoveryNames.has(node.name?.text))) {
    recoveryDeclarations.push(node.getText(main));
  }
  if (ts.isCallExpression(node) && node.expression.getText(main) === 'electronApi?.onBeforeClose') {
    beforeDesktopClose = node.getText(main);
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => names.has(d.name.getText(main)))) {
    declarations.push(node.getText(main));
  }
  if (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => d.name.getText(main) === 'migrateOpenFile')) {
    migrateOpenFileSource = node.getText(main);
  }
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'loadGraphData') loadPrimaryPaneSource = node.getText(main);
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'loadGraphDataPane1') loadRightPaneSource = node.getText(main);
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'loadGraphForPane') loadExtraPaneSource = node.getText(main);
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'openTab') openTabSource = node.getText(main);
  ts.forEachChild(node, visit);
}
visit(main);
assert.equal(declarations.length, names.size);
const createSave = new Function('context', `with (context) { ${compile(declarations.join('\n'))}\nreturn saveFocusedGraphWithFeedback; }`);
const createSaveAndMove = new Function('context', `with (context) {
  ${compile([...declarations, migrateOpenFileSource].join('\n'))}
  return { saveFocusedGraphWithFeedback, migrateOpenFile, scheduleSaveForPane };
}`);
const loadRightPane = new Function('context', `with (context) { ${compile(loadRightPaneSource)}\nreturn loadGraphDataPane1; }`);
const loadPrimaryPane = new Function('context', `with (context) { ${compile(loadPrimaryPaneSource)}\nreturn loadGraphData; }`);
const loadExtraPane = new Function('context', `with (context) { ${compile(loadExtraPaneSource)}\nreturn loadGraphForPane; }`);
const createOpenTab = new Function('context', `with (context) { ${compile(openTabSource)}\nreturn openTab; }`);
const createPaneSettings = new Function('context', `with (context) {
  ${compile(paneSettingsDeclarations.join('\n'))}
  return { ${[...paneSettingsNames].join(', ')} };
}`);
const createRecoveryHandlers = new Function('context', `with (context) {
  const desktopWorkspaceIssue = null;
  ${compile([...declarations, ...recoveryDeclarations, beforeDesktopClose].join('\n'))}
  return { readGraphData, markRecoveredRuntimeDirty: typeof markRecoveredRuntimeDirty === 'function' ? markRecoveredRuntimeDirty : () => {} };
}`);

const mobile = ts.createSourceFile('fs-mobile.ts', await read('fs-mobile.ts'), ts.ScriptTarget.ES2022, true);
const importDeclarations = mobile.statements.filter(node =>
  (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => d.name.getText(mobile) === 'WORK_DIR'))
  || (ts.isFunctionDeclaration(node) && ['ensureWorkDir', 'importFilesMobile'].includes(node.name?.text)));
const createMobileImporter = new Function('context', `with (context) {
  ${compile(importDeclarations.map(node => node.getText(mobile).replace(/^export /, '')).join('\n'))}
  return importFilesMobile;
}`);

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function fixture() {
  const runtimeRegistry = new GraphRuntimeRegistry();
  const pane = { dirtyTabs: new Set(['extra.json']) };
  const primaryRuntime = runtimeRegistry.acquire('primary.json', {}, () => new GraphRuntime('primary.json'));
  const runtime = runtimeRegistry.acquire('extra.json', pane, () => new GraphRuntime('extra.json'));
  pane.runtime = runtime;
  runtime.graph.nodes.push({ id: 'n', label: '草稿' });
  runtime.markDirty();
  const toasts = [], writes = [], recoveryEvents = [], searchChanges = [];
  const context = {
    focusedPaneIndex: 1, PANE_LEFT: 0, primaryRuntime, extraPanes: [pane], runtimeRegistry,
    dirtyTabs: new Set(['primary.json']), serializeGraphSnapshot, mergeGraphViewSettings,
    collectSettings: () => ({ gridVis: false }), collectPaneSettings: () => ({ gridVis: true }),
    syncSpaceNavigation() {}, refreshOpenSpaceReferences() {}, internalGraphWriteGuard: { mark() {} },
    mountWritesPaused: false, mountedStorageScope: null,
    graphRecovery: fileName => ({
      writeSnapshot: snapshot => (recoveryEvents.push([fileName, JSON.parse(snapshot)]), true),
      markUnsynced: () => (recoveryEvents.push('unsynced'), true), clearUnsynced: () => recoveryEvents.push('synced'),
    }),
    adapter: { writeFile: async (fileName, snapshot) => (writes.push([fileName, JSON.parse(snapshot)]), { ok: true, value: true }) },
    confirmAction: async () => false,
    isVaultLocationTabId: name => name.startsWith('vault:'),
    showToast: (message, type) => toasts.push({ message, type }),
  };
  context.workbenchSearch = { adapter: context.adapter, index: { invalidate: file => searchChanges.push(file) } };
  return { context, runtime, primaryRuntime, pane, toasts, writes, recoveryEvents, searchChanges, save: createSave(context) };
}

function moveFixture() {
  const f = fixture();
  const noop = () => {};
  const { context, runtime } = f;
  const oldPath = runtime.fileName;
  const newPath = 'renamed.json';
  const disk = new Map([[oldPath, serializeGraphSnapshot(runtime.graph)]]);
  context.adapter.writeFile = async (path, snapshot) => (disk.set(path, snapshot), { ok: true, value: true });
  Object.assign(context, {
    mountedStorageScope: 'electron:isolated', adapterScope: 'electron:isolated', activeTab: oldPath,
    collectRuntimeSettings: () => ({}), subsetOriginMoves: { record: noop }, vaultIndex: null,
    allPaneOwners: () => [f.pane], paneViewportTabs: new WeakMap(), paneViewportSaveTimers: new WeakMap(),
    saveSpaceViewportForPane: noop, spaceViewportMemory: { moveSpace: noop }, workbenchPositionMemory: { move: noop },
    graphRecovery: () => ({ writeSnapshot: () => true, markUnsynced: noop, clearUnsynced: noop, hasUnsynced: () => false, delete: noop }),
    rewriteSpaceReferenceGraphIds: () => 0,
    graphDraftStore: { move: async () => {} }, graphPrintStore: { move: async () => {} },
    readingRouteMemory: { move: () => true }, moveReadingRouteSessions: noop,
    renameOpenFile: noop, persistTabs: noop, sidebar: { syncActiveFile: noop },
  });
  context.workspaceMutations = new WorkspaceMutationCoordinator(() => ({adapter: context.adapter, scope: context.mountedStorageScope, paused: context.mountWritesPaused}));
  const { saveFocusedGraphWithFeedback, migrateOpenFile } = createSaveAndMove(context);
  const performMove = () => {
    const raw = disk.get(oldPath);
    assert.ok(raw);
    assert.equal(disk.has(newPath), false);
    disk.set(newPath, raw);
    disk.delete(oldPath);
    return { ok: true, value: true };
  };
  return { ...f, oldPath, newPath, disk, performMove, saveFocusedGraphWithFeedback, migrateOpenFile };
}

test('moving a graph waits for its active save and does not replay the saved snapshot over a newer version', async () => {
  const f = moveFixture();
  const started = deferred(), release = deferred();
  const writtenPaths = [];
  const newer = serializeGraphSnapshot({ nodes: [{ id: 'n', label: 'newer external bytes' }], edges: [], groups: [] });
  const writeFile = f.context.adapter.writeFile;
  f.context.adapter.writeFile = async (path, snapshot) => {
    writtenPaths.push(path);
    if (writtenPaths.length !== 1) return writeFile(path, snapshot);
    started.resolve();
    await release.promise;
    const result = await writeFile(path, snapshot);
    f.disk.set(path, newer);
    return result;
  };

  const saving = f.saveFocusedGraphWithFeedback();
  await started.promise;
  assert.equal(f.runtime.savePending, true);
  let moved = false;
  const moving = f.migrateOpenFile(f.oldPath, f.newPath, async () => {
    moved = true;
    return f.performMove();
  });
  assert.equal(moved, false);
  release.resolve();
  await saving;
  assert.equal(await moving, true);
  assert.equal(f.disk.has(f.oldPath), false);
  assert.equal(f.disk.get(f.newPath), newer);
  assert.deepEqual(writtenPaths, [f.oldPath]);
});

test('a failed save before moving retains the original path and unsynced draft', async t => {
  const f = moveFixture();
  t.after(() => f.runtime.cancelPendingSave());
  const started = deferred(), release = deferred();
  const original = serializeGraphSnapshot({ nodes: [{ id: 'n', label: 'last saved' }], edges: [], groups: [] });
  f.disk.set(f.oldPath, original);
  const writeAttempts = [];
  f.context.adapter.writeFile = async path => {
    writeAttempts.push(path);
    if (writeAttempts.length === 1) { started.resolve(); await release.promise; }
    return { ok: false, error: 'locked source' };
  };
  const recovered = {};
  f.context.graphRecovery = path => ({
    writeSnapshot: snapshot => { recovered[path] = snapshot; return true; },
    markUnsynced: () => true, hasUnsynced: () => Boolean(recovered[path]),
  });

  const saving = f.saveFocusedGraphWithFeedback();
  await started.promise;
  const moving = f.migrateOpenFile(f.oldPath, f.newPath, async () => assert.fail('unsaved content must stop the move'));
  release.resolve();
  await saving;
  assert.equal(await moving, false);
  assert.equal(f.disk.get(f.oldPath), original);
  assert.equal(f.disk.has(f.newPath), false);
  assert.deepEqual(writeAttempts, [f.oldPath, f.oldPath]);
  assert.equal(JSON.parse(recovered[f.oldPath]).nodes[0].label, '草稿');
  assert.equal(f.runtime.fileOperationActive, false);
  assert.equal(f.runtime.dirty, true);
});

test('opening the moved graph while metadata catches up reuses its pending undo history', async () => {
  const f = moveFixture();
  const metadataStarted = deferred(), finishMetadata = deferred();
  f.runtime.undoManager = new UndoManager();
  f.runtime.undoManager.pushSnapshot({ nodes: [{ id: 'n', label: 'previous edit' }], edges: [], groups: [] });
  f.runtime.markSaved();
  f.context.graphDraftStore.move = async () => { metadataStarted.resolve(); await finishMetadata.promise; };
  const moving = f.migrateOpenFile(f.oldPath, f.newPath, async () => f.performMove());
  const completed = moving.then(result => ({ result }), error => ({ error }));
  await metadataStarted.promise;
  assert.equal(f.disk.has(f.newPath), true);
  const registry = f.context.runtimeRegistry;
  const secondPane = registry.acquire(f.newPath, {}, () => new GraphRuntime(f.newPath, JSON.parse(f.disk.get(f.newPath)), new UndoManager()));
  finishMetadata.resolve();
  assert.equal(secondPane, f.runtime);
  assert.deepEqual(await completed, { result: true });
  assert.equal(registry.get(f.oldPath), null);
  assert.equal(secondPane.undoManager.undo(secondPane.graph), true);
  assert.equal(secondPane.graph.nodes[0].label, 'previous edit');
});

test('a successful graph move rebinds only its live camera and clears its pending old-path save', async () => {
  const f = moveFixture();
  f.runtime.markSaved();
  const sibling = {};
  const otherTab = '其他目录/extra.json';
  const tabs = new WeakMap([[f.pane, f.oldPath], [sibling, otherTab]]);
  const timers = new WeakMap([[f.pane, 'target-timer'], [sibling, 'other-timer']]);
  const events = [];
  Object.assign(f.context, {
    allPaneOwners: () => [f.pane, sibling],
    paneViewportTabs: tabs, paneViewportSaveTimers: timers,
    clearTimeout: timer => events.push(['cancel', timer]),
    saveSpaceViewportForPane: pane => events.push(['save', tabs.get(pane)]),
    spaceViewportMemory: { moveSpace: (...ids) => events.push(['move', ...ids]) },
    workbenchPositionMemory: { move: (...ids) => events.push(['move-position', ...ids]) },
  });
  assert.equal(await f.migrateOpenFile(f.oldPath, f.newPath, async () => ({ ok: false, error: 'target occupied' })), false);
  assert.deepEqual(events, []);
  assert.equal(tabs.get(f.pane), f.oldPath);
  assert.equal(await f.migrateOpenFile(f.oldPath, f.newPath, async () => f.performMove()), true);
  assert.deepEqual(events, [
    ['cancel', 'target-timer'],
    ['save', f.oldPath],
    ['move', f.oldPath, f.newPath],
    ['move-position', f.oldPath, f.newPath],
  ]);
  assert.equal(tabs.get(f.pane), f.newPath);
  assert.equal(tabs.get(sibling), otherTab);
  assert.equal(timers.has(f.pane), false);
  assert.equal(timers.get(sibling), 'other-timer');
});

test('reopening the right split pane preserves the shared graph and its pending save', async t => {
  const fileName = 'shared.json';
  const runtimeRegistry = new GraphRuntimeRegistry();
  const pane1 = { activeTab: fileName, openTabs: [fileName], activeMode: 'auto', nodeSprites: new Map([['old', {}]]) };
  const runtime = runtimeRegistry.acquire(fileName, {}, () => new GraphRuntime(fileName));
  assert.equal(runtimeRegistry.acquire(fileName, pane1), runtime);
  pane1.runtime = runtime;
  pane1.graph = runtime.graph;
  const node = { id: 'n', label: '准备保存的记录' };
  runtime.graph.nodes.push(node);
  runtime.markDirty();
  const pendingSave = runtime.saveTimeout = setTimeout(() => {}, 10000);
  t.after(() => runtime.cancelPendingSave());
  const sim = { setStaticMode() {}, initSim() {} };
  runtime.simManager = pane1.simManager = sim;
  const noop = () => {};
  let reads = 0;
  let drawCount = 0;
  const layouts = [];
  const reopen = loadRightPane({
    pane1, pixi1: null, runtimeRegistry, sharedState: {}, DEFAULT_SETTINGS: {}, simManager1: sim, extraSims: [sim],
    mergeGraphSettingsWithDefaults,
    PANE_RIGHT: 1, focusedPaneIndex: 0, pane1Container: {}, loadingOverlay: { style: {} },
    beginPaneGraphLoad: () => () => true,
    exitStructureForPane: noop, clearPaneStructureBoundaries: noop, clearPaneLayout: noop, prepareRuntimeForSharing: noop,
    findExistingForFile: () => null, createSimManager: () => sim, applyPaneSettings: noop,
    hydrateGraphResourceReferencePreviews: noop, hydrateGraphSpaceReferences: noop,
    readGraphData: async () => { reads++; return { nodes: [], edges: [], groups: [] }; },
    isBuiltin: () => false, restorePaneOpeningViewport: () => true,
    applyPaneCanvasBg: noop, getAccentColorsForTheme: () => ({}),
    activateSemanticLayoutForPane: (...args) => layouts.push(args),
    pixiDrawPane1: () => { drawCount++; }, setTimeout: noop,
  });

  await reopen(fileName);
  assert.equal(reads, 0);
  assert.equal(pane1.nodeSprites.size, 0);
  assert.equal(pane1.runtime, runtime);
  assert.equal(runtime.ownerCount, 2);
  assert.deepEqual(runtime.graph.nodes, [node]);
  assert.equal(runtime.saveTimeout, pendingSave);
  assert.equal(drawCount, 1);
  assert.deepEqual(layouts, [[pane1, false, { drawOnSettle: false }]]);
  await reopen(fileName, false);
  assert.equal(drawCount, 1);
  assert.equal(runtime.saveTimeout, pendingSave);
});

function graphRoundTripWindow(directory, index, realSettings = false) {
  const noop = () => {};
  const runtimeRegistry = new GraphRuntimeRegistry();
  const pane0 = { index: 0 };
  const pane1 = {
    index: index || 1, openTabs: [], activeMode: 'auto', dirtyTabs: new Set(), nodeSprites: new Map(),
    get graph() { return this.runtime.graph; },
  };
  const primaryRuntime = runtimeRegistry.acquire('left.json', pane0, () => new GraphRuntime('left.json'));
  pane1.runtime = runtimeRegistry.acquire('right.json', pane1, () => new GraphRuntime('right.json'));
  const sim = { getSim: () => null, setStaticMode: noop, initSim: noop };
  const writes = [];
  const adapter = {
    async readFile(file) {
      try { return { ok: true, value: await readFile(path.join(directory, file), 'utf8') }; }
      catch (error) { return error.code === 'ENOENT' ? { ok: true, value: null } : { ok: false, error: error.message }; }
    },
    async writeFile(file, snapshot) {
      writes.push(file);
      await writeFile(path.join(directory, file), snapshot, 'utf8');
      return { ok: true, value: true };
    },
    async createFile(file, snapshot) {
      try {
        await writeFile(path.join(directory, file), snapshot, { encoding: 'utf8', flag: 'wx' });
        writes.push(file);
        return { ok: true, value: 'created' };
      } catch (error) {
        return error.code === 'EEXIST' ? { ok: true, value: 'exists' } : { ok: false, error: error.message };
      }
    },
  };
  const context = {
    PANE_LEFT: 0, PANE_RIGHT: 1, focusedPaneIndex: index, extraPanes: index === 2 ? [{ dirtyTabs: new Set() }, pane1] : [pane1],
    primaryRuntime, pane0, pane1, runtimeRegistry, GraphRuntime, UndoManager,
    activeTab: primaryRuntime.fileName, graph: primaryRuntime.graph, undoManager: null,
    layoutMode: 'auto', savedFixedNodes: [], nodeSprites: new Map(), dirtyTabs: new Set(),
    simManager: sim, simManager1: sim, extraSims: [sim], pixi: null, pixi1: null,
    pixiContainer: {}, pane1Container: {}, loadingOverlay: { style: {} },
    DEFAULT_SETTINGS: { graphTheme: 'paper-light', layoutMode: 'auto' }, graphTheme: 'paper-light',
    _pane0AccentColor: 0, _pane0AccentAltColor: 0, gridSnapEnabled: false,
    sharedState: { setFocusModeFn: noop }, updateInfoRef: { current: noop },
    exitStructureForPane: noop, clearPaneStructureBoundaries: noop, clearPaneLayout: noop,
    beginPaneGraphLoad: () => () => true, updateGwGh: noop, clearGridCache: noop,
    findExistingForFile: () => null, createSimManager: () => sim, isBuiltin: () => false,
    applyPrimaryPaneSettings: noop, applyPaneSettings: noop, restorePaneOpeningViewport: () => true,
    hydrateGraphResourceReferencePreviews: noop, hydrateGraphSpaceReferences: noop,
    applyPaneCanvasBg: noop, applyUIToFocusedPane: noop, getAccentColorsForTheme: () => ({ accent: 0, accentAlt: 0 }),
    normalizeLayoutMode: value => value, clearEd: noop, activateSemanticLayoutForPane: noop,
    draw: noop, pixiDrawPane1: noop, setTimeout: noop,
    readGraphData: async file => JSON.parse(await readFile(path.join(directory, file), 'utf8')),
    adapter, serializeGraphSnapshot, mergeGraphSettingsWithDefaults, mergeGraphViewSettings, writeFileAgainstVersion,
    isVaultLocationTabId: () => false, mountWritesPaused: false, mountedStorageScope: null,
    collectSettings: () => context.graph.settings, collectPaneSettings: () => pane1.graph.settings,
    collectRuntimeSettings: runtime => runtime.graph.settings,
    markRecoveredRuntimeDirty: noop,
    graphRecovery: () => ({ writeSnapshot: () => true, clearUnsynced: noop }),
    internalGraphWriteGuard: { mark: noop }, syncSpaceNavigation: noop, refreshOpenSpaceReferences: noop,
    workbenchSearch: null, showToast: noop,
  };
  const pane = index === 0 ? pane0 : pane1;
  if (realSettings) {
    Object.assign(context, {
      DEFAULT_CANVAS_FONT: 'serif', DEFAULT_GRAPH_THEME: 'paper-light', DEFAULT_SEMANTIC_CARD_DENSITY: 'nodes',
      activeMode: 'auto', starRotateMode: false, partialGridSnap: false, applyGridSnapLayout: noop,
      document: { documentElement: { style: { setProperty: noop } } }, setNodeFontFamily: noop,
    });
    const settings = createPaneSettings(context);
    Object.assign(context, settings.DEFAULT_SETTINGS, settings, { activeMode: 'auto', fontFamily: 'serif' });
    const paneKeys = { layoutMode: 'activeMode', gridSnap: 'gridSnapEnabled' };
    for (const setting of Object.keys(settings.DEFAULT_SETTINGS)) {
      const key = paneKeys[setting] ?? setting;
      Object.defineProperty(pane0, key, {
        get: () => context[key],
        set: value => { context[key] = value; },
      });
    }
  }
  const open = index === 0 ? loadPrimaryPane(context) : index === 1 ? loadRightPane(context)
    : (name, draw, prepared) => loadExtraPane(context)(pane, name, draw, prepared);
  return {
    context, writes, open, save: createSave(context), current: () => index === 0 ? context.graph : pane1.graph,
    settings: () => ({ gridSnap: pane.gridSnapEnabled, layoutMode: pane.activeMode }),
  };
}

test('legacy fixed force coordinates supply the whole position when x or y is missing', () => {
  const graph = {
    nodes: [
      { id: 'force-only', fixed: true, fx: -280, fy: 215 },
      { id: 'partial', fixed: true, x: 91, y: null, fx: 0, fy: -12 },
      { id: 'complete', fixed: true, x: 0, y: 19, fx: -52, fy: 30 },
      { id: 'incomplete-force', fixed: true, fx: 37, fy: null },
      { id: 'nonfinite-force', fixed: true, x: 18, fx: Infinity, fy: 20 },
      { id: 'unfixed', fixed: false, fx: 13, fy: 18 },
    ],
    edges: [{ source: { id: 'force-only' }, target: { id: 'complete' } }],
    groups: [{ id: 'old-group', label: '旧分组' }],
    settings: { graphTheme: 'atom-dark', layoutMode: 'default' },
  };
  const before = structuredClone(graph);
  restoreLegacyFixedPositions(graph);
  assert.deepEqual(graph.nodes.slice(0, 2), [
    { ...before.nodes[0], x: -280, y: 215 },
    { ...before.nodes[1], x: 0, y: -12 },
  ]);
  assert.deepEqual(graph.nodes.slice(2), before.nodes.slice(2));
  assert.deepEqual(graph.edges, before.edges);
  assert.deepEqual(graph.groups, before.groups);
  assert.deepEqual(graph.settings, before.settings);
  const restored = structuredClone(graph);
  restoreLegacyFixedPositions(graph);
  assert.deepEqual(graph, restored);

  const layout = computeSemanticLayout(graph);
  for (const node of graph.nodes.slice(0, 3)) {
    const position = layout.positions.get(node.id);
    assert.deepEqual([position.x, position.y, position.pinned], [node.x, node.y, true]);
  }
  const reopened = JSON.parse(serializeGraphSnapshot(graph));
  restoreLegacyFixedPositions(reopened);
  assert.deepEqual(reopened.nodes.slice(0, 3), restored.nodes.slice(0, 3));
});

for (const [index, title] of ['primary', 'split'].entries()) {
  test(`legacy colors keep their raw values through open, save and reopen in the ${title} pane`, async t => {
    const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-legacy-colors-'));
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
      assert.ok(path.basename(directory).startsWith('nodespace-legacy-colors-'));
      await rm(directory, { recursive: true, force: true });
    });
    const nodes = [
      { id: 'black-placeholder', color: '#000000' },
      { id: 'blue-placeholder', color: '#5B8FF9' },
      { id: 'black-chosen', color: '#000000', colorMode: 'custom' },
      { id: 'blue-chosen', color: '#5B8FF9', colorMode: 'custom' },
      { id: 'theme-chosen', color: '#e8684a', colorMode: 'theme' },
      { id: 'older-explicit', color: '#8b7563' },
    ];
    const settings = { graphTheme: 'paper-dark', layoutMode: 'auto', nodeColorStyle: 'hierarchical', glowAppearance: false };
    const original = JSON.stringify({ nodes, edges: [], groups: [], settings }, null, 2);
    const name = 'legacy.json', file = path.join(directory, name);
    await writeFile(file, original, 'utf8');

    const opened = graphRoundTripWindow(directory, index);
    await opened.open(name, false);
    assert.deepEqual(opened.writes, []);
    assert.equal(await readFile(file, 'utf8'), original);
    await opened.save();
    assert.deepEqual(opened.writes, [name]);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(saved.nodes, nodes);
    assert.deepEqual(saved.settings, settings);

    const reopened = graphRoundTripWindow(directory, index);
    await reopened.open(name, false);
    assert.deepEqual(reopened.current().nodes, nodes);
    assert.deepEqual(reopened.current().settings, settings);
    assert.deepEqual(reopened.current().nodes.map(node => getExplicitGraphColor(node, 'node')),
      [null, null, '#000000', '#5B8FF9', null, '#8b7563']);
  });
}

for (const [index, title] of ['primary', 'first split', 'additional split'].entries()) {
  test(`an imported legacy graph retains grid snapping through the ${title} pane`, async t => {
    const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-legacy-grid-'));
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
      assert.ok(path.basename(directory).startsWith('nodespace-legacy-grid-'));
      await rm(directory, { recursive: true, force: true });
    });
    const importFiles = createMobileImporter({
      Filesystem: {
        mkdir: ({ path: relative, recursive }) => mkdir(path.join(directory, relative), { recursive }),
        writeFile: ({ path: relative, data }) => writeFile(path.join(directory, relative), data, 'utf8'),
      },
      Directory: { Data: 'DATA' }, Encoding: { UTF8: 'utf8' },
    });
    const cases = [
      ['modern', { layoutMode: 'auto' }, false],
      ['off', { layoutMode: 'gridsnap', gridSnap: false, partialGridSnap: true }, false],
      ['on', { layoutMode: 'gridsnap', gridSnap: true }, true],
      ['legacy', { layoutMode: 'gridsnap' }, true],
    ];
    for (const [title, settings, gridSnap] of cases) {
      const name = `${title}.json`;
      const source = path.join(directory, name);
      const target = path.join(directory, 'graphs', name);
      const original = Buffer.from(JSON.stringify({
        nodes: [{ id: 'n', label: '格点', x: 17, y: 29 }],
        edges: [], groups: [], settings: { ...settings, gridSp: 24 },
      }, null, 2).replace(/\n/g, '\r\n') + '\r\n');
      await writeFile(source, original);
      await importFiles([{ name, text: () => readFile(source, 'utf8') }]);
      assert.deepEqual(await readFile(target), original);

      const opened = graphRoundTripWindow(path.dirname(target), index, true);
      await opened.open(name, false);
      assert.deepEqual(opened.writes, []);
      assert.deepEqual(await readFile(target), original);
      assert.deepEqual(opened.settings(), { layoutMode: 'auto', gridSnap }, title);
      await opened.save();
      assert.deepEqual(opened.writes, [name]);
      assert.deepEqual(await readFile(source), original);
      const saved = JSON.parse(await readFile(target, 'utf8'));
      assert.equal(saved.settings.layoutMode, 'auto');
      assert.equal(saved.settings.gridSnap, gridSnap);
      assert.equal(saved.settings.partialGridSnap, settings.partialGridSnap ?? false);
      assert.equal(saved.settings.gridSp, 24);

      const reopened = graphRoundTripWindow(path.dirname(target), index, true);
      await reopened.open(name, false);
      assert.deepEqual(reopened.settings(), { layoutMode: 'auto', gridSnap });
      assert.deepEqual(reopened.writes, []);
    }
  });
}

async function unavailableWorkspace(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-recover-save-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('nodespace-recover-save-'));
    await rm(directory, { recursive: true, force: true });
  });
  const mount = path.join(directory, 'workspace');
  const offline = path.join(directory, 'temporarily-offline');
  const name = 'graph.json';
  const file = path.join(mount, name);
  await mkdir(mount);
  const original = serializeGraphSnapshot({ nodes: [{ id: 'n', label: '磁盘版' }], edges: [], groups: [] });
  await writeFile(file, original);
  const values = new Map();
  const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const graphRecovery = fileName => createRecoveryStorage(fileName, store, mount);
  const recovery = graphRecovery(name);
  const label = snapshot => JSON.parse(snapshot).nodes[0].label;
  const newWindow = (index, useRecovery) => {
    const opened = graphRoundTripWindow(mount, index);
    const choices = [], closeEvents = [], toasts = [];
    let close;
    const noop = () => {};
    const { context } = opened;
    Object.assign(context, {
      graphRecovery,
      readRecoveryGraph: fileName => JSON.parse(graphRecovery(fileName).readSnapshot()),
      repairGraphCreatedOrders: data => data,
      clearTransientCategoryVisuals: noop,
      confirmAction: async message => { choices.push(message); return useRecovery; },
      electronApi: {
        onBeforeClose: handler => { close = handler; },
        confirmClose: () => closeEvents.push('confirmed'),
        cancelClose: () => closeEvents.push('cancelled'),
      },
      markdownSourceEditor: null, hasActiveTextDraft: () => false,
      showToast: (message, type) => toasts.push([message, type]),
    });
    Object.assign(context, createRecoveryHandlers(context));
    return { ...opened, close: () => close(), choices, closeEvents, toasts };
  };
  const first = newWindow(0, true);
  await first.open(name, false);
  first.current().nodes[0].label = '恢复草稿';
  first.context.primaryRuntime.markDirty();
  await rename(mount, offline);
  await first.save();
  assert.equal(await readFile(path.join(offline, name), 'utf8'), original);
  assert.equal(recovery.hasUnsynced(), true);
  assert.equal(label(recovery.readSnapshot()), '恢复草稿');
  assert.ok(first.toasts.some(([message, type]) => type === 'error' && /ENOENT/.test(message)));
  return { newWindow, recovery, file, name, original, mount, label, restore: () => rename(offline, mount) };
}

for (const [index, title] of ['primary', 'first split', 'additional split'].entries()) {
  test(`closing the ${title} pane saves an explicitly reopened recovery after the workspace returns`, async t => {
    const fixture = await unavailableWorkspace(t);
    const { newWindow, recovery, file, name, original, mount, label, restore } = fixture;
    if (index === 0) await restore();
    const reopened = newWindow(index, true);
    await reopened.open(name, false);
    assert.equal(reopened.current().nodes[0].label, '恢复草稿');
    assert.equal(reopened.choices.length, 1);
    assert.deepEqual(reopened.writes, []);
    assert.equal(recovery.hasUnsynced(), true);

    if (index > 0) {
      await reopened.close();
      assert.deepEqual(reopened.closeEvents, ['cancelled']);
      assert.equal(recovery.hasUnsynced(), true);
      assert.equal(label(recovery.readSnapshot()), '恢复草稿');
      await restore();
      await reopened.close();
      assert.deepEqual(reopened.closeEvents, ['cancelled', 'cancelled']);
      assert.equal(await readFile(file, 'utf8'), original);
      assert.equal(recovery.hasUnsynced(), true);
    }
    assert.equal(await readFile(file, 'utf8'), original);
    await reopened.close();
    assert.deepEqual(reopened.closeEvents, index === 0 ? ['confirmed'] : ['cancelled', 'cancelled', 'confirmed']);
    assert.equal(label(await readFile(file, 'utf8')), '恢复草稿');
    assert.equal(recovery.hasUnsynced(), false);
    assert.deepEqual(await readdir(mount), [name]);
  });
}

test('choosing the disk version clears its recovery choice without rewriting the graph on close', async t => {
  const { newWindow, recovery, file, name, original, restore } = await unavailableWorkspace(t);
  await restore();
  const reopened = newWindow(1, false);
  await reopened.open(name, false);
  assert.equal(reopened.choices.length, 1);
  assert.equal(reopened.current().nodes[0].label, '磁盘版');
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['confirmed']);
  assert.deepEqual(reopened.writes, []);
  assert.equal(recovery.hasUnsynced(), false);
  assert.equal(await readFile(file, 'utf8'), original);
});

test('an offline recovery preserves unobserved disk versions and rechecks before the consented overwrite', async t => {
  const { newWindow, recovery, file, name, label, restore } = await unavailableWorkspace(t);
  const reopened = newWindow(1, true);
  await reopened.open(name, false);
  const external = label => serializeGraphSnapshot({ nodes: [{ id: 'n', label }], edges: [], groups: [] });
  await restore();
  await writeFile(file, external('离线期间的外部修改'));
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['cancelled']);
  assert.equal(await readFile(file, 'utf8'), external('离线期间的外部修改'));
  assert.equal(label(recovery.readSnapshot()), '恢复草稿');
  assert.equal(reopened.context.pane1.runtime.externalConflict, true);

  reopened.context.confirmAction = async () => false;
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['cancelled', 'cancelled']);
  assert.deepEqual(reopened.writes, []);
  assert.equal(recovery.hasUnsynced(), true);

  const asked = deferred(), approve = deferred();
  reopened.context.confirmAction = async () => {
    asked.resolve();
    return approve.promise;
  };
  const closing = reopened.close();
  await Promise.race([asked.promise, closing]);
  await writeFile(file, external('确认期间的又一次修改'));
  approve.resolve(true);
  await closing;
  assert.deepEqual(reopened.closeEvents, ['cancelled', 'cancelled', 'cancelled']);
  assert.equal(await readFile(file, 'utf8'), external('确认期间的又一次修改'));
  assert.deepEqual(reopened.writes, []);
  assert.equal(label(recovery.readSnapshot()), '恢复草稿');
  assert.equal(recovery.hasUnsynced(), true);

  reopened.context.confirmAction = async () => true;
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['cancelled', 'cancelled', 'cancelled', 'confirmed']);
  assert.equal(label(await readFile(file, 'utf8')), '恢复草稿');
  assert.equal(recovery.hasUnsynced(), false);
});

test('restoring a missing file uses an exclusive create and preserves any competing file', async t => {
  const { newWindow, recovery, file, name, original, mount, label } = await unavailableWorkspace(t);
  const reopened = newWindow(1, true);
  await reopened.open(name, false);
  await mkdir(mount);
  const adapter = reopened.context.adapter;
  const create = adapter.createFile;
  adapter.createFile = async (...args) => {
    await writeFile(file, original, { flag: 'wx' });
    return create(...args);
  };
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['cancelled']);
  assert.deepEqual(reopened.writes, []);
  assert.equal(await readFile(file, 'utf8'), original);
  assert.equal(label(recovery.readSnapshot()), '恢复草稿');
  assert.equal(recovery.hasUnsynced(), true);
});

test('editing a reopened recovery during a closing write requires retrying with the latest draft', async t => {
  const { newWindow, recovery, file, name, label, restore } = await unavailableWorkspace(t);
  await restore();
  const reopened = newWindow(1, true);
  await reopened.open(name, false);
  const queued = deferred(), allow = deferred();
  const adapter = reopened.context.adapter;
  const write = adapter.writeFile;
  adapter.writeFile = async (...args) => {
    queued.resolve();
    await allow.promise;
    return write(...args);
  };
  const closing = reopened.close();
  await Promise.race([queued.promise, closing]);
  reopened.current().nodes[0].label = '恢复后又编辑';
  reopened.context.pane1.runtime.markDirty();
  allow.resolve();
  await closing;
  assert.deepEqual(reopened.closeEvents, ['cancelled']);
  assert.equal(label(await readFile(file, 'utf8')), '恢复草稿');

  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['cancelled', 'confirmed']);
  assert.equal(label(await readFile(file, 'utf8')), '恢复后又编辑');
  assert.equal(recovery.hasUnsynced(), false);
});

test('a deliberately empty recovered demo is not replaced by the original example on open', async t => {
  const { newWindow, recovery, file, name, original, restore } = await unavailableWorkspace(t);
  await restore();
  const emptySnapshot = serializeGraphSnapshot({ nodes: [], edges: [], groups: [] });
  assert.equal(recovery.writeSnapshot(emptySnapshot), true);
  const reopened = newWindow(0, true);
  Object.assign(reopened.context, {
    isBuiltin: fileName => fileName === name,
    BUILTIN_GRAPHS: { [name]: JSON.parse(original) },
    writeGraphData: (fileName, data) => reopened.context.adapter.writeFile(fileName, serializeGraphSnapshot(data)),
  });
  await reopened.open(name, false);
  assert.deepEqual(reopened.current().nodes, []);
  assert.deepEqual(reopened.writes, []);
  assert.equal(await readFile(file, 'utf8'), original);
  await reopened.close();
  assert.deepEqual(reopened.closeEvents, ['confirmed']);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).nodes, []);
  assert.equal(recovery.hasUnsynced(), false);
});

test('file navigation preserves the requested split through a slow save and keeps the old graph when saving fails', async () => {
  const left = { index: 0, runtime: new GraphRuntime('left.json') };
  const right = { index: 1, runtime: new GraphRuntime('right.json') };
  let focused = right;
  const saves = [], loads = [], selections = [];
  let committedFile = '';
  const firstSave = deferred();
  const noop = () => {};
  const context = {
    PANE_LEFT: 0, splitActive: true, extraPanes: [right], adapter: {}, hoveredMediaId: '',
    openTabRequests: new WeakMap(), markdownReferenceVisit: undefined,
    startupGraphUnavailable: undefined,
    _flatTreePaths: ['chosen.json', 'unavailable.json'], isVaultLocationTabId: () => false,
    prepareGraphForOpen: async () => undefined, graphOpenReadError: file => file, showToast: noop,
    commitAppearanceInput: () => { committedFile = focused.runtime.fileName; },
    paneRuntime: pane => pane.runtime, paneLoadedTab: pane => pane.runtime.fileName,
    focusedPaneState: () => focused, sidebar: { syncActiveFile: name => selections.push(name) },
    collectSettings: noop, collectPaneSettings: noop,
    saveRuntimeNow: runtime => {
      assert.equal(committedFile, runtime.fileName);
      saves.push(runtime.fileName);
      return firstSave.promise;
    },
    loadGraphForPane: (pane, fileName) => { loads.push([pane, fileName]); pane.runtime = new GraphRuntime(fileName); },
    clearAllMedia: noop, manuallyOpenedMediaIds: new Set(),
    loadLayouts: noop, renderModeBar: noop, syncSpaceNavigation: noop, persistTabs: noop, draw: noop,
  };
  context.fileTreeAdapter = context.adapter;
  const openTab = createOpenTab(context);

  const opening = openTab('chosen.json');
  focused = left;
  firstSave.resolve(true);
  await opening;
  assert.deepEqual(saves, ['right.json']);
  assert.deepEqual(loads, [[right, 'chosen.json']]);
  assert.deepEqual(selections, ['left.json']);

  focused = right;
  context.saveRuntimeNow = () => false;
  await openTab('blocked.json');
  assert.equal(loads.length, 1);
  assert.equal(right.runtime.fileName, 'chosen.json');
  assert.equal(selections.at(-1), 'chosen.json');

  context.saveRuntimeNow = () => true;
  context.prepareGraphForOpen = async () => null;
  assert.equal(await openTab('unavailable.json'), false);
  assert.equal(loads.length, 1);
  assert.equal(right.runtime.fileName, 'chosen.json');

  context.saveRuntimeNow = () => assert.fail('Reopening the current file should reuse the loaded graph');
  await openTab('chosen.json');
  assert.equal(loads.length, 1);
});

test('manual save reports success only after its captured graph writes and leaves the newly focused graph dirty', async () => {
  const f = fixture();
  const started = deferred(), finish = deferred();
  const writeFile = f.context.adapter.writeFile;
  f.context.adapter.writeFile = async (...args) => {
    started.resolve();
    await finish.promise;
    return writeFile(...args);
  };
  const saving = f.save();
  await started.promise;
  assert.deepEqual(f.toasts, []);
  f.context.focusedPaneIndex = 0;
  f.pane.runtime = f.primaryRuntime;
  f.pane.dirtyTabs.add('primary.json');
  finish.resolve();
  await saving;
  assert.deepEqual(f.writes.map(([file]) => file), ['extra.json']);
  assert.deepEqual(f.searchChanges, ['extra.json']);
  assert.equal(f.writes[0][1].settings.gridVis, true);
  assert.equal(f.runtime.dirty, false);
  assert.deepEqual([...f.pane.dirtyTabs], ['primary.json']);
  assert.deepEqual([...f.context.dirtyTabs], ['primary.json']);
  assert.match(f.toasts[0].message, /已保存.*extra/);
  assert.equal(f.toasts[0].type, 'success');
});

for (const returnVersion of ['unchanged', 'different', 'new']) {
  test(`a desktop save after disconnection checks the ${returnVersion} version before watcher delivery`, async t => {
    const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-returned-save-'));
    t.after(async () => {
      assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
      assert.ok(path.basename(directory).startsWith('nodespace-returned-save-'));
      await rm(directory, { recursive: true, force: true });
    });
    const f = fixture();
    const name = f.runtime.fileName;
    const scope = 'electron:' + directory;
    const mount = path.join(directory, 'workspace'), detached = path.join(directory, 'offline');
    const target = path.join(mount, name);
    await mkdir(mount);
    const original = '{\r\n  "nodes": [{"id":"n","label":"磁盘原文"}], "edges": [], "groups": []\r\n}\r\n';
    const foreign = '{"nodes":[{"id":"n","label":"外部版本"}],"edges":[],"groups":[]}';
    const newer = foreign.replace('外部版本', '确认后又改的版本');
    if (returnVersion !== 'new') await writeFile(target, original);

    const backing = new Map();
    const stored = createRecoveryStorage(name, {
      getItem: key => backing.get(key) ?? null,
      setItem: (key, value) => backing.set(key, value),
      removeItem: key => backing.delete(key),
    }, scope);
    const expectedWrites = [], prompts = [];
    let replacementBeforeWrite;
    const adapter = {
      async readFile(fileName) {
        assert.equal(fileName, name);
        try { return { ok: true, value: await readFile(target, 'utf8') }; }
        catch (error) { if (error.code !== 'ENOENT') throw error; return { ok: true, value: null }; }
      },
      async writeFile(fileName, data) {
        assert.equal(fileName, name);
        try { await writeFile(target, data); return { ok: true, value: true }; }
        catch (error) { return { ok: false, error: error.message }; }
      },
      async writeFileIfUnchanged(fileName, data, expected) {
        expectedWrites.push(expected);
        try { await readdir(mount); }
        catch (error) { if (error.code !== 'ENOENT') throw error; return { ok: false, error: error.message }; }
        const current = await adapter.readFile(fileName);
        if (current.value !== expected) return { ok: true, value: { conflict: current.value } };
        return adapter.writeFile(fileName, data);
      },
      async createFile(fileName, data) {
        assert.equal(fileName, name);
        await writeFile(target, data, { flag: 'wx' });
        return { ok: true, value: 'created' };
      },
    };
    Object.assign(f.context, {
      adapter, mountedStorageScope: scope, writeFileAgainstVersion, electronApi: null,
      graphRecovery: () => stored, readRecoveryGraph: () => null,
      repairGraphCreatedOrders: graph => graph, clearTransientCategoryVisuals() {},
      confirmAction: async (_message, options) => {
        prompts.push(options.confirm);
        if (replacementBeforeWrite) {
          await writeFile(target, replacementBeforeWrite);
          replacementBeforeWrite = undefined;
        }
        return true;
      },
    });
    const { readGraphData, markRecoveredRuntimeDirty } = createRecoveryHandlers(f.context);
    const opened = await readGraphData(name);
    assert.equal(markRecoveredRuntimeDirty(f.runtime, opened, new Set()), false);
    if (opened) f.runtime.graph = opened;
    f.runtime.graph.nodes[0].label = '本地草稿';
    f.runtime.markDirty();
    await rename(mount, detached);
    await f.save();
    assert.equal(f.runtime.recoveryExpectedDisk, returnVersion === 'new' ? null : original);
    assert.equal(stored.hasUnsynced(), true);
    assert.equal(JSON.parse(stored.readSnapshot()).nodes[0].label, '本地草稿');

    const offlineTarget = path.join(detached, name);
    if (returnVersion === 'different') await writeFile(offlineTarget, foreign);
    await rename(detached, mount);
    await f.save();
    if (returnVersion === 'different') {
      assert.equal(await readFile(target, 'utf8'), foreign);
      assert.deepEqual(prompts, []);
      assert.equal(stored.hasUnsynced(), true);
      assert.equal(f.runtime.recoveryExpectedDisk, foreign);

      replacementBeforeWrite = newer;
      await f.save();
      assert.equal(await readFile(target, 'utf8'), newer);
      assert.deepEqual(prompts, ['覆盖磁盘']);
      assert.equal(stored.hasUnsynced(), true);
      assert.equal(f.runtime.recoveryExpectedDisk, newer);

      await f.save();
      assert.deepEqual(prompts, ['覆盖磁盘', '覆盖磁盘']);
      assert.deepEqual(expectedWrites, [original, original, foreign, newer]);
    } else {
      assert.deepEqual(prompts, []);
      assert.deepEqual(expectedWrites, returnVersion === 'unchanged' ? [original, original] : []);
    }
    const saved = await readFile(target, 'utf8');
    assert.equal(JSON.parse(saved).nodes[0].label, '本地草稿');
    assert.equal(f.runtime.recoveryExpectedDisk, undefined);
    assert.equal(f.runtime.expectedDesktopDiskVersion(scope), saved);
    assert.equal(stored.hasUnsynced(), false);
  });
}

test('a write rejection keeps the graph dirty and preserves an unsynced recovery copy', async () => {
  const f = fixture();
  f.context.adapter.writeFile = async () => { throw new Error('permission denied'); };
  await f.save();
  assert.equal(f.runtime.dirty, true);
  assert.equal(f.pane.dirtyTabs.has('extra.json'), true);
  assert.equal(f.recoveryEvents[0][0], 'extra.json');
  assert.equal(f.recoveryEvents[0][1].nodes[0].label, '草稿');
  assert.equal(f.recoveryEvents[1], 'unsynced');
  assert.deepEqual(f.searchChanges, []);
  assert.deepEqual(f.toasts.map(({ type }) => type), ['error']);
});

test('queued desktop saves compare against the most recent successful local write', async () => {
  const f = fixture();
  const scope = 'electron:isolated';
  const previous = serializeGraphSnapshot({ nodes: [{ id: 'n', label: '较早的版本' }], edges: [], groups: [] });
  f.runtime.rememberDesktopDiskVersion(scope, previous);
  const started = deferred(), acknowledge = deferred();
  let disk = previous;
  const comparisons = [];
  Object.assign(f.context, { mountedStorageScope: scope, writeFileAgainstVersion });
  f.context.adapter.writeFile = async () => assert.fail('desktop runtime has a known disk version');
  f.context.adapter.writeFileIfUnchanged = async (_path, content, expected) => {
    assert.equal(expected, disk);
    comparisons.push(expected);
    disk = content;
    if (comparisons.length === 1) {
      started.resolve();
      await acknowledge.promise;
    }
    return { ok: true, value: true };
  };

  const first = f.save();
  await started.promise;
  const firstDisk = disk;
  f.runtime.graph.nodes.push({ id: 'second', label: '第二次编辑' });
  f.runtime.markDirty();
  const second = f.save();
  acknowledge.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(comparisons, [previous, firstDisk]);
  assert.deepEqual(JSON.parse(disk).nodes.map(node => node.label), ['草稿', '第二次编辑']);
  assert.equal(f.runtime.expectedDesktopDiskVersion(scope), disk);
  assert.equal(f.runtime.dirty, false);
  assert.equal(f.runtime.externalConflict, false);
  assert.equal(f.recoveryEvents.at(-1), 'synced');
  assert.ok(!f.recoveryEvents.includes('unsynced'));
});

test('a queued desktop conflict preserves newer local edits alongside the untouched external file', async () => {
  const f = fixture();
  const scope = 'electron:isolated';
  const previous = serializeGraphSnapshot({ nodes: [{ id: 'n', label: '较早的版本' }], edges: [], groups: [] });
  const external = previous.replace('较早的版本', '外部文件');
  f.runtime.rememberDesktopDiskVersion(scope, previous);
  const started = deferred(), acknowledge = deferred();
  let comparisons = 0;
  Object.assign(f.context, { mountedStorageScope: scope, writeFileAgainstVersion, collectRuntimeSettings: () => ({}) });
  f.context.adapter.writeFile = async () => assert.fail('an external file must not be overwritten');
  f.context.adapter.writeFileIfUnchanged = async (_path, _content, expected) => {
    assert.equal(expected, previous);
    comparisons++;
    started.resolve();
    await acknowledge.promise;
    return { ok: true, value: { conflict: external } };
  };

  const first = f.save();
  await started.promise;
  f.runtime.graph.nodes.push({ id: 'second', label: '第二次编辑' });
  f.runtime.markDirty();
  const second = f.save();
  acknowledge.resolve();
  await Promise.all([first, second]);
  assert.equal(comparisons, 1);
  assert.equal(f.runtime.recoveryExpectedDisk, external);
  assert.equal(f.runtime.dirty, true);
  assert.equal(f.runtime.externalConflict, true);
  assert.deepEqual(f.recoveryEvents[0][1].nodes.map(node => node.label), ['草稿', '第二次编辑']);
  assert.deepEqual(f.recoveryEvents.slice(1), ['unsynced']);
});

test('editing while a save is still writing keeps newer edits visibly unsaved', async () => {
  const f = fixture();
  const finish = deferred();
  f.context.adapter.writeFile = () => finish.promise;
  const saving = f.save();
  await Promise.resolve();
  f.runtime.graph.nodes[0].label = '更新的草稿';
  f.runtime.markDirty();
  finish.resolve({ ok: true, value: true });
  await saving;
  assert.equal(f.runtime.dirty, true);
  assert.equal(f.pane.dirtyTabs.has('extra.json'), true);
  assert.equal(f.recoveryEvents[0][1].nodes[0].label, '草稿');
  assert.deepEqual(f.toasts, []);
});

test('a split saves the layout memory paired with undone geometry and retains a newer reflow during the write', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-undo-autosave-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('nodespace-undo-autosave-'));
    await rm(directory, { recursive: true, force: true });
  });
  const f = fixture(), graph = f.runtime.graph;
  graph.nodes = [
    { id: 'root', label: '手记', headingLevel: 1, createdOrder: 0, tags: ['读书'] },
    { id: 'leaf', label: '窗边的一页', headingLevel: 3, createdOrder: 1, tags: ['读书'] },
  ];
  graph.edges = [{ source: 'root', target: 'leaf', kind: 'hierarchy' }];
  graph.groups = [{ id: 'old-group', label: '读书', displayMode: 'fluid', color: '#5B8FF9', opacity: 0.26 }];
  graph.settings = { graphTheme: 'paper-dark', layoutMode: 'auto' };
  const file = path.join(directory, f.runtime.fileName);
  const legacy = serializeGraphSnapshot(graph);
  await writeFile(file, legacy, 'utf8');

  const coordinates = nodes => nodes.map(({ id, x, y }) => [id, x, y]);
  const reflow = levelSpacing => {
    const ideal = computeSemanticLayout(graph, { levelSpacing, collapsedNodeIds: new Set(graph.nodes.map(node => node.id)) });
    const next = stabilizeSemanticLayout(graph, ideal, graph.settings.semanticLayoutMemory);
    graph.settings = { ...graph.settings, semanticLayoutMemory: next.memory };
    for (const node of graph.nodes) {
      const { x, y } = next.result.positions.get(node.id);
      Object.assign(node, { x, y });
    }
    return JSON.parse(JSON.stringify(next.memory));
  };
  const originalMemory = reflow(180);
  const history = new UndoManager();
  history.pushSnapshot(graph);
  graph.nodes[1].headingLevel = 2;
  reflow(220);
  assert.equal(history.undo(graph), true);
  assert.equal(graph.nodes[1].headingLevel, 3);
  assert.deepEqual(graph.settings.semanticLayoutMemory, originalMemory);

  const timers = [], writing = deferred(), allowWrite = deferred();
  f.pane.layout = { onGraphChanged() {} };
  const second = { index: 2, runtime: f.runtime, graph, dirtyTabs: new Set(), layout: { onGraphChanged() {} } };
  Object.assign(f.context, {
    extraPanes: [f.pane, second], collectPaneSettings: pane => ({ ...pane.graph.settings }),
    syncFocusedCommands() {}, syncReadingRoutePanel() {},
    setTimeout(callback) { timers.push(callback); return {}; },
  });
  f.context.adapter.writeFile = async (name, snapshot) => {
    assert.equal(name, f.runtime.fileName);
    writing.resolve();
    await allowWrite.promise;
    await writeFile(file, snapshot, 'utf8');
    return { ok: true, value: true };
  };
  const { scheduleSaveForPane } = createSaveAndMove(f.context);
  scheduleSaveForPane(second);
  const captureMemory = reflow(370), captureCoordinates = coordinates(graph.nodes);
  assert.notDeepEqual(captureMemory, originalMemory);
  assert.equal(await readFile(file, 'utf8'), legacy);
  assert.equal(timers.length, 1);

  const saving = timers.shift()();
  await writing.promise;
  const liveMemory = reflow(510);
  allowWrite.resolve();
  await saving;
  const saved = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(saved.nodes[1].headingLevel, 3);
  assert.deepEqual(coordinates(saved.nodes), captureCoordinates);
  assert.deepEqual(saved.settings.semanticLayoutMemory, captureMemory);
  assert.deepEqual(graph.settings.semanticLayoutMemory, liveMemory);
  assert.deepEqual(saved.groups, graph.groups);
  assert.equal(saved.settings.graphTheme, 'paper-dark');
  assert.equal(history.canRedo(), true);
});

test('cancelled and failed overwrites preserve external conflict until a successful confirmed write', async () => {
  const f = fixture();
  f.runtime.markExternalConflict();
  await f.save();
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.toasts, []);
  assert.equal(f.runtime.externalConflict, true);
  f.context.confirmAction = async () => true;
  const writeFile = f.context.adapter.writeFile;
  f.context.adapter.writeFile = async () => ({ ok: true, value: false });
  await f.save();
  assert.equal(f.runtime.externalConflict, true);
  assert.equal(f.runtime.dirty, true);
  f.context.adapter.writeFile = writeFile;
  await f.save();
  assert.equal(f.runtime.externalConflict, false);
  assert.equal(f.runtime.dirty, false);
  assert.equal(f.writes.length, 1);
  assert.equal(f.toasts.at(-1).type, 'success');
});

test('a new external edit invalidates prior overwrite consent and prevents queued writes from starting', async () => {
  const f = fixture();
  const started = deferred(), finish = deferred(), confirm = deferred();
  const inFlight = f.runtime.enqueueSave('previous snapshot', async () => {
    started.resolve();
    await finish.promise;
    return true;
  });
  await started.promise;
  const queued = f.runtime.enqueueSave('queued snapshot', async () => { throw new Error('conflict allowed pending write'); });
  f.runtime.markExternalConflict();
  f.context.confirmAction = () => confirm.promise;
  const saving = f.save();
  f.runtime.markExternalConflict();
  confirm.resolve(true);
  finish.resolve();
  await saving;
  assert.equal((await inFlight).current, false);
  assert.equal((await queued).saved, false);
  assert.deepEqual(f.writes, []);
  assert.equal(f.runtime.externalConflict, true);
  assert.equal(f.toasts[0].type, 'warning');
});

test('read-only projections and active file operations give clear feedback and never write', async () => {
  const f = fixture();
  f.runtime.fileOperationActive = true;
  await f.save();
  f.pane.runtime = new GraphRuntime('vault:notes.md');
  await f.save();
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.toasts.map(({ type }) => type), ['warning', 'info']);
});
