import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { mediaAssetsModuleUrl } from './helpers/media-import-module.mjs';

const ts = createRequire(import.meta.url)('typescript');
const source = name => readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64');
const snapshotModule = moduleUrl(await source('graph-snapshot'));
const evidenceModule = moduleUrl(await source('edge-evidence'));
const { createSpaceBackup, inspectSpaceBackup, readArchivedVaultExcerpt, restoreSpaceBackup } = await import(moduleUrl((await source('space-backup'))
  .replace("'./edge-evidence'", JSON.stringify(evidenceModule))
  .replace("'./media-assets'", JSON.stringify(mediaAssetsModuleUrl))
  .replace("'./reading-routes'", JSON.stringify(moduleUrl(await source('reading-routes'))))
  .replace("'./graph-snapshot'", JSON.stringify(snapshotModule))));
const { MissingBrowserAttachmentError } = await import(mediaAssetsModuleUrl);

const attachment = key => `nodespace-attachment:${key}`;
const photo = (id, key) => ({ id, label: id, mediaType: 'image', mediaUrl: attachment(key) });
const graphWith = nodes => ({ nodes, edges: [], groups: [] });
const spaceRef = (graph, nodeId) => ({ provider: 'nodespace', version: 1, kind: 'node', graph, nodeId });

test('edge evidence stays with its own parallel edge through a named backup and restore', async () => {
  const { nextEdgeEvidence } = await import(evidenceModule);
  const graph = graphWith([{ id: 'a' }, { id: 'b' }]);
  const support = { source: graph.nodes[0], target: 'b', label: '支持' };
  const condition = { ...support, label: '条件不同' };
  const quote = {
    provider: 'vault', version: 1, kind: 'markdown', path: '课程/记录.md', displayLabel: '记录', excerptVault: 'vault-a',
    excerpt: { from: 13, line: 3, heading: '实验', text: '室内测量' },
  };
  assert.deepEqual(nextEdgeEvidence(support, quote), [quote]);
  assert.equal(support.evidence, undefined);
  support.evidence = nextEdgeEvidence(support, quote);
  assert.equal(nextEdgeEvidence(support, { ...quote }), null);
  const repeated = { ...quote, excerpt: { ...quote.excerpt, from: 76, line: 9 } };
  support.evidence = nextEdgeEvidence(support, repeated);
  const otherSource = { ...quote, path: '随记/记录.md' };
  condition.evidence = nextEdgeEvidence(condition, otherSource);
  support.evidence[0] = { ...quote, sourceLocation: { path: '归档/实验.md', excerpt: { ...quote.excerpt, from: 18, line: 4, text: '室内重新测量' } } };
  graph.edges.push(support, condition);
  support.label = '复测支持';
  const backup = await createSpaceBackup({ name: '依据', graph });
  assert.equal(backup.summary.vaultReferences, 3);
  assert.equal(inspectSpaceBackup(backup.text).summary.vaultReferences, 3);
  await restoreSpaceBackup(backup.text, { saveGraph: async restored => {
    assert.deepEqual(restored.edges, [{ ...support, source: 'a', evidence: [support.evidence[0], repeated] },
      { ...condition, source: 'a', evidence: [otherSource] }]);
    assert.equal(restored.edges[0].evidence[0].excerpt.text, '室内测量');
    assert.equal(restored.edges[0].evidence[0].sourceLocation.excerpt.text, '室内重新测量');
  } });
});

