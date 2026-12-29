import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { buildSync } = require('esbuild');
const { outputFiles } = buildSync({
  stdin: {
    contents: "export { findBoxEdges } from './src/geometry/box-edge-selection';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { findBoxEdges } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const source = await readFile(new URL('../src/ui-events.ts', import.meta.url), 'utf8');
const ast = ts.createSourceFile('ui-events.ts', source, ts.ScriptTarget.ESNext, true);
let declaration;
const visit = node => {
  if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'getSelectionInRect') declaration = node;
  ts.forEachChild(node, visit);
};
visit(ast);
assert.ok(declaration);
const { outputText } = ts.transpileModule(`const ${declaration.getText(ast)}; return getSelectionInRect;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
});
const bindSelection = new Function('findBoxEdges', 'graph', 'ctx', 'visibleNodes', 'edgeHitOptions', outputText);

const a = { id: 'a', x: 0, y: 0 };
const b = { id: 'b', x: 100, y: 0 };
const middle = { id: 'mid', x: 50, y: 24 };
const above = { source: a, target: b, label: 'upper route' };
const below = { source: 'a', target: 'b', label: 'lower route' };
const upper = [a, { x: 25, y: 24 }, middle, { x: 75, y: 24 }, b];
const lower = [a, { x: 25, y: -24 }, { x: 50, y: -24 }, { x: 75, y: -24 }, b];

test('the canvas box hits the painted parallel relation and leaves the gap unselected', () => {
  const graph = { edges: [above, below] };
  const renderedRoute = edge => edge === above ? upper : lower;
  const select = bindSelection(findBoxEdges, graph, { getRenderedEdgeRoute: renderedRoute },
    () => [a, b, middle], () => ({ renderedRoute }));
  assert.deepEqual(select(57, 29, 43, 19), { nodes: [middle], edges: [{ edge: above, idx: 0 }] });
  assert.deepEqual(select(43, -29, 57, -19), { nodes: [], edges: [{ edge: below, idx: 1 }] });
  assert.deepEqual(select(43, -4, 57, 4), { nodes: [], edges: [] });
});

test('box picks use original indices and skip folded, dying, membership and undrawn relations', () => {
  const hidden = { source: a, target: b };
  const dying = { source: a, target: b, _dyingAt: 0 };
  const member = { source: a, target: b, _structureMembership: true };
  const routes = new Map([[hidden, upper], [dying, upper], [member, upper], [above, upper]]);
  const selected = findBoxEdges({ left: 42, top: 23, right: 58, bottom: 25 },
    [hidden, dying, member, below, above], [a, b], { hiddenEdges: new Set([hidden]), renderedRoute: edge => routes.get(edge) });
  assert.deepEqual(selected, [{ edge: above, idx: 4 }]);
  assert.equal(selected[0].edge, above);
});

test('a renderer-free box still selects straight links and uses semantic geometry when supplied', () => {
  const select = bindSelection(findBoxEdges, { edges: [above] }, { getStructureBoundaryEndpoints: () => [b] },
    () => [a], () => ({}));
  assert.deepEqual(select(40, -5, 60, 5).edges, [{ edge: above, idx: 0 }]);
  assert.deepEqual(select(40, 20, 60, 30).edges, []);

  const semantic = bindSelection(findBoxEdges, { edges: [above] }, { getStructureBoundaryEndpoints: () => [b] },
    () => [a], () => ({ routePoints: () => upper }));
  assert.deepEqual(semantic(40, 20, 60, 30).edges, [{ edge: above, idx: 0 }]);
});

test('a polyline crossing the whole box or touching the boundary counts once', () => {
  const routes = new Map([[above, upper], [below, [{ x: NaN, y: 0 }, { x: 100, y: 0 }]]]);
  assert.deepEqual(findBoxEdges({ left: 40, top: 24, right: 60, bottom: 25 }, [above, below], [], {
    renderedRoute: edge => routes.get(edge),
  }), [{ edge: above, idx: 0 }]);
  assert.deepEqual(findBoxEdges({ left: 40, top: -5, right: 60, bottom: 5 }, [below], [], {
    renderedRoute: edge => routes.get(edge),
  }), []);
});
