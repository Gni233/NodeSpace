import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/graph-drafts.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { captureDraftScene, compareDraftScenes, draftReviewEntries, draftReviewNeighborhood, draftReviewNodeIds } =
  await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

test('a draft copies live coordinates and persistent titles without retaining source notes', () => {
  const graph = {
    nodes: [
      { id: 1, label: '原始问题', x: 5, y: 5, note: '正文不进入底稿' },
      { id: 'two', label: '要移除的问题', x: 10, y: 20 },
    ],
    edges: [{ source: { id: 1 }, target: 'two' }, { source: 'missing', target: 'two' }],
  };
  const layout = [{ id: '1', label: '旧模拟字段', x: 42, y: -14 }];
  const draft = captureDraftScene(graph, layout);
  assert.deepEqual(draft.nodes[0], { id: '1', label: '原始问题', position: { x: 42, y: -14 }, radius: 10 });
  assert.equal(draft.edges.length, 1);
  graph.nodes[0].label = '新的问题';
  graph.nodes.splice(1, 1, { id: 'three', label: '新问题', x: 20, y: 10 });
  layout[0].x += 5;
  const changes = compareDraftScenes(draft, captureDraftScene(graph, layout));
  assert.deepEqual(changes.nodes.map(change => [change.before?.id, change.after?.id, change.renamed, change.moved]), [
    ['1', '1', true, true], [undefined, 'three', undefined, undefined], ['two', undefined, undefined, undefined],
  ]);
  assert.deepEqual(changes.edges, [{ before: draft.edges[0], after: undefined }]);
  assert.deepEqual(draft.nodes[0].position, { x: 42, y: -14 });
});

test('parallel connections match by appearance before a revision and keep the two directions distinct', () => {
  const nodes = [{ id: 'a', x: 2, y: 6 }, { id: 'b', x: 4, y: 7 }];
  const ab = (label, lineStyle = 'solid') => ({ source: 'a', target: 'b', label, lineStyle });
  const ba = { source: 'b', target: 'a', label: '返回' };
  const before = captureDraftScene({ nodes, edges: [ab('依据'), ab('临时关系'), ba] });
  const after = captureDraftScene({ nodes, edges: [ab('初步结论', 'dashed'), ab('依据')] }, [
    { id: 'a', x: 2.5, y: 6 }, { id: 'b', x: 4, y: 7 },
  ]);
  assert.deepEqual(compareDraftScenes(before, after), {
    nodes: [], edges: [{ before: before.edges[1], after: after.edges[0] }, { before: before.edges[2], after: undefined }],
  });
  assert.deepEqual(compareDraftScenes(before, before), { nodes: [], edges: [] });
});

test('a removed relationship keeps its historical endpoint and direct neighbors in the two local views', () => {
  const nodes = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, label: id, x: index * 16, y: 0 }));
  const edges = [{ source: 'a', target: 'b' }, { source: 'a', target: 'c' }, { source: 'c', target: 'd' }];
  const before = captureDraftScene({ nodes, edges });
  const after = captureDraftScene({ nodes: nodes.filter(node => node.id !== 'b'), edges: edges.slice(1) });
  const entry = draftReviewEntries(before, after, compareDraftScenes(before, after)).find(change => change.edge);
  assert.equal(entry.before, 'a → b');
  assert.equal(entry.after, '当前图中已移除');
  const ids = new Set(draftReviewNodeIds(entry));
  assert.deepEqual(draftReviewNeighborhood(before, ids).nodes.map(node => node.id), ['a', 'b', 'c']);
  assert.deepEqual(draftReviewNeighborhood(after, ids).nodes.map(node => node.id), ['a', 'c']);
  assert.deepEqual(draftReviewNeighborhood(after, ids).edges, [after.edges[0]]);

  const moved = captureDraftScene({ nodes: nodes.filter(node => node.id !== 'b'), edges: edges.slice(1) }, [{ id: 'a', x: 23, y: -17 }]);
  const rows = draftReviewEntries(before, moved, compareDraftScenes(before, moved));
  assert.equal(rows.find(row => row.edge).key, entry.key);
});
