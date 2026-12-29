import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/pane-lease.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { captureGraphLease, captureViewLease } = await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);

function identity() {
  return {
    pane: {},
    adapter: {},
    runtime: {},
    graph: { nodes: [{ id: 'same-node' }] },
    load: Symbol('file'),
    focused: true,
    layers: {},
    scopedGraph: {},
    mode: 'canvas',
  };
}

const graphChanges = [
  ['pane', () => ({})],
  ['adapter', () => ({})],
  ['runtime', () => ({})],
  ['graph', () => ({ nodes: [{ id: 'same-node' }] })],
  ['load', () => Symbol('file')],
];
const viewChanges = [
  ['layers', () => ({})],
  ['scopedGraph', () => ({})],
  ['mode', () => 'text'],
];

for (const [field, replace] of graphChanges) {
  test(`both leases reject a changed ${field} even when other identities match`, () => {
    const original = identity();
    const replaced = { ...original, [field]: replace() };
    assert.equal(captureGraphLease(original).isCurrent(replaced), false);
    assert.equal(captureViewLease(original).isCurrent(replaced), false);
  });
}

for (const [field, replace] of viewChanges) {
  test(`a changed ${field} invalidates the view, not a graph operation`, () => {
    const original = identity();
    const replaced = { ...original, [field]: replace() };
    assert.equal(captureGraphLease(original).isCurrent(replaced), true);
    assert.equal(captureViewLease(original).isCurrent(replaced), false);
  });
}

test('a graph lease permits ordinary in-place edits but a closed pane never passes', () => {
  const original = identity();
  const graphLease = captureGraphLease(original);
  const viewLease = captureViewLease(original);
  original.graph.nodes.push({ id: 'other' });
  assert.equal(graphLease.isCurrent({ ...original }), true);
  assert.equal(viewLease.isCurrent({ ...original }), true);
  for (const missing of [null, undefined]) {
    assert.equal(graphLease.isCurrent(missing), false);
    assert.equal(viewLease.isCurrent(missing), false);
  }
});

test('focus is an explicit current requirement, not a captured identity', () => {
  const original = identity();
  const unfocused = { ...original, focused: false };
  const unknown = { ...original, focused: undefined };
  for (const capture of [captureGraphLease, captureViewLease]) {
    assert.equal(capture(original).isCurrent(unfocused), true);
    assert.equal(capture(original, { requireFocus: true }).isCurrent(unfocused), false);
    assert.equal(capture(original, { requireFocus: true }).isCurrent(unknown), false);
    assert.equal(capture(unfocused, { requireFocus: true }).isCurrent(original), true);
  }
});

test('a reused caller identity object cannot mutate the captured tuple or options', () => {
  const original = identity();
  const prior = { ...original };
  const options = { requireFocus: false };
  const lease = captureViewLease(original, options);
  original.load = Symbol('replacement');
  options.requireFocus = true;
  assert.equal(lease.isCurrent(original), false);
  assert.equal(lease.isCurrent({ ...prior, focused: false }), true);
});

test('a delayed operation can finish in its unfocused original pane but never its replacement', async () => {
  const original = identity();
  let live = original;
  const commit = async (ready, lease) => {
    await ready;
    if (!lease.isCurrent(live)) return false;
    live.graph.nodes.push({ id: 'imported' });
    return true;
  };
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const pending = commit(ready, captureGraphLease(original));
  live = { ...original, focused: false };
  release();
  assert.equal(await pending, true);
  assert.equal(original.graph.nodes.length, 2);

  let resume;
  const next = new Promise(resolve => { resume = resolve; });
  const stale = commit(next, captureGraphLease(live));
  // Same pane, same graph object and file identity: a fresh load alone rejects.
  live = { ...live, load: Symbol('file') };
  resume();
  assert.equal(await stale, false);
  assert.equal(original.graph.nodes.length, 2);
});

test('production zoom settles only the captured live view after focus, load and context changes', async () => {
  const main = ts.createSourceFile('main.ts', await readFile(new URL('../src/main.ts', import.meta.url), 'utf8'), ts.ScriptTarget.ES2022, true);
  function find(predicate) {
    let found;
    const visit = node => {
      if (predicate(node)) found = node;
      if (!found) ts.forEachChild(node, visit);
    };
    visit(main);
    assert.ok(found, 'production closure not found');
    return found;
  }
  const compile = text => ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const declarations = name => find(node => ts.isVariableDeclaration(node) && node.name.getText(main) === name).initializer;
  const zoom = find(node => ts.isCallExpression(node) && node.arguments.length === 2
    && ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === 'zoomed-end'
    && node.expression.getText(main) === 'layers.viewport.on').arguments[1];

  const graph = {}, runtime = { graph }, pane = { index: 2, activeMode: 'auto' };
  const layers = { viewport: { scale: { x: 1 } }, app: { canvas: { isConnected: true, clientWidth: 200 } } };
  const calls = [];
  let callback;
  const context = {
    pane, layers, PANE_LEFT: 0, extraPanes: [pane], adapter: {}, paneGraphLoads: new WeakMap([[pane, Symbol('file')]]),
    paneRuntime: () => runtime, paneRuntimeGraph: () => graph, panePixi: () => layers,
    scopedGraph: graph, scopedPaneGraph: () => context.scopedGraph,
    focused: pane, focusedPaneState: () => context.focused,
    captureViewLease, readyToDraw: true, settleTimer: undefined, zoomToRefresh: 0,
    scheduleSpaceViewportSave() {},
    setTimeout(fn, delay) { assert.equal(delay, 80); callback = fn; return 1; },
    clearTimeout() {},
    canReuseOverviewScene: () => true,
    drawViewport: () => calls.push('viewport'), draw: () => calls.push('draw'),
    refreshSemanticLensForPane: () => calls.push('lens'),
  };
  const bind = initializer => new Function('context', `with (context) { ${compile(`const fn = ${initializer.getText(main)};`)} return fn; }`)(context);
  context.readPaneGraphIdentity = bind(declarations('readPaneGraphIdentity'));
  context.readPaneViewIdentity = bind(declarations('readPaneViewIdentity'));
  const settle = bind(zoom);
  const finish = () => { const current = callback; callback = undefined; assert.ok(current); current(); };

  settle();
  context.focused = {};
  finish();
  assert.deepEqual(calls.splice(0), ['viewport', 'lens']);

  settle();
  context.paneGraphLoads.set(pane, Symbol('file'));
  finish();
  assert.deepEqual(calls, []);

  settle();
  context.scopedGraph = {};
  finish();
  assert.deepEqual(calls, []);

  settle();
  layers.app.canvas.isConnected = false;
  finish();
  assert.deepEqual(calls, []);

  layers.app.canvas.isConnected = true;
  settle();
  context.extraPanes = [];
  // A closed pane must return before reading its potentially disposed layers.
  context.panePixi = () => { throw new Error('closed pane layers accessed'); };
  finish();
  assert.deepEqual(calls, []);
});
