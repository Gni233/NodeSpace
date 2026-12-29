import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/graph-path.ts', import.meta.url))],
  platform: 'node', bundle: true, format: 'esm', write: false,
});
const { createGraphPathFinder, compareGraphPaths } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const graphNodes = (...ids) => ids.map(id => ({ id, label: id }));
const nodeIds = path => path?.nodes.map(node => node.id);

test('paths use explicit arrows, cross undirected edges both ways, and stop at a cycle or disconnected node', () => {
  const nodes = graphNodes('sample', 'record', 'decision', 'cycle', 'isolated');
  const edges = [
    { source: 'sample', target: 'record', arrow: true },
    { source: { id: 'decision' }, target: { id: 'record' }, label: '导致' },
    { source: 'record', target: 'cycle', arrow: true },
    { source: 'cycle', target: 'record', arrow: true },
  ];
  const { shortest: find } = createGraphPathFinder({ nodes, edges });
  const path = find('sample', 'decision');
  assert.deepEqual(nodeIds(path), ['sample', 'record', 'decision']);
  assert.equal(path.edges[0], edges[0]);
  assert.equal(path.edges[1], edges[1]);
  assert.deepEqual(nodeIds(find('decision', 'record')), ['decision', 'record']);
  assert.equal(find('decision', 'sample'), null);
  assert.equal(find('sample', 'isolated'), null);
  assert.equal(find('sample', 'sample'), null);
});

test('the shortest path keeps the original edge identity and respects the visible scene', () => {
  const nodes = graphNodes('a', 'b', 'c', 'd', 'e');
  const edges = [
    { source: 'a', target: 'b', label: 'same' },
    { source: 'a', target: 'b', label: 'same' },
    { source: 'b', target: 'c' },
    { source: 'a', target: 'd' },
    { source: 'd', target: 'e' },
    { source: 'e', target: 'c' },
  ];
  const graph = { nodes, edges };
  const { shortest: first } = createGraphPathFinder(graph);
  assert.deepEqual(nodeIds(first('a', 'c')), ['a', 'b', 'c']);
  assert.equal(first('a', 'c').edges[0], edges[0]);
  const { shortest: onlyVisible } = createGraphPathFinder(graph, { hiddenNodes: new Set(['b']), edges: new Map(edges.map(edge => [edge, {}])) });
  assert.deepEqual(nodeIds(onlyVisible('a', 'c')), ['a', 'd', 'e', 'c']);
  const { shortest: folded } = createGraphPathFinder(graph, { hiddenNodes: new Set(['b']), edges: new Map(edges.slice(0, -1).map(edge => [edge, {}])) });
  assert.equal(folded('a', 'c'), null);
});

test('synthetic memberships, projection nodes, and disappearing relations never become shortcuts', () => {
  const nodes = [...graphNodes('a', 'b'), { id: 'proxy', _structureInteriorProxy: true }, { id: 'lost', _dying: 1 }];
  const edges = [
    { source: 'a', target: 'b', _structureMembership: true },
    { source: 'a', target: 'b', _structureInteriorReadOnly: true },
    { source: 'a', target: 'b', _dyingAt: 1 },
    { source: 'a', target: 'proxy' }, { source: 'proxy', target: 'b' },
    { source: 'a', target: 'lost' }, { source: 'lost', target: 'b' },
    { source: 'ghost', target: 'b' },
  ];
  assert.equal(createGraphPathFinder({ nodes, edges }).shortest('a', 'b'), null);
});

test('the shortest distinct alternative can take more steps and shares the actual prefix and suffix edges', () => {
  const nodes = graphNodes('start', 'split', 'brief', 'records', 'reading', 'join', 'end', 'loop');
  const directed = (source, target) => ({ source, target, arrow: true });
  const edges = [
    directed('start', 'split'), directed('split', 'brief'), directed('brief', 'join'), directed('join', 'end'),
    directed('split', 'records'), directed('records', 'reading'), directed('reading', 'join'),
    directed('records', 'split'), directed('brief', 'loop'), directed('loop', 'start'),
    directed('split', 'brief'),
  ];
  const finder = createGraphPathFinder({ nodes, edges });
  const first = finder.shortest('start', 'end');
  const second = finder.alternative(first);
  assert.deepEqual(nodeIds(first), ['start', 'split', 'brief', 'join', 'end']);
  assert.deepEqual(nodeIds(second), ['start', 'split', 'records', 'reading', 'join', 'end']);
  const comparison = compareGraphPaths(first, second);
  assert.equal(comparison.split.id, 'split');
  assert.equal(comparison.join.id, 'join');
  assert.deepEqual([...comparison.bands.entries()], [
    [edges[0], 'shared'], [edges[1], 'first'], [edges[2], 'first'], [edges[3], 'shared'],
    [edges[4], 'second'], [edges[5], 'second'], [edges[6], 'second'],
  ]);
});

test('an alternative respects arrow direction and excludes invisible or parallel-only paths', () => {
  const nodes = graphNodes('a', 'b', 'c', 'd', 'e');
  const edges = [
    { source: 'a', target: 'b', arrow: true }, { source: 'a', target: 'b', arrow: true },
    { source: 'b', target: 'c' },
    { source: 'd', target: 'a', arrow: true }, { source: 'd', target: 'c', arrow: true },
    { source: 'a', target: 'e', arrow: true }, { source: 'e', target: 'c', arrow: true },
  ];
  const finder = createGraphPathFinder({ nodes, edges },
    { hiddenNodes: new Set(['e']), edges: new Map(edges.map(edge => [edge, {}])) });
  const first = finder.shortest('a', 'c');
  assert.deepEqual(nodeIds(first), ['a', 'b', 'c']);
  assert.equal(first.edges[0], edges[0]);
  assert.equal(finder.alternative(first), null);
});
