import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const snapshotSource = await readFile(new URL('../src/graph-snapshot.ts', import.meta.url), 'utf8');
const snapshotCode = ts.transpileModule(snapshotSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { isReadableGraphSnapshot } = await import(`data:text/javascript;base64,${Buffer.from(snapshotCode).toString('base64')}`);
const source = ts.createSourceFile('main.ts',
  await readFile(new URL('../src/main.ts', import.meta.url), 'utf8'),
  ts.ScriptTarget.ES2022, true);
const wanted = new Set(['loadWorkbenchCovers', 'navigateWorkbenchVault', 'invalidateWorkbenchCovers', 'workbenchNodeDestinations']);
const declarations = [];
function findDeclarations(node) {
  if (ts.isVariableDeclaration(node) && wanted.has(node.name.getText(source))) {
    declarations.push('const ' + node.getText(source) + ';');
  }
  ts.forEachChild(node, findDeclarations);
}
findDeclarations(source);
assert.equal(declarations.length, wanted.size);
const { outputText } = ts.transpileModule(declarations.join('\n'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
});
const makeLifecycle = new Function('context',
  'with (context) { ' + outputText + '\nreturn { loadWorkbenchCovers, navigateWorkbenchVault, invalidateWorkbenchCovers, workbenchNodeDestinations }; }');

const card = { id: 'vault:Notes/A.md', title: 'A', kind: 'resource' };
const pathInVault = 'Notes/A.md';
const snapshot = { cover: { points: [], links: [], nodeCount: 1, edgeCount: 0 }, palette: {} };
const fingerprint = { size: 100, mtime: 123, isDir: false };

function deferred() {
  let resolve;
  const promise = new Promise(onResolve => { resolve = onResolve; });
  return { promise, resolve };
}

test('an invalid graph publication leaves existing cover artwork alone', async () => {
  const scenario = fixture({ cached: null });
  const space = { id: 'project.json', title: '作品' };
  let content = '{}';
  scenario.context.adapter.statFile = async () => ({ ok: true, value: fingerprint });
  scenario.context.adapter.readFile = async () => ({ ok: true, value: content });

  await scenario.lifecycle.loadWorkbenchCovers([space]);
  assert.deepEqual(scenario.painted, []);
  assert.equal(scenario.reads.writes, 0);

  content = JSON.stringify({ nodes: [{ id: 'node', label: '原图节点' }] });
  await scenario.lifecycle.loadWorkbenchCovers([space]);
  assert.equal(scenario.painted[0]?.id, space.id);
  assert.equal(scenario.reads.writes, 1);
});

function fixture({ pause, cached = snapshot, holdVersion = fingerprint }) {
  const reads = { stat: 0, cache: 0, raw: 0, graph: 0, writes: 0 };
  const painted = [];
  const keys = [];
  const pending = deferred();
  const held = deferred();
  const waiting = value => {
    pending.resolve();
    return held.promise.then(() => value);
  };
  const context = {
    workbenchVaultPath: 'Notes',
    workbenchCoverRevision: 0,
    workbenchCoverQueue: null,
    loadingWorkbenchCovers: false,
    loadedWorkbenchCovers: new Set(),
    workbenchCoverSourceEpoch: 0,
    preparedWorkbenchCovers: new Map(),
    adapter: {},
    vaultIndex: { rootPath: 'temporary-vault' },
    mountedStorageScope: 'temporary-vault',
    mountedSAFVault: null,
    presetDefaults: { graphTheme: 'paper', nodeColorStyle: 'heading' },
    runtimeRegistry: new Map(),
    isReadableGraphSnapshot,
    DEFAULT_GRAPH_THEME: 'paper-light',
    cancelWorkbenchReturn: null,
    workbenchHome: { element: { open: true }, setCover: (id, cover) => painted.push({ id, cover }) },
    workbenchCoverCache: {
      get(key) {
        keys.push(key);
        reads.cache++;
        return pause === 'cache' && reads.cache === 1 ? waiting(cached) : Promise.resolve(cached);
      },
      set() { reads.writes++; },
    },
    focusedPaneState: () => ({}),
    paneLoadedTab: () => '',
    vaultPathFromTabId: id => id.slice('vault:'.length),
    vaultResourceForPath: relative => relative === pathInVault ? { path: pathInVault } : null,
    prepareObsidianBacklinks: async () => {},
    vaultMarkdownCoverVersion: () => 'links:1',
    joinVaultPath: (root, relative) => root + '/' + relative,
    window: { electronAPI: {
      async stat() {
        reads.stat++;
        return pause === 'stat' && reads.stat === 1 ? waiting(holdVersion) : fingerprint;
      },
    } },
    coverFileVersion: value => value ? value.size + ':' + value.mtime : undefined,
    coverFingerprint: raw => String(raw.length),
    async readVaultTextForPreview() {
      reads.raw++;
      return '# Note';
    },
    async readVaultGraphData() {
      reads.graph++;
      return { nodes: [], edges: [] };
    },
    buildWorkbenchCover: () => snapshot.cover,
    workbenchGraphPalette: () => snapshot.palette,
    updateWorkbench: () => {
      lastLoad = lifecycle.loadWorkbenchCovers(context.workbenchVaultPath === 'Notes' ? [card] : []);
    },
  };
  const lifecycle = makeLifecycle(context);
  let lastLoad;
  return {
    context, reads, painted, keys, pending: pending.promise, release: held.resolve, lifecycle,
    navigate(directory) {
      lifecycle.navigateWorkbenchVault(directory);
      return lastLoad;
    },
  };
}

test('a warm Vault cover resumed after rapid exits and returns uses one stat and one cache lookup', { timeout: 5000 }, async () => {
  const run = fixture({ pause: 'stat' });
  const initial = run.lifecycle.loadWorkbenchCovers([card]);
  await run.pending;
  for (let count = 0; count < 4; count++) {
    await run.navigate(null);
    await run.navigate('Notes');
  }
  run.release();
  await initial;
  assert.deepEqual(run.reads, { stat: 1, cache: 1, raw: 0, graph: 0, writes: 0 });
  assert.deepEqual(run.painted, [{ id: card.id, cover: snapshot.cover }]);
});

test('a late cache hit is kept for re-entry while no cover is painted in a different directory', { timeout: 5000 }, async () => {
  const run = fixture({ pause: 'cache' });
  const initial = run.lifecycle.loadWorkbenchCovers([card]);
  await run.pending;
  await run.navigate(null);
  run.release();
  await initial;
  assert.deepEqual(run.painted, []);
  assert.equal(run.context.preparedWorkbenchCovers.get(card.id), snapshot);
  await run.navigate('Notes');
  assert.deepEqual(run.reads, { stat: 1, cache: 1, raw: 0, graph: 0, writes: 0 });
  assert.deepEqual(run.painted, [{ id: card.id, cover: snapshot.cover }]);
});

test('a late cover is discarded if its source changes before the cache responds', { timeout: 5000 }, async () => {
  for (const change of [
    run => run.lifecycle.invalidateWorkbenchCovers(),
    run => { run.context.vaultIndex = { rootPath: 'another-vault' }; },
    run => { run.context.mountedStorageScope = 'another-vault'; },
  ]) {
    const run = fixture({ pause: 'cache' });
    const initial = run.lifecycle.loadWorkbenchCovers([card]);
    await run.pending;
    await run.navigate(null);
    change(run);
    run.release();
    await initial;
    assert.deepEqual(run.painted, []);
    assert.equal(run.context.preparedWorkbenchCovers.size, 0);
    await run.navigate('Notes');
    assert.deepEqual(run.reads, { stat: 2, cache: 2, raw: 0, graph: 0, writes: 0 });
    assert.deepEqual(run.painted, [{ id: card.id, cover: snapshot.cover }]);
  }
});

test('leaving a directory avoids a new Markdown read when its cache or file metadata is unavailable', { timeout: 5000 }, async () => {
  for (const run of [
    fixture({ pause: 'cache', cached: null }),
    fixture({ pause: 'stat', holdVersion: null }),
  ]) {
    const initial = run.lifecycle.loadWorkbenchCovers([card]);
    await run.pending;
    await run.navigate(null);
    run.release();
    await initial;
    assert.equal(run.reads.raw, 0);
    assert.equal(run.reads.graph, 0);
    assert.deepEqual(run.painted, []);
    assert.equal(run.context.preparedWorkbenchCovers.size, 0);
  }
});

test('a clean focused graph reuses the saved theme key and still supports a live override', async () => {
  const graph = { id: 'Graph.json', title: 'Graph' };
  for (const [stored, focused, expected] of [
    [undefined, 'paper-light', null],
    ['claude-dark', 'claude-dark', null],
    ['claude-dark', 'paper-light', 'paper-light'],
  ]) {
    const run = fixture({});
    run.context.focusedPaneState = () => ({ graphTheme: focused });
    run.context.paneLoadedTab = () => graph.id;
    run.context.runtimeRegistry.set(graph.id, { graph: { settings: { graphTheme: stored } } });
    run.context.adapter.statFile = async () => ({ ok: true, value: fingerprint });

    await run.lifecycle.loadWorkbenchCovers([graph]);

    assert.equal(run.keys.length, 1);
    assert.equal(JSON.parse(run.keys[0].theme)[1], expected);
    assert.deepEqual(run.painted, [{ id: graph.id, cover: snapshot.cover }]);
  }
});

test('an entry already in motion uses the viewport dimensions that finish resizing later', () => {
  const bounds = { left: 25, top: 11, width: 1013, height: 701, right: 1038, bottom: 712 };
  const viewport = {
    screenWidth: 1402, screenHeight: 881, scale: { x: 1.25 },
    toScreen(x, y) {
      return { x: this.screenWidth / 2 + x * this.scale.x, y: this.screenHeight / 2 + y * this.scale.x };
    },
  };
  const lifecycle = makeLifecycle({
    PANE_LEFT: 0,
    panePixi: () => ({ viewport, app: { canvas: { getBoundingClientRect: () => bounds } } }),
    nodeSprites: new Map([['b', { radius: 8, container: { visible: true, x: 45, y: -60, scale: { x: 1 } } }]]),
  });
  const destination = lifecycle.workbenchNodeDestinations({ index: 0 }, { cover: { points: [{ id: 'b' }] } });
  const initial = destination('b');
  assert.ok(initial.radius < 10);
  viewport.screenWidth = bounds.width;
  viewport.screenHeight = bounds.height;
  assert.deepEqual(destination('b'), { x: 587.75, y: 286.5, radius: 10 });
});
