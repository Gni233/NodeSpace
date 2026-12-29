import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
async function moduleUrl(name, imports = {}) {
  let source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
  for (const [specifier, url] of Object.entries(imports)) source = source.replace(`'${specifier}'`, `'${url}'`);
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}
const relationsUrl = await moduleUrl('node-relations', {
  './cross-space-context': await moduleUrl('cross-space-context'),
});
const { collectNodeRelations } = await import(relationsUrl);
const { collectSearchNeighborComparison, retainSearchNeighborRelations, selectSearchNeighborRelations } = await import(await moduleUrl('search-neighbor-comparison', {
  './node-relations': relationsUrl,
  './search': await moduleUrl('search', { './group-membership': await moduleUrl('group-membership') }),
}));

test('relation rows keep authored direction, captions, and distinct edge identities', () => {
  const graph = {
    nodes: [{ id: 'root', label: '环境光' }, { id: 'pupil1', label: '瞳孔大小' },
      { id: 'pupil2', label: '瞳孔大小' }, { id: 'walk', label: '夜间步行' }],
    edges: [
      { source: { id: 'root' }, target: 'pupil1', label: '影响', arrow: true },
      { source: 'walk', target: 'root', label: '提到\n从路灯观察', arrow: true },
      { source: 'root', target: 'pupil2', label: '影响', arrow: true },
      { source: 'root', target: 'pupil1', label: '记录', arrow: true },
      { source: 'root', target: 'walk', label: '', kind: 'directional' },
    ],
  };
  const copy = structuredClone(graph);
  const sheet = collectNodeRelations(graph, 'root');
  assert.equal(sheet.nodeLabel, '环境光');
  assert.deepEqual(sheet.rows.map(row => [row.sourceId, row.label, row.targetId, row.directed, row.duplicate]), [
    ['root', '影响', 'pupil1', true, 1],
    ['walk', '提到\n从路灯观察', 'root', true, undefined],
    ['root', '影响', 'pupil2', true, 2],
    ['root', '记录', 'pupil1', true, undefined],
    ['root', '', 'walk', false, undefined],
  ]);
  assert.ok(sheet.rows.every((row, index) => row.edge === graph.edges[index]));
  assert.deepEqual(graph, copy);
});

test('structural guides, temporary borrowed edges, deleted endpoints, and unrelated links stay out of the list', () => {
  const graph = {
    nodes: [{ id: 'root', label: '' }, { id: 'a', label: '甲' }, { id: 'b', label: '乙' }, { id: 'dying', _dying: true }],
    edges: [
      { source: 'root', target: 'a', _structureMembership: true },
      { source: 'root', target: 'a', _structureInteriorReadOnly: true },
      { source: 'root', target: 'b', _localContextProxyEdge: true },
      { source: 'root', target: 'b', _localContextCrossSpace: true },
      { source: 'root', target: 'b', _dyingAt: 10 },
      { source: 'root', target: 'dying' },
      { source: 'root', target: 'missing' },
      { source: 'a', target: 'b' },
    ],
  };
  assert.deepEqual(collectNodeRelations(graph, 'root'), { nodeId: 'root', nodeLabel: '未命名节点', rows: [] });
  assert.equal(collectNodeRelations(graph, 'missing'), null);
});

test('comparison groups exact normalized neighbor titles but keeps separate origins and parallel relationships', () => {
  const left = { file: '实验/观察.json', nodeId: 'start', graph: {
    nodes: [{ id: 'start', label: '回响' }, { id: 'box', label: '器材' },
      { id: 'a', label: ' Ａ  台 ', structureParentId: 'box' }, { id: 'b', label: 'A 台', resourceRef: { path: '野外/观察.md' } },
      { id: 'blank', label: ' ' }, { id: 'further', label: '水面' }],
    edges: [{ source: { id: 'start' }, target: 'a', label: '测于', arrow: true },
      { source: 'a', target: { id: 'start' }, label: '印证', arrow: true },
      { source: 'start', target: 'b', label: '沿用' }, { source: 'start', target: 'blank' }, { source: 'a', target: 'further' }],
  } };
  const right = { file: '资料/观察.json', nodeId: 'origin', graph: {
    nodes: [{ id: 'origin', label: '回响' }, { id: 'a', label: 'a 台' }, { id: 'another', label: 'a 台面' },
      { id: 'blank', label: '' }, { id: 'further', label: '水面' }],
    edges: [{ source: 'origin', target: 'a', label: '绕射' }, { source: 'origin', target: 'another' },
      { source: 'origin', target: 'further' }, { source: 'origin', target: 'blank' }],
  } };
  const graphs = structuredClone([left.graph, right.graph]);
  const comparison = collectSearchNeighborComparison(left, right);
  assert.deepEqual(comparison.sources.map(source => source.file), [left.file, right.file]);
  assert.deepEqual(comparison.matches.map(group => group.key), ['a 台']);
  const { sides } = comparison.matches[0];
  assert.deepEqual(sides[0].map(node => [node.id, node.context, node.relations.map(row => row.label)]), [
    ['a', '器材', ['测于', '印证']], ['b', '野外/观察.md', ['沿用']],
  ]);
  assert.equal(sides[0][0].relations[1].sourceId, 'a');
  assert.equal(sides[0][0].relations[1].edge, left.graph.edges[1]);
  assert.equal(sides[1][0].relations[0].edge, right.graph.edges[0]);
  assert.deepEqual([left.graph, right.graph], graphs);
});