test('archived Vault excerpts offer the full saved text without changing local notes or reviving the source', async () => {
  const text = '原文第一段\r\n\r\n' + '保存的原文。'.repeat(150) + '\r\n结束段';
  const reference = {
    provider: 'vault', version: 1, kind: 'markdown', path: '资料/同名笔记.md',
    displayLabel: '同名笔记', excerptVault: 'source-library',
    excerpt: { text, from: 23, line: 5, heading: '实验', before: 'context-before', after: 'context-after' },
  };
  const graph = graphWith([
    { id: 'valid', note: '我自己的批注', resourceRef: reference },
    { id: 'invalid', note: '保留普通正文', resourceRef: { ...reference, excerpt: { ...reference.excerpt, line: 0 } } },
    { id: 'graph', resourceRef: { ...reference, kind: 'graph' } },
    { id: 'wrong-path', resourceRef: { ...reference, path: '../另一个库/同名笔记.md' } },
  ]);
  assert.equal(readArchivedVaultExcerpt(graph.nodes[0]), null);
  const backup = await createSpaceBackup({ name: '摘录', graph });
  let restored;
  await restoreSpaceBackup(backup.text, { saveGraph: async value => { restored = value; } });
  const originalNode = restored.nodes[0];
  assert.equal(readArchivedVaultExcerpt(originalNode), text);
  assert.equal(originalNode.note, '我自己的批注');
  assert.equal(originalNode.resourceRef, undefined);
  assert.deepEqual(originalNode.backupReferences.vault.resourceRef, reference);
  assert.equal(restored.nodes[1].note, '保留普通正文');
  assert.ok(restored.nodes.slice(1).every(node => readArchivedVaultExcerpt(node) === null));

  const reexport = await createSpaceBackup({ name: '摘录副本', graph: restored });
  await restoreSpaceBackup(reexport.text, { saveGraph: async reopened => {
    assert.deepEqual(reopened, JSON.parse(JSON.stringify(restored)));
    assert.equal(readArchivedVaultExcerpt(reopened.nodes[0]), text);
  } });
});

test('optional routes are carried separately and restored with their relative views and missing stops', async () => {
  const graph = graphWith([{ id: 'a', label: '问题' }]);
  const route = {
    id: 'review', title: '重读问题',
    stops: [
      { nodeId: 'a', label: '问题', view: { offsetX: 12, offsetY: -22, scale: 1.08 } },
      { nodeId: 'gone', label: '之前的结论' },
    ],
  };
  const ordinary = await createSpaceBackup({ name: '实验', graph });
  assert.equal(JSON.parse(ordinary.text).readingRoutes, undefined);
  const withRoutes = await createSpaceBackup({ name: '实验', graph, readingRoutes: [route] });
  const bundle = JSON.parse(withRoutes.text);
  assert.deepEqual(bundle.graph, graph);
  assert.deepEqual(bundle.readingRoutes, [route]);
  assert.equal(inspectSpaceBackup(withRoutes.text).summary.readingRoutes, 1);
  const restored = await restoreSpaceBackup(withRoutes.text, { saveGraph: async restoredGraph => assert.deepEqual(restoredGraph, graph) });
  assert.deepEqual(restored.readingRoutes, [route]);
  assert.equal(restored.summary.readingRoutes, 1);
  for (const bad of [[route, route], [{ ...route, stops: [{ ...route.stops[0], view: { offsetX: 0, offsetY: 0, scale: -2 } }] }]]) {
    let wrote = false;
    await assert.rejects(restoreSpaceBackup(JSON.stringify({ ...bundle, readingRoutes: bad }),
      { saveGraph: async () => { wrote = true; } }), /阅读路线无效/);
    assert.equal(wrote, false);
  }
});

