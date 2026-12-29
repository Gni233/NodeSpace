import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { nodeRadiusModuleUrl } from './helpers/node-radius-module.mjs';

const ts = createRequire(import.meta.url)('typescript');
const hitSource = await readFile(new URL('../src/geometry/hit.ts', import.meta.url), 'utf8');
const eventSource = await readFile(new URL('../src/ui-events.ts', import.meta.url), 'utf8');
function actual(source, name, context) {
  const file = ts.createSourceFile('source.ts', source, ts.ScriptTarget.ES2022, true);
  let found;
  const visit = node => {
    if ((ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name?.getText(file) === name) found = node;
    ts.forEachChild(node, visit);
  };
  visit(file);
  const declaration = ts.isFunctionDeclaration(found) ? found.getText(file).replace('export ', '') : `const ${found.getText(file)};`;
  const output = ts.transpileModule(declaration, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function('context', `with(context) { ${output}; return ${name}; }`)(context);
}
const nodeContainsPoint = actual(hitSource, 'nodeContainsPoint', { getNodeVisualRadius: node => node.radius || 7 });
const { NODE_TITLE_VISIBLE_ALPHA } = await import(nodeRadiusModuleUrl);
const hitTestNode = actual(hitSource, 'hitTestNode', { nodeContainsPoint, NODE_TITLE_VISIBLE_ALPHA });
const hitNearbyTouchNode = actual(hitSource, 'hitNearbyTouchNode', {
  getNodeVisualRadius: node => node.radius || 7, nodeContainsPoint,
});
const hitEdgeCaption = actual(hitSource, 'hitEdgeCaption', {});
const hitTestEdge = actual(hitSource, 'hitTestEdge', { hitEdgeCaption });
const { buildSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/geometry/box-edge-selection.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { findBoxEdges } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

test('crossing edges resolve to the closest painted route, including projected endpoints', () => {
  const nodes = [{ id: 'a', x: 0, y: 10 }, { id: 'b', x: 100, y: 10 },
    { id: 'c', x: 0, y: 0 }, { id: 'd', x: 100, y: 20 }];
  const edges = [{ source: 'a', target: 'b' }, { source: 'c', target: 'd' }];
  assert.equal(hitTestEdge(54, 10.8, edges, nodes, 5), 1);
  assert.equal(hitTestEdge(50, 10, edges, nodes, 5), 0);
  assert.equal(hitTestEdge(50, 10, edges, nodes, 5, { preferredEdge: edges[1] }), 1);
  assert.equal(hitTestEdge(54, 10.8, edges, nodes, 5, { preferredEdge: edges[0] }), 1);
  const projected = { source: 'folded', target: 'off-grid' };
  assert.equal(hitTestEdge(54, 11, [projected], nodes, 0, {
    renderedRoute: edge => edge === projected ? [{ x: 50, y: 11 }, { x: 70, y: 11 }] : undefined,
  }), 0);
});

test('a displaced caption selects its own edge over an unrelated stroke under the pointer', () => {
  const nodes = [{ id: 'a', x: -80, y: 0 }, { id: 'b', x: 80, y: 0 },
    { id: 'c', x: 32, y: -50 }, { id: 'd', x: 32, y: 70 }];
  const edges = [{ source: 'a', target: 'b' }, { source: 'c', target: 'd' }];
  const options = { captionPadding: 3, captionBounds: edge => edge === edges[0]
    ? { left: 22, top: 11, right: 55, bottom: 23 } : undefined };
  assert.equal(hitTestEdge(32, 18, edges, nodes), 1);
  assert.equal(hitTestEdge(32, 18, edges, nodes, 0, options), 0);
  assert.equal(hitTestEdge(32, 18, edges, nodes, 0, { ...options, hiddenEdges: new Set([edges[0]]) }), 1);
  assert.equal(hitTestEdge(32, 26.5, edges, nodes, 0, options), 1);
});
const node = { id: 'a', x: 0, y: 0, radius: 7, _semanticCard: { form: 'node', width: 120, height: 58 } };
const bounds = { left: -45, top: 10, right: 45, bottom: 39, visible: true, alpha: 1 };

test('visible multiline titles hit their actual rectangle without making the surrounding cell clickable', () => {
  const options = { titleBounds: () => bounds };
  assert.equal(hitTestNode(30, 30, [node], 0, options), node);
  assert.equal(hitTestNode(30, 30, [node]), null, 'Legacy callers keep the circle-only API');
  assert.equal(hitTestNode(50, 30, [node], 6, options), null, 'Title does not inherit generous circle padding');
  assert.equal(hitTestNode(30, 30, [node], 0, { titleBounds: () => ({ ...bounds, alpha: 0.078 }) }), node);
  for (const changes of [{ visible: false }, { alpha: NODE_TITLE_VISIBLE_ALPHA }, { alpha: NaN }, { right: NaN }, { bottom: 10 }]) {
    assert.equal(hitTestNode(30, 30, [node], 0, { titleBounds: () => ({ ...bounds, ...changes }) }), null);
  }
  assert.equal(hitTestNode(30, 30, [node], 0, { titleBounds: () => null }), null);
});

test('small touch targets use a bounded screen radius and choose a unique nearest painted point', () => {
  const small = { x: 0, y: 0, radius: 10 };
  const other = { x: 74, y: 0, radius: 10 };
  const distant = { x: 0, y: 100, radius: 10 };
  const card = { x: 30, y: 0, radius: 10, _semanticCard: { form: 'card', width: 20, height: 20 } };
  const dying = { x: 30, y: 0, radius: 10, _dying: true };
  const notPainted = { x: 30, y: 0, radius: 10 };
  const large = { x: 30, y: 0, radius: 42 };
  const scene = [distant, small, other, card, large, notPainted, dying];
  const hit = (x, y, scale = .1) => hitNearbyTouchNode(x, y, scene, scale, n => n !== notPainted);
  assert.equal(hit(30, 0), small);
  assert.equal(hit(40, 0), other);
  assert.equal(hit(37, 0), null);
  assert.equal(hit(-40, 0), small);
  assert.equal(hit(-41, 0), null);
  assert.equal(hit(0, 0, .9), null);
});

test('all node bodies beat overlapping titles, independent of array order', () => {
  const body = { id: 'b', x: 30, y: 30, radius: 8 };
  for (const nodes of [[body, node], [node, body]]) {
    assert.equal(hitTestNode(30, 30, nodes, 0, { titleBounds: candidate => candidate === node ? bounds : null }), body);
  }
  const card = { id: 'card', x: 30, y: 30, _semanticCard: { form: 'card', width: 20, height: 20 } };
  assert.equal(hitTestNode(30, 30, [card, node], 0, { titleBounds: () => bounds }), card);
});

test('title queries receive the world pointer and invalid pointers never query render geometry', () => {
  const calls = [], options = { titleBounds: (candidate, x, y) => { calls.push([candidate.id, x, y]); return bounds; } };
  assert.equal(hitTestNode(30, 30, [node], 0, options), node);
  assert.deepEqual(calls, [['a', 30, 30]]);
  for (const [x, y] of [[NaN, 30], [30, Infinity]]) assert.equal(hitTestNode(x, y, [node], 0, options), null);
  assert.equal(calls.length, 1);
});

test('actual tap handler selects visible title over a crossing edge, then edge when title disappears', () => {
  const endpoint = { id: 'b', x: 100, y: 100, radius: 7 };
  let visible = true, selectedNode = null, selectedEdge = null;
  const nodes = [node, endpoint];
  const context = {
    clearBoxSelection() {}, ctx: {}, visibleNodes: () => nodes, getNodeExpand: () => 0,
    nodeHitOptions: { titleBounds: candidate => visible && candidate === node ? bounds : null }, hitTestNode, hitTestEdge,
    graph: { edges: [{ source: 'a', target: 'b' }], groups: [] }, edgeNodes: () => nodes,
    getLineExpand: () => 0, edgeHitOptions: () => ({}), hitTestGroup: () => null,
    setSelNode: value => { selectedNode = value; }, setSelEdge: value => { selectedEdge = value; },
    setSelGroup() {}, draw() {},
  };
  const tap = actual(eventSource, 'handleTap', context);
  tap(30, 30);
  assert.equal(selectedNode, 'a'); assert.equal(selectedEdge, null);
  visible = false;
  tap(30, 30);
  assert.equal(selectedNode, null); assert.equal(selectedEdge, 0);
});

test('folded edges between visible nodes cannot intercept a click or enter a box selection', () => {
  const nodes = [
    { id: 'folded', x: 0, y: 0 },
    { id: 'shared', x: 100, y: 80 },
    { id: 'open', x: 0, y: 80 },
  ];
  const hidden = { source: 'folded', target: 'shared' };
  const visible = { source: 'open', target: 'shared' };
  const edges = [hidden, visible];
  const hiddenEdges = new Set([hidden]);
  assert.equal(hitTestEdge(50, 40, edges, nodes), 0, 'Both endpoints of the folded edge remain visible');
  assert.equal(hitTestEdge(50, 40, edges, nodes, 0, { hiddenEdges }), null);
  assert.equal(hitTestEdge(50, 80, edges, nodes, 0, { hiddenEdges }), 1, 'Keep the original edge index');

  const box = actual(eventSource, 'getSelectionInRect', {
    findBoxEdges, graph: { edges }, ctx: {},
    visibleNodes: () => nodes,
    edgeHitOptions: () => ({ hiddenEdges }),
  });
  assert.deepEqual(box(35, 20, 65, 90), { nodes: [], edges: [{ idx: 1, edge: visible }] });
  hiddenEdges.clear();
  assert.deepEqual(box(35, 20, 65, 90).edges, [{ idx: 0, edge: hidden }, { idx: 1, edge: visible }]);
});

test('each pane converts its own canvas offset and zoom before querying title world bounds', () => {
  for (const pane of [{ left: 0, top: 20, x: 10, y: 15, k: 0.5 }, { left: 800, top: 60, x: -25, y: 40, k: 2 }]) {
    const toWorld = actual(eventSource, 'toWorldPos', {
      ctx: {}, canvas: { getBoundingClientRect: () => pane }, getTransform: () => pane,
    });
    const [x, y] = toWorld({ clientX: pane.left + pane.x + 30 * pane.k, clientY: pane.top + pane.y + 30 * pane.k });
    assert.equal(hitTestNode(x, y, [node], 0, { titleBounds: () => bounds }), node);
    assert.deepEqual([x, y], [30, 30]);
  }
});
