import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync } = createRequire(import.meta.url)('esbuild');
function bundle(name) {
  const { outputFiles } = buildSync({
    entryPoints: [fileURLToPath(new URL(`../src/${name}.ts`, import.meta.url))],
    platform: 'node', bundle: true, format: 'esm', write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}
const { prepareGraphSubset } = await bundle('graph-subset');
const { GraphSubsetOriginMoves, locateGraphSubsetOrigin, readGraphSubsetOrigin } = await bundle('graph-subset-origin');
const { graphDestinationFolders, userFacingGraphPaths } = await bundle('file-tree-visibility');
const node = (id, x, y, extra = {}) => ({ id, label: id, x, y, tags: [], ...extra });

test('a new graph keeps live distances, cycles, parallel edges, evidence, and media without sharing source objects', () => {
  const evidence = [{ provider: 'vault', path: '资料/记录.md', excerpt: { text: '证据', from: 20, line: 4 } }];
  const source = {
    nodes: [node('a', 0, 0, { fixed: true, vx: 6, tags: ['实验'] }), node('b', 2, 2), node('c', 4, 4),
      node('isolated', 6, 6, { mediaType: 'image', mediaUrl: 'file:///notes/photo.png' }), node('outside', 8, 8, { tags: ['其他'] })],
    edges: [
      { source: { id: 'a' }, target: { id: 'b' }, label: '支持', arrow: true, evidence },
      { source: 'a', target: 'b', label: '另一个条件', lineStyle: 'dash-2' },
      { source: 'b', target: 'c' }, { source: 'c', target: 'a' }, { source: 'a', target: 'outside' },
      { source: 'c', target: 'b', _dyingAt: 3 }, { source: 'c', target: 'a', _structureMembership: true },
    ],
    groups: [{ id: 'experiment', label: '实验' }, { id: 'other', label: '其他' }],
    settings: { graphTheme: 'claude-dark', layoutMode: 'auto', semanticLayoutMemory: { nodes: {} }, overviewViewpoints: [{ id: 'outside' }],
      gridSnap: true, subsetOrigin: { version: 1, file: '先前的图.json', nodeIds: ['a'], createdAt: 1 } },
  };
  const positions = new Map([['a', { x: 100, y: 130 }], ['b', { x: 220, y: 150 }], ['c', { x: 140, y: 208 }], ['isolated', { x: 60, y: 90 }]]);
  const original = structuredClone(source);
  const subset = prepareGraphSubset(source, ['a', 'b', 'c', 'isolated'], positions, source.settings);
  assert.deepEqual(subset.nodes.map(node => node.id), ['a', 'b', 'c', 'isolated']);
  assert.deepEqual(subset.nodes.map(node => [node.x, node.y]), [[-40, -19], [80, 1], [0, 59], [-80, -59]]);
  assert.deepEqual([subset.nodes[0].fx, subset.nodes[0].fy], [-40, -19]);
  assert.equal(subset.nodes[0].vx, undefined);
  assert.equal(subset.nodes[3].mediaUrl, source.nodes[3].mediaUrl);
  assert.deepEqual(subset.edges.map(edge => [edge.source, edge.target]), [['a', 'b'], ['a', 'b'], ['b', 'c'], ['c', 'a']]);
  assert.deepEqual(subset.edges[0].evidence, evidence);
  assert.equal(subset.edges[0].arrow, true);
  assert.equal(subset.edges[1].lineStyle, 'dash-2');
  assert.deepEqual(subset.groups.map(group => group.id), ['experiment']);
  assert.equal(subset.settings.layoutMode, 'force');
  assert.equal(subset.settings.forceLayoutPaused, true);
  assert.equal(subset.settings.graphTheme, 'claude-dark');
  assert.equal(subset.settings.gridSnap, false);
  assert.equal(subset.settings.semanticLayoutMemory, undefined);
  assert.equal(subset.settings.overviewViewpoints, undefined);
  assert.equal(subset.settings.subsetOrigin, undefined);
  subset.edges[0].evidence[0].excerpt.text = 'edited';
  subset.nodes[0].tags.push('局部');
  assert.deepEqual(source, original);
});

test('structure selections carry real members and partial selections detach a member cleanly', () => {
  const source = {
    nodes: [node('region', 40, 50, { structure: { memberIds: ['a', 'b', 'gone'], collapsed: true } }),
      node('a', 15, 18, { structureParentId: 'region' }), node('b', 22, 31, { structureParentId: 'region' }),
      node('outside', 84, 81), node('proxy', 60, 70, { _structureInteriorProxy: true })],
    edges: [{ source: 'a', target: 'b', label: '内部' }, { source: 'region', target: 'outside', label: '出口' }], groups: [],
  };
  const fromShell = prepareGraphSubset(source, ['region'], new Map(), {});
  assert.deepEqual(fromShell.nodes.map(node => node.id), ['region', 'a', 'b']);
  assert.deepEqual(fromShell.nodes[0].structure, { memberIds: ['a', 'b'], collapsed: true });
  assert.deepEqual(fromShell.edges.map(edge => edge.label), ['内部']);
  assert.equal(fromShell.nodes[2].structureParentId, 'region');
  assert.equal(fromShell.groups[0].structureId, 'region');
  const fromMembers = prepareGraphSubset(source, ['a', 'b'], new Map(), {});
  assert.deepEqual(fromMembers.nodes[0].structure.memberIds, ['a', 'b']);
  const one = prepareGraphSubset(source, ['b', 'proxy'], new Map(), {});
  assert.deepEqual(one.nodes.map(node => node.id), ['b']);
  assert.equal(one.nodes[0].structureParentId, undefined);
  assert.deepEqual(one.edges, []);
  assert.equal(prepareGraphSubset(source, ['proxy', 'gone'], new Map(), {}), null);
});

test('save destinations include empty directories and portable flat paths without changing normal graph discovery', () => {
  const entry = (name, kind, children = []) => ({ name, kind, children });
  const inventory = [entry('棚/参考/原图.json', 'file'), entry('空', 'directory'),
    entry('资料', 'directory', [entry('资料/页', 'directory', [entry('草图.json', 'file')])]),
    entry('内部/__reference_preview.json', 'file')];
  const options = graphDestinationFolders(inventory);
  assert.equal(options[0], '');
  assert.deepEqual(new Set(options), new Set(['', '棚', '棚/参考', '空', '资料', '资料/页']));
  assert.deepEqual(userFacingGraphPaths(inventory), ['棚/参考/原图.json', '资料/页/草图.json']);
});

const origin = (file, nodeIds, createdAt = 10) => ({ version: 1, file, nodeIds, createdAt });

test('a saved origin accepts only a relative graph path and distinct stored node IDs', () => {
  const file = '笔记/原图.json';
  assert.deepEqual(readGraphSubsetOrigin(origin(file, ['a', 'b', 'a', '', 3])), origin(file, ['a', 'b']));
  for (const unsafe of ['../原图.json', 'D:/原图.json', '/原图.json', '笔记\\原图.json', '原图.md']) {
    assert.equal(readGraphSubsetOrigin(origin(unsafe, ['a'])), null);
  }
  assert.equal(readGraphSubsetOrigin(origin(file, ['', 0])), null);
  assert.equal(readGraphSubsetOrigin(origin(file, ['a'], NaN)), null);
  assert.equal(readGraphSubsetOrigin({ ...origin(file, ['a']), version: 2 }), null);
});

test('source framing follows original IDs through renames, deletion, hierarchy folds, and legacy structure folds', () => {
  const graph = {
    nodes: [node('a', 0, 0, { label: '改过的标题' }), node('another', 1, 2, { label: '旧标题' }),
      node('fold', 3, 2, { collapsed: true, headingLevel: 2 }), node('child', 3, 5, { headingLevel: 3 }),
      node('bundle', 7, 9, { structure: { memberIds: ['m1', 'm2'], collapsed: true } }),
      node('m1', 8, 9), node('m2', 11, 13), node('dying', 20, 20, { _dying: true }),
      node('proxy', 22, 25, { _structureInteriorProxy: true })],
    edges: [{ source: 'fold', target: 'child' }],
  };
  const before = structuredClone(graph);
  assert.deepEqual(locateGraphSubsetOrigin(graph, origin('图.json', ['a', 'm1', 'm2', 'child', 'gone', 'dying', 'proxy'])),
    { visible: ['a', 'bundle', 'fold'], missing: 3 });
  assert.deepEqual(locateGraphSubsetOrigin(graph, origin('图.json', ['gone'])), { visible: [], missing: 1 });
  assert.deepEqual(graph, before);
});

test('in-app file moves follow the saved origin in its own workspace since the subset was created', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  let scope = 'workspace-1';
  const moves = new GraphSubsetOriginMoves(storage, () => scope);
  moves.record('早期.json', '其他图.json', 5);
  moves.record('图.json', '实验/图.json', 21);
  moves.record('实验/图.json', '实验/改名.json', 27);
  moves.record('图.json', '新图.json', 35);
  assert.equal(moves.resolve(origin('图.json', ['a'])), '实验/改名.json');
  assert.equal(moves.resolve(origin('图.json', ['a'], 32)), '新图.json');
  assert.equal(moves.resolve(origin('早期.json', ['a'])), '早期.json');
  scope = 'workspace-2';
  assert.equal(moves.resolve(origin('图.json', ['a'])), '图.json');
});