test('captures a graph snapshot, preserves settings and restores one fresh ID for shared bytes', async () => {
  const bytes = Uint8Array.from({ length: 30000 }, (_, i) => i % 256);
  const graph = graphWith([photo('one', 'old'), photo('two', 'old'), { id: 'doc', mediaType: 'md', mediaUrl: '# 手记' }]);
  graph.edges.push({ source: graph.nodes[0], target: 'two', label: '相连' });
  graph.groups.push({ id: 'group', label: '集' });
  graph.nodes[0]._runtime = 7;
  graph.settings = { graphTheme: 'paper-light', gridVis: true, expandedMedia: ['one'] };
  const reads = [];
  const pending = createSpaceBackup({ name: '日记✨', graph }, {
    readAttachment: async reference => { reads.push(reference); return new Blob([bytes], { type: 'image/png' }); },
  });
  graph.nodes[0].label = 'edited during export';
  const { text, summary } = await pending;
  assert.deepEqual(reads, [attachment('old')]);
  assert.equal(summary.bundledAttachments, 1);
  assert.deepEqual(inspectSpaceBackup(text), { name: '日记✨', summary });
  let saved;
  const result = await restoreSpaceBackup(text, {
    async saveAttachment(blob) {
      assert.equal(blob.type, 'image/png');
      assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
      return { value: attachment('new'), release: () => assert.fail('attachment belongs to committed graph') };
    },
    async saveGraph(restored) { saved = restored; },
  });
  assert.deepEqual(result, { name: '日记✨', summary });
  assert.deepEqual(saved.edges, [{ source: 'one', target: 'two', label: '相连' }]);
  assert.deepEqual(saved.settings, { graphTheme: 'paper-light', gridVis: true });
  assert.deepEqual(saved.groups, graph.groups);
  assert.equal(saved.nodes[0].label, 'one');
  assert.equal(saved.nodes[0]._runtime, undefined);
  assert.equal(graph.nodes[0]._runtime, 7);
  assert.equal(graph.nodes[0].mediaUrl, attachment('old'));
  assert.equal(saved.nodes[0].mediaUrl, attachment('new'));
  assert.equal(saved.nodes[1].mediaUrl, attachment('new'));
  assert.equal(saved.nodes[2].mediaUrl, '# 手记');
});

test('keeps unavailable content inert while retaining its original references and local portal targets', async () => {
  const graph = graphWith([
    photo('lost', 'missing'), photo('same', 'missing'),
    { id: 'external', mediaType: 'pdf', mediaUrl: 'https://example.test/file.pdf', hyperlink: 'https://example.test/page' },
    { id: 'vault', resourceRef: { provider: 'vault', path: '../secret.md' } },
    { id: 'self', spaceRef: spaceRef('source.json', 'external') },
    { id: 'cross', spaceRef: spaceRef('../private.json', 'private'), hyperlink: 'javascript:alert(1)' },
  ]);
  const { text, summary } = await createSpaceBackup({ name: 'Source', graphId: 'source.json', graph }, {
    async readAttachment(reference) {
      assert.equal(reference, attachment('missing'));
      throw new MissingBrowserAttachmentError();
    },
  });
  assert.deepEqual(summary, { bundledAttachments: 0, missingAttachments: 1, externalMedia: 1, vaultReferences: 1, spaceReferences: 1 });
  let restored;
  await restoreSpaceBackup(text, {
    restoredGraphId: 'copies/restored.json',
    saveAttachment: () => assert.fail('missing references are never loaded or created'),
    async saveGraph(value) { restored = value; },
  });
  const [missing, same, external, vault, self, cross] = restored.nodes;
  assert.equal(missing.mediaUrl, undefined);
  assert.deepEqual(missing.backupReferences, same.backupReferences);
  assert.equal(missing.backupReferences.missingAttachment.reference, attachment('missing'));
  assert.equal(external.mediaType, undefined);
  assert.equal(external.backupReferences.media.reference, 'https://example.test/file.pdf');
  assert.equal(external.hyperlink, 'https://example.test/page');
  assert.equal(vault.resourceRef, undefined);
  assert.equal(vault.backupReferences.vault.resourceRef.path, '../secret.md');
  assert.equal(self.spaceRef.graph, 'copies/restored.json');
  assert.equal(cross.spaceRef, undefined);
  assert.equal(cross.backupReferences.space.graph, '../private.json');
  assert.equal(cross.hyperlink, undefined);
  const reExport = await createSpaceBackup({ name: 'Copy', graphId: 'copies/restored.json', graph: restored });
  assert.deepEqual(reExport.summary, summary);
});