test('comparison distinguishes same-title instances with matching metadata and ignores a self-loop', () => {
  const graph = { nodes: [{ id: 'left', label: '回响' }, { id: 'right', label: '回响' },
    { id: 'a', label: '表面', tags: ['纸'] }, { id: 'b', label: '表面', tags: ['纸'] }],
    edges: [{ source: 'left', target: 'a' }, { source: 'left', target: 'b' }, { source: 'right', target: 'b' },
      { source: 'left', target: 'left' }, { source: 'right', target: 'right' }],
  };
  const left = { graph, nodeId: 'left', file: '回响.json' }, right = { ...left, nodeId: 'right' };
  const comparison = collectSearchNeighborComparison(left, right);
  assert.deepEqual(comparison.matches[0].sides[0].map(node => [node.id, node.context, node.index]), [['a', '#纸', 1], ['b', '#纸', 2]]);
  assert.equal(comparison.matches[0].sides[1][0].index, undefined);
  assert.equal(comparison.matches.length, 1);
  assert.equal(collectSearchNeighborComparison(left, { ...right, nodeId: 'gone' }), null);
  assert.deepEqual(collectSearchNeighborComparison(left, { ...right, nodeId: 'b' }).matches, []);
});

test('a marked comparison keeps the exact parallel edge, and a reload does not switch to a different edge', () => {
  const left = { file: '左.json', nodeId: 'root', graph: {
    nodes: [{ id: 'root', label: '原图' }, { id: 'wood', label: '表面' }, { id: 'stone', label: '表面' }],
    edges: [{ source: 'root', target: 'wood', label: '甲' }, { source: 'wood', target: 'root', label: '乙' },
      { source: 'root', target: 'stone', label: '丙' }],
  } };
  const right = { file: '右.json', nodeId: 'root', graph: {
    nodes: [{ id: 'root', label: '原图' }, { id: 'water', label: '表面' }], edges: [{ source: 'root', target: 'water', label: '丁' }],
  } };
  const data = collectSearchNeighborComparison(left, right);
  const group = data.matches[0];
  const defaultRows = selectSearchNeighborRelations(data, { key: '表面' }, undefined, (_, row) => row.targetId !== 'wood');
  assert.deepEqual(defaultRows.rows.map(row => row.label), ['乙', '丁']);
  const leftPick = { key: '表面', side: 0, row: group.sides[0][0].relations[0] };
  const selected = selectSearchNeighborRelations(data, leftPick, defaultRows, () => true);
  assert.deepEqual(selected.rows.map(row => row.edge), [left.graph.edges[0], right.graph.edges[0]]);
  left.graph.edges[0].label = '改过的说明';
  const refreshed = collectSearchNeighborComparison(left, right);
  assert.deepEqual(retainSearchNeighborRelations(refreshed, selected).rows.map(row => row.label), ['改过的说明', '丁']);
  left.graph.edges[0].target = 'stone';
  const stillValid = retainSearchNeighborRelations(collectSearchNeighborComparison(left, right), selected);
  assert.equal(stillValid.rows[0], undefined);
  assert.equal(stillValid.rows[1].edge, right.graph.edges[0]);
  left.graph.edges.splice(0, 1);
  assert.equal(selectSearchNeighborRelations(collectSearchNeighborComparison(left, right), leftPick, selected, () => true), undefined);
});
