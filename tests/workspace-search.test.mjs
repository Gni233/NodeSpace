import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ts = createRequire(import.meta.url)('typescript');
async function moduleUrl(name, imports = {}) {
  let source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
  for (const [specifier, url] of Object.entries(imports)) source = source.replace(`'${specifier}'`, `'${url}'`);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
}
const { buildSync } = createRequire(import.meta.url)('esbuild');
function bundle(name) {
  const { outputFiles } = buildSync({
    entryPoints: [fileURLToPath(new URL(`../src/${name}.ts`, import.meta.url))],
    platform: 'node', bundle: true, format: 'esm', write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}
const { WorkspaceSearchIndex } = await bundle('workspace-search');
const { createEvidenceSelectionMatcher, indexEvidenceLines, resolveIndexedEvidenceLine } = await bundle('edge-evidence-search');
const { createMarkdownExcerpt, markdownExcerptVaultKey } = await bundle('markdown-excerpt');
const { buildWorkspaceRelationPreview } = await import(await moduleUrl('workspace-search-preview', {
  './local-context': await moduleUrl('local-context'),
  './utils/color': await moduleUrl('utils/color'),
}));

const ok = value => ({ ok: true, value });
const rawGraph = nodes => JSON.stringify({ nodes, edges: [], groups: [] });
const title = path => path.split('/').at(-1).replace(/\.json$/, '');

async function waitUntil(predicate) {
  for (let tries = 0; tries < 120; tries++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail('Search index did not reach the expected state');
}

test('workspace lookup groups actual lines by file and disambiguates identical text by its occurrence', async () => {
  const sentence = '结果在第二天得到验证。';
  const markdown = `# 记录\n\n## 冷光\n\n室内测试固定了入射角。\n${sentence}\n采样随时间变化。\n\n## 暖光\n\n第二组调高了温度。\n${sentence}\n复测保留了底片。`;
  const location = from => ({ from, to: from + sentence.length });
  const first = location(markdown.indexOf(sentence)), second = location(markdown.lastIndexOf(sentence));
  const note = { path: '材料/记录.md', name: '记录.md', kind: 'markdown', mtime: 7, size: 100 };
  const vault = { rootPath: 'D:/Work', isObsidianVault: true, notes: [note], attachments: [], graphs: [] };
  const reference = (range, path = note.path) => ({
    provider: 'vault', version: 1, kind: 'markdown', path, displayLabel: '记录',
    excerptVault: markdownExcerptVaultKey(vault.rootPath), excerpt: createMarkdownExcerpt(markdown, range),
  });
  const firstRef = reference(first);
  const ambiguous = { ...firstRef, excerpt: { ...firstRef.excerpt, before: 'stale', after: 'stale' } };
  const makeEdge = (label, ...evidence) => ({ source: 'lamp', target: 'reading', label, arrow: true, evidence });
  const graph = edges => JSON.stringify({ nodes: [{ id: 'lamp', label: ' 照明 ' }, { id: 'reading', label: '实验结果' }], edges });
  const files = new Map([
    ['分析/实验.json', graph([makeEdge('条件不同', firstRef, firstRef), makeEdge('另一次试验', reference(second)), makeEdge('重名笔记', reference(first, '备份/记录.md'))])],
    ['数据/实验.json', graph([makeEdge('复测支持', firstRef), makeEdge('待核对', ambiguous), makeEdge('未保存的草稿', { ...firstRef, excerptVault: 'another-vault' })])],
  ]);
  const search = new WorkspaceSearchIndex({ readFile: async file => ok(files.get(file)) }, title);
  search.setFiles([...files.keys()]);
  const stop = search.subscribe(() => {});
  await waitUntil(() => !search.indexing);
  const firstQuery = createEvidenceSelectionMatcher(note.path, markdown, first);
  const results = () => search.findEvidence(ref => firstQuery(vault, ref));
  assert.deepEqual(results().map(group => [group.title, group.file, group.lines.map(line => [line.label, line.match])]), [
    ['实验', '分析/实验.json', [['条件不同', 'confirmed']]],
    ['实验', '数据/实验.json', [['复测支持', 'confirmed'], ['待核对', 'ambiguous']]],
  ]);
  assert.equal(results()[0].lines[0].source, '照明');
  assert.equal(results()[0].lines[0].directed, true);
  const secondQuery = createEvidenceSelectionMatcher(note.path, markdown, { from: second.from + 1, to: second.to - 1 });
  assert.deepEqual(search.findEvidence(ref => secondQuery(vault, ref)).flatMap(group => group.lines.map(line => line.label)), ['另一次试验', '待核对']);

  let otherListener = 0;
  const stopOther = search.subscribe(() => { otherListener++; });
  stop();
  files.set('数据/实验.json', graph([makeEdge('新说明', firstRef)]));
  search.invalidate('数据/实验.json');
  await waitUntil(() => !search.indexing);
  assert.ok(otherListener > 1);
  assert.deepEqual(results().flatMap(group => group.lines.map(line => line.label)), ['条件不同', '新说明']);
  stopOther();
});

test('an excerpt follows a moved file only when its fingerprint resolves to that unique note', () => {
  const contents = '# 记录\n\n记录位置已经移动。';
  const range = { from: contents.indexOf('记录位置'), to: contents.length };
  const note = { path: '对象/记录.md', name: '记录.md', kind: 'markdown', size: 28, mtime: 821 };
  const vault = { rootPath: 'D:/Work', isObsidianVault: true, notes: [note], attachments: [], graphs: [] };
  const reference = { provider: 'vault', version: 1, kind: 'markdown', displayLabel: '记录', path: '旧处/记录.md',
    excerptVault: markdownExcerptVaultKey(vault.rootPath), excerpt: createMarkdownExcerpt(contents, range), fingerprint: { size: 28, mtime: 821 } };
  const match = createEvidenceSelectionMatcher(note.path, contents, range);
  assert.equal(match(vault, reference), 'confirmed');
  assert.equal(match({ ...vault, notes: [note, { ...note, path: '另一处/记录.md' }] }, reference), undefined);
  assert.equal(match({ ...vault, notes: [note, { ...note, path: reference.path, mtime: 999 }] }, reference), undefined);
  assert.equal(match(vault, { ...reference, sourceLocation: { path: note.path, excerpt: reference.excerpt } }), 'confirmed');
});

test('opening a saved reference resolves its relation after reordering and refuses duplicate or deleted lines', () => {
  const reference = { provider: 'vault', version: 1, kind: 'markdown', displayLabel: '记录', path: '记录.md',
    excerptVault: 'scope', excerpt: { text: '再次验证', from: 5, line: 2 } };
  const node = id => ({ id, label: id });
  const line = label => ({ source: '甲', target: '乙', label, arrow: true, evidence: [reference] });
  const graph = { nodes: [node('甲'), node('乙')], edges: [line('一'), line('二')] };
  const selected = { ...indexEvidenceLines(graph)[1], match: 'confirmed', matchingReference: reference };
  const reordered = { ...graph, edges: structuredClone(graph.edges).reverse() };
  assert.equal(resolveIndexedEvidenceLine(reordered, selected), reordered.edges[0]);
  assert.equal(resolveIndexedEvidenceLine({ ...graph, edges: [graph.edges[0]] }, selected), undefined);
  const duplicates = { ...graph, edges: [...graph.edges, line('二')] };
  assert.equal(resolveIndexedEvidenceLine(duplicates, selected), undefined);
  const formerlyDuplicated = { ...indexEvidenceLines(duplicates)[1], match: 'confirmed', matchingReference: reference };
  assert.equal(resolveIndexedEvidenceLine(graph, formerlyDuplicated), undefined);

  const durable = { ...graph.edges[1], id: 'line-two' };
  const withId = { ...graph, edges: [graph.edges[0], durable] };
  const saved = { ...indexEvidenceLines(withId)[1], match: 'confirmed', matchingReference: reference };
  const relabeled = { ...durable, label: '新说明' };
  assert.equal(resolveIndexedEvidenceLine({ ...withId, edges: [relabeled] }, saved), relabeled);
  assert.equal(resolveIndexedEvidenceLine({ ...withId, edges: [{ ...relabeled, evidence: [] }] }, saved), undefined);
});

test('workspace search ranks exact matches across files, preserves same-name paths, and searches only labels and tags', async () => {
  const first = '01 课程/光学.json';
  const second = '02 随记/光学.json';
  const files = new Map([
    [first, rawGraph([
      { id: 'start', label: '暗适应原理' },
      { id: 'tagged', label: '记录', tags: ['暗适应', 'ＳＰＥＣＴＲＵＭ'] },
      { id: 'other', label: '夜视', note: '不曾公开' },
    ])],
    [second, rawGraph([{ id: 'exact', label: '暗适应' }, { id: 'prefix', label: '暗适应之夜' }])],
  ]);
  const index = new WorkspaceSearchIndex({ readFile: async file => ok(files.get(file)) }, title);
  index.setFiles([second, first]);
  assert.deepEqual(index.search('光学').results.map(result => result.file), [first, second]);
  assert.equal(index.search('暗适应').total, 0);
  const close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  const matches = index.search('暗适应');
  assert.deepEqual(matches.results.map(result => result.nodeId), ['tagged', 'exact', 'start', 'prefix']);
  assert.equal(index.search('暗适应', 1).total, 4);
  assert.equal(index.search('sPeCtRuM').results[0].matchedTag, 'ＳＰＥＣＴＲＵＭ');
  assert.equal(index.search('不曾公开').total, 0);
  close();
});

test('incremental updates and version checks avoid opening unchanged graphs', async () => {
  const reads = [];
  const files = new Map([['a.json', ['叶片', 1]], ['b.json', ['花冠', 1]]]);
  const index = new WorkspaceSearchIndex({
    async statFile(path) {
      const file = files.get(path);
      return ok(file ? { size: 100, mtime: file[1] } : null);
    },
    async readFile(path) {
      reads.push(path);
      return ok(rawGraph([{ id: 'n', label: files.get(path)[0] }]));
    },
  }, title);
  index.setFiles([...files.keys()]);
  let close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  assert.deepEqual(reads, ['a.json', 'b.json']);
  files.set('a.json', ['嫩叶', 2]);
  index.invalidate('a.json');
  assert.equal(index.search('叶片').total, 0);
  await waitUntil(() => !index.indexing);
  assert.deepEqual(reads, ['a.json', 'b.json', 'a.json']);
  assert.equal(index.search('嫩叶').total, 1);
  close();
  files.set('b.json', ['萼片', 2]);
  close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  assert.equal(index.search('花冠').total, 0);
  assert.equal(index.search('萼片').total, 1);
  assert.deepEqual(reads, ['a.json', 'b.json', 'a.json', 'b.json']);
  files.set('新目录/新图.json', files.get('a.json'));
  files.delete('a.json');
  files.delete('b.json');
  index.setFiles([...files.keys()]);
  await waitUntil(() => !index.indexing);
  assert.deepEqual(index.search('嫩叶').results.map(row => row.file), ['新目录/新图.json']);
  assert.equal(index.search('萼片').total, 0);
  close();
});

test('a read from a removed or invalidated path cannot publish stale terms', async () => {
  let finishOld, reads = 0;
  const index = new WorkspaceSearchIndex({
    readFile: async () => {
      if (++reads === 1) return new Promise(resolve => { finishOld = resolve; });
      return ok(rawGraph([{ id: 'new', label: '新结论' }]));
    },
  }, title);
  index.setFiles(['same.json']);
  const close = index.subscribe(() => {});
  await waitUntil(() => finishOld);
  index.setFiles([]);
  index.setFiles(['same.json']);
  finishOld(ok(rawGraph([{ id: 'old', label: '旧结论' }])));
  await waitUntil(() => !index.indexing);
  assert.equal(index.search('旧结论').total, 0);
  assert.equal(index.search('新结论').results[0].nodeId, 'new');
  close();
});

test('a broken graph stays out of results and is checked again when the search reopens', async () => {
  let raw = '{';
  const index = new WorkspaceSearchIndex({ readFile: async () => ok(raw) }, title);
  index.setFiles(['记录.json']);
  let close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  assert.equal(index.unreadableCount, 1);
  assert.equal(index.search('记录').total, 0);
  close();
  raw = rawGraph([]);
  close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  assert.equal(index.search('记录').total, 1);
  close();
});

test('only the selected graph is fetched for preview and an in-flight read cannot outlive its index version', async () => {
  let reads = 0, finishPreview;
  const graph = rawGraph([{ id: 'n', label: '观测' }]);
  const index = new WorkspaceSearchIndex({ readFile: async () => {
    if (++reads === 3) return new Promise(resolve => { finishPreview = resolve; });
    return ok(graph);
  } }, title);
  index.setFiles(['a.json', 'b.json']);
  const close = index.subscribe(() => {});
  await waitUntil(() => !index.indexing);
  const version = index.versionForPreview('a.json');
  const stale = index.readPreviewGraph('a.json', version);
  index.invalidate('a.json');
  finishPreview(ok(graph));
  assert.equal(await stale, null);
  await waitUntil(() => !index.indexing);
  const updated = index.versionForPreview('a.json');
  assert.notEqual(updated, version);
  assert.equal((await index.readPreviewGraph('a.json', updated)).nodes[0].label, '观测');
  assert.equal((await index.readPreviewGraph('a.json', updated)).nodes[0].id, 'n');
  assert.equal(reads, 5);
  close();
});

test('relation preview keeps real saved neighbors with a bounded drawing and no inferred edges', () => {
  const node = (id, x, y) => ({ id, label: id, x, y });
  const positions = [[0, -260], [340, 0], [0, 125], [-260, 0], [70, -70], [0, 0], [-70, 70]];
  const neighbors = positions.map(([x, y], index) => node(`neighbor-${index}`, x, y));
  const graph = {
    nodes: [node('focus', 0, 0), ...neighbors, node('unrelated', 9, 8), { ...node('dying', 40, 0), _dying: true }],
    edges: [...neighbors.map(other => ({ source: { id: 'focus' }, target: other.id })),
      { source: 'focus', target: 'dying' }, { source: 'focus', target: 'missing' },
      { source: 'neighbor-1', target: 'neighbor-0', color: '#A05338' },
      { source: 'neighbor-0', target: 'neighbor-1' }, { source: 'neighbor-1', target: 'unrelated' }],
  };
  const palette = { background: '#f4eee4', ink: '#342722', edge: '#786956', accent: '#ac6244', levels: [] };
  const snapshot = structuredClone(graph);
  const preview = buildWorkspaceRelationPreview(graph, 'focus', palette, point => point.id === 'focus' ? '#A05338' : '#746A53');
  const [anchor, north, east, south, west] = preview.points;
  assert.equal(anchor.id, 'focus');
  assert.equal(anchor.color, '#A05338');
  assert.equal(north.x, anchor.x);
  assert.ok(north.y < anchor.y && east.x > anchor.x && south.y > anchor.y && west.x < anchor.x);
  assert.equal(preview.points.length, 7);
  assert.equal(preview.omitted, 1);
  assert.equal(preview.links.filter(link => link.primary).length, 6);
  assert.deepEqual(preview.links.filter(link => !link.primary).map(link => link.color), ['#A05338']);
  assert.equal(preview.points.some(point => point.id === 'unrelated'), false);
  assert.equal(buildWorkspaceRelationPreview(graph, 'unrelated', palette, () => '#888').links.length, 1);
  assert.equal(buildWorkspaceRelationPreview(graph, 'missing', palette, () => '#888'), null);
  assert.deepEqual(graph, snapshot);
});