test('keeps verified embedded raster bytes when restoring a graph into another workspace', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2X8AAAAASUVORK5CYII=';
  const embedded = 'data:image/png;base64,' + png;
  const badlyEncoded = 'data:image/png;base64,' + png.replace(/I=$/, 'J=');
  assert.notEqual(badlyEncoded, embedded);
  const invalid = [
    badlyEncoded,
    'data:image/jpeg;base64,' + png,
    'data:image/png;base64,' + Buffer.from('\x89PNG\r\n\x1a\n', 'latin1').toString('base64'),
    'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64'),
    'https://example.test/figure.png',
  ];
  const graph = graphWith([
    { id: 'embedded', mediaType: 'image', mediaUrl: embedded },
    { id: 'same-image', mediaType: 'image', mediaUrl: embedded },
    photo('stored', 'original-photo'),
    ...invalid.map((mediaUrl, index) => ({ id: 'external-' + index, mediaType: 'image', mediaUrl })),
  ]);
  const { text, summary } = await createSpaceBackup({ name: '便携图', graphId: '手记.json', graph }, {
    async readAttachment(reference) {
      assert.equal(reference, attachment('original-photo'));
      return new Blob([Buffer.from(png, 'base64')], { type: 'image/png' });
    },
  });
  assert.equal(summary.bundledAttachments, 2);
  assert.equal(summary.externalMedia, invalid.length);
  assert.deepEqual(inspectSpaceBackup(text).summary, summary);

  let restored;
  const result = await restoreSpaceBackup(text, {
    restoredGraphId: '另一资料库/手记（恢复）.json',
    async saveAttachment(blob) {
      assert.equal(blob.type, 'image/png');
      assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(png, 'base64'));
      return { value: attachment('restored-photo'), release: () => assert.fail('Saved attachment is in use') };
    },
    async saveGraph(value) { restored = value; },
  });
  assert.deepEqual(result.summary, summary);
  assert.deepEqual(restored.nodes.slice(0, 2).map(node => node.mediaUrl), [embedded, embedded]);
  assert.equal(restored.nodes[2].mediaUrl, attachment('restored-photo'));
  for (const [index, node] of restored.nodes.slice(3).entries()) {
    assert.equal(node.mediaUrl, undefined);
    assert.deepEqual(node.backupReferences.media, { type: 'image', reference: invalid[index] });
  }
});

