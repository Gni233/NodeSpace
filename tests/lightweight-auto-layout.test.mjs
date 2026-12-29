import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function importTypeScriptModule(filePath) {
  const source = await readFile(filePath, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('static simulation retains only the supplied node array and no force state', async () => {
  const { createStaticSimulation, isStaticSimulation } = await importTypeScriptModule(
    path.join(root, 'src', 'static-simulation.ts'),
  );
  const nodes = [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 30, y: 40 },
  ];
  const simulation = createStaticSimulation(nodes);

  assert.equal(isStaticSimulation(simulation), true);
  assert.equal(simulation.nodes(), nodes);
  assert.equal(simulation.alpha(), 0);
  assert.equal(simulation.alphaTarget(), 0);
  assert.equal(simulation.force('link', { retainedByD3: true }), simulation);
  assert.equal(simulation.force('link'), undefined);
  assert.equal(simulation.alpha(1).alphaTarget(0.3).restart().tick().stop(), simulation);
  assert.equal(simulation.find(25, 35), nodes[1]);
  assert.equal(simulation.find(500, 500, 10), undefined);

  const replacement = [{ id: 'c', x: 2, y: 3 }];
  assert.equal(simulation.nodes(replacement), simulation);
  assert.equal(simulation.nodes(), replacement);
});

test('creating a node in a static view never duplicates document nodes or starts force timers', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const insertion = main.match(/^  const addNodeToSim = [\s\S]*?^  \};/m)?.[0];
  assert.ok(insertion);
  const output = ts.transpileModule(`${insertion}\nreturn addNodeToSim;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const { createStaticSimulation } = await importTypeScriptModule(path.join(root, 'src', 'static-simulation.ts'));
  const added = { id: 'new', label: '新记录', x: 20, y: 30 };
  const nodes = [{ id: 'existing', x: 0, y: 0 }, added];
  const simulation = createStaticSimulation(nodes);
  let refreshes = 0;
  const simManager = { getSim: () => simulation, isStaticMode: () => true, initStatic: () => { refreshes++; } };
  const noTimer = () => { throw new Error('Static insertion must not start a force release timer'); };
  const insert = new Function('simManager', 'temporaryNodeAnchors', 'setTimeout', 'requestAnimationFrame', output)(
    simManager, new WeakSet(), noTimer, noTimer,
  );
  insert(added);
  assert.equal(refreshes, 1);
  assert.equal(nodes.length, 2);
  assert.equal(nodes.filter(node => node.id === 'new').length, 1);
  assert.equal(nodes[1], added);

  // Force mode still receives a separate simulation node and its release timer.
  const forceNodes = [{ id: 'existing' }];
  const forceSimulation = {
    nodes: value => value ? forceSimulation : forceNodes,
    alpha: () => forceSimulation,
    alphaTarget: () => forceSimulation,
    restart: () => forceSimulation,
  };
  let releases = 0;
  const forceInsert = new Function('simManager', 'temporaryNodeAnchors', 'setTimeout', 'requestAnimationFrame', output)(
    { getSim: () => forceSimulation, isStaticMode: () => false }, new WeakSet(), () => { releases++; }, noTimer,
  );
  forceInsert(added);
  assert.equal(forceNodes.length, 2);
  assert.notEqual(forceNodes[1], added);
  assert.equal(releases, 1);
  assert.equal(nodes.length, 2);
});

test('automatic and card layouts use static graph runtimes while Pixi renders on demand', async () => {
  const [main, graphSim, pixiApp] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'graph-sim.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-app.ts'), 'utf8'),
  ]);
  const semanticSection = main.slice(
    main.indexOf('const applySemanticPositions'),
    main.indexOf('activateSemanticLayoutForPane ='),
  );

  assert.match(semanticSection, /targetSimManager\.initStatic/);
  assert.doesNotMatch(semanticSection, /targetSimManager\.initSim/);
  assert.match(main, /const usesStaticSimulation = mode === 'auto' \|\| coordinateLayoutModes\.has\(mode\)/);
  assert.match(main, /setStaticMode\(usesStaticSimulation\)/);
  assert.match(main, /coordinateLayoutModes\.has\(mode\)\) layoutPane\?\.simManager\?\.initStatic\(\)/);
  assert.match(graphSim, /createStaticSimulation\(nodes\)/);
  assert.match(graphSim, /uses graph nodes directly|uses graph nodes directly/i);
  assert.match(pixiApp, /autoStart:\s*false/);
  assert.match(main, /const renderPixiFrames/);
  assert.match(main, /pixi\?\.app\.render\(\)/);
  assert.doesNotMatch(main, /pixi\?\.app\?\.ticker\?\.update\(\)/);
  const viewportSection = main.slice(main.indexOf('const drawViewport'), main.indexOf('let _skipDraw'));
  assert.match(viewportSection, /for \(const owner of moved\)/);
  assert.match(viewportSection, /lastSemanticViewportZoom\.get\(layers\) !== zoom[\s\S]*updateSemanticBodiesForViewport\(sprites\?\.values\(\) \?\? \[\], zoom\)/);
  assert.match(viewportSection, /layers\.app\.render\(\)/);
  assert.doesNotMatch(viewportSection, /pane0Draw\(\)|drawExtraPanes\(\)|renderPixiFrames\(\)/);
});

test('zoom settles once and a camera animation redraws its final frame', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const listener = main.match(/^  function bindViewportDrawing[\s\S]*?^  }/m)?.[0];
  assert.ok(listener);
  const { outputText } = ts.transpileModule(listener + '\nreturn bindViewportDrawing;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const events = new Map();
  const timers = new Map();
  let timerId = 0;
  let redraws = 0;
  let lensUpdates = 0;
  let cameraDraws = 0;
  let viewpointSaves = 0;
  let reuseScene = false;
  const pane = { index: 0 };
  const layers = {
    viewport: { scale: { x: .4 }, on: (event, handler) => events.set(event, handler) },
    app: { canvas: { isConnected: true, clientWidth: 800 } },
  };
  const loadTokens = new WeakMap([[pane, Symbol()]]);
  const graph = {}, runtime = { graph };
  const { captureViewLease } = await importTypeScriptModule(path.join(root, 'src', 'pane-lease.ts'));
  const environment = {
    readyToDraw: true, PANE_LEFT: 0, extraPanes: [],
    adapter: {}, paneRuntime: () => runtime, paneRuntimeGraph: () => graph,
    scopedPaneGraph: () => graph, focusedPaneState: () => pane,
    captureViewLease, panePixi: () => layers, paneGraphLoads: loadTokens,
    scheduleSpaceViewportSave() { viewpointSaves++; },
    drawViewport: () => { cameraDraws++; },
    canReuseOverviewScene: () => reuseScene,
    setTimeout(handler) { timers.set(++timerId, handler); return timerId; },
    clearTimeout: id => timers.delete(id),
    draw: () => { redraws++; },
    refreshSemanticLensForPane: () => { lensUpdates++; },
  };
  const ast = ts.createSourceFile('main.ts', main, ts.ScriptTarget.ES2022, true);
  for (const name of ['readPaneGraphIdentity', 'readPaneViewIdentity']) {
    let initializer;
    const visit = node => {
      if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) initializer = node.initializer;
      if (!initializer) ts.forEachChild(node, visit);
    };
    visit(ast);
    assert.ok(initializer, name);
    const compiled = ts.transpileModule(`const reader = ${initializer.getText(ast)};`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    environment[name] = new Function('context', `with (context) { ${compiled} return reader; }`)(environment);
  }
  const bind = new Function(...Object.keys(environment), outputText)(...Object.values(environment));
  bind(pane, layers);
  events.get('zoomed-end')();
  assert.equal(timers.size, 1);
  layers.viewport.scale.x = .1;
  events.get('moved')();
  assert.equal(timers.size, 0);
  events.get('zoomed-end')();
  events.get('zoomed')?.();
  events.get('moved')(); // The attempted zoom was clamped back to .1.
  assert.equal(timers.size, 1);
  const finish = () => {
    const pending = [...timers.values()];
    timers.clear();
    pending.forEach(callback => callback());
  };
  finish();
  assert.equal(redraws, 1);
  assert.equal(lensUpdates, 1);
  events.get('zoomed-end')();
  loadTokens.set(pane, Symbol());
  finish();
  assert.equal(redraws, 1);

  reuseScene = true;
  events.get('zoomed-end')();
  const cameraDrawsBeforeSettle = cameraDraws;
  finish();
  assert.equal(redraws, 1);
  assert.equal(cameraDraws, cameraDrawsBeforeSettle + 1);

  const cameraDrawsBeforeAnimation = cameraDraws, savesBeforeAnimation = viewpointSaves;
  // A slow tick can finish an animation directly, without a moved event.
  events.get('animate-end')();
  assert.equal(cameraDraws, cameraDrawsBeforeAnimation + 1);
  assert.equal(viewpointSaves, savesBeforeAnimation + 1);
  assert.equal(redraws, 1);
});

test('overview geometry is reused only when the drawn and current zooms keep the same edge disclosure', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const predicate = main.match(/^  function canReuseOverviewScene[\s\S]*?^  }/m)?.[0];
  assert.ok(predicate);
  const { outputText } = ts.transpileModule(predicate + '\nreturn canReuseOverviewScene;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const { semanticZoomProfile } = await importTypeScriptModule(path.join(root, 'src', 'semantic-zoom.ts'));
  const graph = { settings: { semanticCardDensity: 'nodes' } };
  const layers = { viewport: { scale: { x: 0.31 } } };
  const pane = { activeMode: 'auto', structureBoundaryShapes: new Map(), selEdge: null };
  const nodes = [{ _semanticCard: { form: 'node' } }];
  const environment = {
    scopedPaneGraph: () => graph, scopedPaneSimulationManager: () => ({ getSim: () => ({ nodes: () => nodes }) }),
    DEFAULT_SEMANTIC_CARD_DENSITY: 'nodes', semanticZoomProfile, lastSceneZoom: new WeakMap([[layers, .1]]),
    hasMedia: () => false, sharedState: {}, minimapVisible: false, selectedFoldedRelation: null, manualNotePreview: null,
  };
  const canReuse = new Function(...Object.keys(environment), outputText)(...Object.values(environment));
  assert.equal(canReuse(pane, layers), true);
  layers.viewport.scale.x = .6;
  assert.equal(canReuse(pane, layers), false);
  layers.viewport.scale.x = .31;
  assert.equal(canReuse({ ...pane, selectedTooltip: true }, layers), false);
  assert.equal(canReuse({ ...pane, selEdge: 0 }, layers), false);
  assert.equal(canReuse({ ...pane, structureBoundaryShapes: new Map([['structure', {}]]) }, layers), false);
  graph.settings.semanticCardDensity = 'mixed';
  assert.equal(canReuse(pane, layers), false);
  graph.settings.semanticCardDensity = 'nodes';
  nodes.push({});
  assert.equal(canReuse(pane, layers), false);
});

test('external graph refresh rebuilds auto static nodes instead of appending duplicates', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const handlerStart = main.indexOf('async function handleExternalGraphChange');
  const guardStart = main.indexOf("if (activeMode === 'auto')", handlerStart);
  const incrementalStart = main.indexOf('prepareForceReloadEntrance(sim, addedNodes', guardStart);
  assert.ok(handlerStart > 0 && guardStart > handlerStart && incrementalStart > guardStart);
  const guard = main.slice(guardStart, incrementalStart);
  assert.match(guard, /simManager\.setStaticMode\(true\)/);
  assert.match(guard, /simManager\.initStatic\(\)/);
  assert.match(guard, /activateSemanticLayoutForPane/);
  assert.match(guard, /return;/);
  assert.doesNotMatch(main.slice(handlerStart, guardStart), /clearRuntimeLayouts\(targetRuntime\)/);
  assert.doesNotMatch(guard, /activeMode\s*=\s*'auto'/);
});

test('live layout choice survives graph and Vault refreshes and every mode switch is persisted', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const externalStart = main.indexOf('async function handleExternalGraphChange');
  const externalEnd = main.indexOf('function clearPaneLayout', externalStart);
  const externalSection = main.slice(externalStart, externalEnd);
  assert.match(externalSection, /primaryModeBeforeReload/);
  assert.match(externalSection, /activeMode = primaryModeBeforeReload/);
  assert.match(externalSection, /owner\.activeMode = retainedMode/);

  const vaultStart = main.indexOf('reloadVaultResourceViews = async');
  const vaultEnd = main.indexOf('const semanticLensTimers', vaultStart);
  const vaultSection = main.slice(vaultStart, vaultEnd);
  assert.match(vaultSection, /retainedPrimaryMode/);
  assert.match(vaultSection, /retainedPaneModes/);
  assert.doesNotMatch(vaultSection, /activeMode\s*=\s*'auto'/);
  assert.doesNotMatch(vaultSection, /owner\.activeMode\s*=\s*'auto'/);

  const applyStart = main.indexOf('const applyLayoutMode =');
  const applyEnd = main.indexOf('const renderModeBar =', applyStart);
  const applySection = main.slice(applyStart, applyEnd);
  const selectedAt = applySection.indexOf('activeMode = mode');
  const persistedAt = applySection.indexOf('scheduleSaveForRuntime(targetRuntime, settings)', selectedAt);
  const branchAt = applySection.indexOf("if (mode === 'auto')", selectedAt);
  assert.ok(selectedAt >= 0 && persistedAt > selectedAt && persistedAt < branchAt);
});