test('re-export reconnects nodes whose old attachment is already bundled by an active reference', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-backup-relink-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith('nodespace-backup-relink-'));
    await rm(directory, { recursive: true, force: true });
  });
  const sourceFile = path.join(directory, 'origin.json');
  const oldAsset = path.join(directory, 'legacy-image.png');
  const stagedGraph = path.join(directory, 'without-image.json');
  const backupFile = path.join(directory, 're-export.nodespace-backup.json');
  const outputDirectory = path.join(directory, 'restored');
  await mkdir(outputDirectory);

  const existingGraph = graphWith([photo('one', 'legacy-image'), photo('two', 'legacy-image')]);
  const original = JSON.stringify(existingGraph);
  await writeFile(sourceFile, original, 'utf8');
  const first = await createSpaceBackup({ name: '迁移中的图', graph: existingGraph }, { readAttachment: async () => null });
  await restoreSpaceBackup(first.text, {
    async saveGraph(graph) { await writeFile(stagedGraph, JSON.stringify(graph), 'utf8'); },
    saveAttachment: () => assert.fail('unavailable bytes should not be staged'),
  });
  const inactiveGraph = await readFile(stagedGraph, 'utf8');
  assert.deepEqual(JSON.parse(inactiveGraph).nodes.map(node => node.backupReferences.missingAttachment.reference),
    [attachment('legacy-image'), attachment('legacy-image')]);
  const sourceBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2X8AAAAASUVORK5CYII=', 'base64');
  await writeFile(oldAsset, sourceBytes);

  const reattached = JSON.parse(inactiveGraph);
  Object.assign(reattached.nodes[0], { mediaType: 'image', mediaUrl: attachment('legacy-image') });
  const untouched = JSON.stringify(reattached);

  const reads = [];
  const repacked = await createSpaceBackup({ name: '迁移副本', graph: reattached }, {
    async readAttachment(reference) {
      reads.push(reference);
      assert.equal(reference, attachment('legacy-image'));
      return new Blob([await readFile(oldAsset)], { type: 'image/png' });
    },
  });
  assert.equal(repacked.summary.bundledAttachments, 1);
  assert.equal(repacked.summary.missingAttachments, 0);
  assert.deepEqual(reads, [attachment('legacy-image')]);
  assert.equal(JSON.stringify(reattached), untouched);
  await writeFile(backupFile, repacked.text, 'utf8');

  const restoredAsset = path.join(outputDirectory, 'fresh-image.png');
  const restoredGraph = path.join(outputDirectory, 'copy.json');
  await restoreSpaceBackup(await readFile(backupFile, 'utf8'), {
    async saveAttachment(blob) {
      await writeFile(restoredAsset, Buffer.from(await blob.arrayBuffer()), { flag: 'wx' });
      return { value: attachment('fresh-image'), release: () => rm(restoredAsset, { force: true }) };
    },
    async saveGraph(graph) { await writeFile(restoredGraph, JSON.stringify(graph), { flag: 'wx' }); },
  });
  assert.deepEqual((await readdir(outputDirectory)).sort(), ['copy.json', 'fresh-image.png']);
  const restoredNodes = JSON.parse(await readFile(restoredGraph, 'utf8')).nodes;
  assert.deepEqual(restoredNodes.map(node => node.mediaUrl), [attachment('fresh-image'), attachment('fresh-image')]);
  assert.deepEqual(await readFile(restoredAsset), sourceBytes);
  assert.deepEqual(await readFile(oldAsset), sourceBytes);
  assert.equal(await readFile(sourceFile, 'utf8'), original);
  assert.equal(await readFile(stagedGraph, 'utf8'), inactiveGraph);
});

test('re-export leaves unrelated or mismatched historical attachments inert and keeps replacement media', async () => {
  const missing = (key, type) => ({ missingAttachment: { reference: attachment(key), type } });
  const graph = graphWith([
    photo('active', 'shared'),
    photo('unavailable', 'no-bytes'),
    { id: 'inactive', backupReferences: missing('only-in-history', 'image') },
    { id: 'unreadable', backupReferences: missing('no-bytes', 'image') },
    { id: 'different-type', backupReferences: missing('shared', 'audio') },
    { ...photo('replaced', 'new-image'), backupReferences: missing('shared', 'image') },
  ]);
  const reads = [];
  const result = await createSpaceBackup({ name: '迁移中的图', graph }, {
    async readAttachment(reference) {
      reads.push(reference);
      if (reference === attachment('no-bytes')) return null;
      return new Blob(['still available'], { type: 'image/png' });
    },
  });
  assert.deepEqual(reads, [attachment('shared'), attachment('no-bytes'), attachment('new-image')]);
  assert.equal(result.summary.bundledAttachments, 2);
  assert.equal(result.summary.missingAttachments, 3);
  const saved = JSON.parse(result.text);
  assert.deepEqual(saved.graph.nodes, graph.nodes);
  assert.deepEqual(inspectSpaceBackup(result.text).summary, result.summary);
});

test('rejects invalid manifests, graphs and active documents before either storage operation', async () => {
  const { text } = await createSpaceBackup({ name: 'Example', graph: graphWith([photo('one', 'old')]) }, {
    readAttachment: async () => new Blob(['image'], { type: 'image/png' }),
  });
  const cases = [
    file => { file.version++; },
    file => { file.graph.nodes.push({ id: 'one' }); },
    file => { file.graph.edges.push({ source: 'one', target: 'absent' }); },
    file => { file.graph.nodes[0].note = []; },
    file => { file.graph.nodes[0].tags = [7]; },
    file => { file.graph.settings = { graphTheme: 'constructor' }; },
    file => { file.graph.settings = { sourceMode: 'vault-readonly' }; },
    file => { file.graph.settings = JSON.parse('{"__proto__":{"polluted":true}}'); },
    file => { file.attachments[0].data = 'AAAA===A'; },
    file => { file.attachments[0].reference = attachment('unused'); },
    file => { file.attachments = []; },
    file => { file.graph.nodes[0].mediaType = 'pdf'; file.attachments[0].mime = 'text/html'; },
    file => { file.graph.nodes[0].mediaType = 'pdf'; file.attachments[0].mime = 'application/pdf'; },
  ];
  for (const mutate of cases) {
    const file = JSON.parse(text);
    mutate(file);
    const invalid = JSON.stringify(file);
    assert.throws(() => inspectSpaceBackup(invalid));
    let writes = 0;
    await assert.rejects(restoreSpaceBackup(invalid, { saveGraph: async () => { writes++; }, saveAttachment: async () => { writes++; } }));
    assert.equal(writes, 0);
  }
  assert.equal(Object.prototype.polluted, undefined);
});

test('rolls back committed attachment writes when an attachment or graph write fails', async () => {
  const { text } = await createSpaceBackup({ name: 'Example', graph: graphWith([photo('one', 'old-a'), photo('two', 'old-b')]) }, {
    readAttachment: async () => new Blob(['image'], { type: 'image/png' }),
  });
  for (const failGraph of [false, true]) {
    const kept = new Set();
    let saves = 0, graphSaves = 0;
    await assert.rejects(restoreSpaceBackup(text, {
      async saveAttachment() {
        const value = attachment(`new-${++saves}`);
        if (!failGraph && saves === 2) throw new Error('attachment quota');
        kept.add(value);
        return { value, release: async () => { await new Promise(setImmediate); kept.delete(value); } };
      },
      async saveGraph() { graphSaves++; throw new Error('graph quota'); },
    }), failGraph ? /graph quota/ : /attachment quota/);
    assert.equal(kept.size, 0);
    assert.equal(graphSaves, failGraph ? 1 : 0);
  }
});

test('bundles browser PDFs with a PDF-safe content type', async () => {
  const bytes = '%PDF-1.7\nexample';
  const graph = graphWith([{ id: 'pdf', mediaType: 'pdf', mediaUrl: attachment('old-pdf') }]);
  const { text } = await createSpaceBackup({ name: 'Example', graph }, {
    readAttachment: async () => new Blob([bytes]),
  });
  await restoreSpaceBackup(text, {
    async saveAttachment(blob) {
      assert.equal(blob.type, 'application/pdf');
      assert.equal(await blob.text(), bytes);
      return { value: attachment('new-pdf'), release: () => {} };
    },
    async saveGraph(restored) { assert.equal(restored.nodes[0].mediaUrl, attachment('new-pdf')); },
  });
});

test('rejects oversized attachments before reading their bytes and reports non-missing storage errors', async () => {
  const input = { name: 'Example', graph: graphWith([photo('one', 'old')]) };
  class OversizedAttachment extends Blob {
    get size() { return 25 * 1024 ** 2 + 1; }
    async arrayBuffer() { assert.fail('oversized attachments should not be read'); }
  }
  await assert.rejects(createSpaceBackup(input, { readAttachment: async () => new OversizedAttachment() }), /25 MiB/);
  await assert.rejects(createSpaceBackup(input, { readAttachment: async () => { throw new Error('database unavailable'); } }), /database unavailable/);
});
