import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

async function loadModules() {
  const linksSource = await readFile(path.join(root, 'src', 'obsidian-links.ts'), 'utf8');
  const linksOutput = ts.transpileModule(linksSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const linksUrl = dataModule(linksOutput);
  let vaultSource = await readFile(path.join(root, 'src', 'vault.ts'), 'utf8');
  vaultSource = vaultSource.replace(/(['"])\.\/obsidian-links\1/g, JSON.stringify(linksUrl));
  const vaultOutput = ts.transpileModule(vaultSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const vaultUrl = dataModule(vaultOutput);
  const excerptSource = await readFile(path.join(root, 'src', 'markdown-excerpt.ts'), 'utf8');
  const excerptOutput = ts.transpileModule(excerptSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/(['"])\.\/vault\1/g, JSON.stringify(vaultUrl));
  const excerptUrl = dataModule(excerptOutput);
  const source = await readFile(path.join(root, 'src', 'resource-references.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/(['"])\.\/vault\1/g, JSON.stringify(vaultUrl))
    .replace(/(['"])\.\/obsidian-links\1/g, JSON.stringify(linksUrl))
    .replace(/(['"])\.\/markdown-excerpt\1/g, JSON.stringify(excerptUrl));
  return {
    vault: await import(vaultUrl),
    references: await import(dataModule(output)),
    excerpt: await import(excerptUrl),
  };
}

test('block reference previews use the real source instead of a fenced example', async () => {
  const { references: { markdownSectionForResourceReference } } = await loadModules();
  const source = [
    '````md', '```', 'Fenced example ^active', '````', '',
    '> Real quotation.', '> Its second line.', '', '', '^active', '', 'Unrelated prose.',
  ].join('\r\n');
  assert.equal(markdownSectionForResourceReference(source, { block: 'active' }), '> Real quotation.\n> Its second line.');
  assert.equal(markdownSectionForResourceReference(source, { block: 'not-present' }), source);
});

test('a preview follows a nested heading address through repeated level-six titles', async () => {
  const { references: { markdownSectionForResourceReference } } = await loadModules();
  const heading = '复核（温度，低）';
  const markdown = ['# 讲义', '##### 初稿', `###### ${heading}`, '初稿的正文',
    '##### 校订', `###### ${heading}`, '校订后的正文', '##### 附注'].join('\r\n');
  assert.equal(markdownSectionForResourceReference(markdown, { heading: `校订#${heading}` }), `###### ${heading}\n校订后的正文`);
});

const index = {
  rootPath: 'D:\\Gni233_vault',
  name: 'Gni233_vault',
  isObsidianVault: true,
  graphRootPath: 'D:\\Gni233_vault\\Graph233',
  graphRootRelative: 'Graph233',
  notes: [
    { path: '课程/人工智能/注意力.md', name: '注意力.md', kind: 'markdown', size: 120, mtime: 8, title: '注意力机制' },
  ],
  attachments: [
    { path: '附件/示意图.png', name: '示意图.png', kind: 'image', size: 48, mtime: 9 },
  ],
  graphs: [
    { path: 'Graph233/课程图.json', name: '课程图.json', kind: 'graph', size: 30, mtime: 10 },
  ],
  stats: { notes: 1, attachments: 1, graphs: 1, headings: 4 },
};

test('a projected document root previews the full note without reinterpreting its line-one location', async () => {
  const { vault: { markdownToGraph }, references: { createVaultResourceReference, markdownForVaultReferencePreview,
    markdownSectionForResourceReference } } = await loadModules();
  const path = index.notes[0].path;
  for (const intro of ['## 第一节', '###### 开场小节', '开场前言。\r\n\r\n## 第一节']) {
    const markdown = [intro, '', '看[后续观察](#后续观察)。', '', '## 后续观察', '', '目标正文。'].join('\r\n');
    const root = markdownToGraph(path, markdown, undefined, index).nodes[0];
    const reference = createVaultResourceReference(root.sourceRef, index);
    assert.equal(root.sourceRef.line, 1);
    assert.equal(reference.line, 1);
    assert.equal(markdownForVaultReferencePreview(markdown, reference, root), markdown);

    const sameNamedElsewhere = { ...reference, path: '另一处/注意力.md' };
    assert.equal(markdownForVaultReferencePreview(markdown, sameNamedElsewhere, root),
      markdownSectionForResourceReference(markdown, sameNamedElsewhere));
    assert.equal(markdownForVaultReferencePreview(markdown, reference), markdownSectionForResourceReference(markdown, reference));
  }
});

test('previews of genuine projected chapters and blocks keep their precise source range', async () => {
  const { vault: { markdownToGraph }, references: { createVaultResourceReference, markdownForVaultReferencePreview } } = await loadModules();
  const path = index.notes[0].path;
  const markdown = ['## 开始', '', '这个文档引用了[[#^proof]]。', '', '###### 窄节', '', '这一节的正文。', '',
    '## 资料', '', '保留引用段落。 ^proof', '', '## 尾注', '', '其他正文。'].join('\r\n');
  const graph = markdownToGraph(path, markdown, undefined, index);
  const chapter = graph.nodes.find(node => node.sourceRef?.heading === '窄节');
  const block = graph.nodes.find(node => node.sourceRef?.block === 'proof');
  assert.ok(chapter && block);
  assert.equal(markdownForVaultReferencePreview(markdown, createVaultResourceReference(chapter.sourceRef, index), chapter),
    '###### 窄节\n\n这一节的正文。\n');
  assert.equal(markdownForVaultReferencePreview(markdown, createVaultResourceReference(block.sourceRef, index), block),
    '保留引用段落。');

  const root = graph.nodes[0];
  const reference = createVaultResourceReference(root.sourceRef, index);
  assert.equal(markdownForVaultReferencePreview(markdown, { ...reference, block: 'proof' }, root), '保留引用段落。');
});

test('reference cards persist pointers rather than copied source content', async () => {
  const { references } = await loadModules();
  const reference = references.resourceReferenceForPath(index, '课程/人工智能/注意力.md');
  const node = references.createResourceReferenceNode(
    { label: '注意力机制', note: '课程笔记摘要', tags: ['AI'] },
    reference,
    { x: 40, y: 80 },
    'ref_1',
  );
  assert.equal(node.resourceRef.provider, 'vault');
  assert.equal(node.resourceRef.path, '课程/人工智能/注意力.md');
  assert.deepEqual(node.resourceRef.fingerprint, { size: 120, mtime: 8 });
  assert.equal(node.note, '课程笔记摘要');
  assert.deepEqual(node.tags, ['AI', '引用']);
  assert.equal(node.sourceRef, undefined);
});

test('reference card faces use transient source excerpts and never fall back to file paths', async () => {
  const { references } = await loadModules();
  const reference = references.resourceReferenceForPath(index, '课程/人工智能/注意力.md');
  const node = references.createResourceReferenceNode({}, reference, { x: 0, y: 0 }, 'ref_preview');
  assert.equal(node.note, '');
  assert.equal(node._resourceReferencePreview, '');
  assert.ok(!JSON.stringify(node).includes('引用 · 课程/人工智能/注意力.md'));

  const excerpt = references.markdownResourceReferenceExcerpt([
    '---',
    'aliases: [Attention]',
    '---',
    '# 注意力机制',
    '',
    '注意力会根据查询与键的相关程度，为不同的值分配权重。',
    '',
    '参见 [Transformer](https://example.com/private/path) 和 [[课程/深度学习|深度学习]]。',
  ].join('\n'), reference, 180);
  assert.match(excerpt, /为不同的值分配权重/);
  assert.match(excerpt, /Transformer/);
  assert.match(excerpt, /深度学习/);
  assert.doesNotMatch(excerpt, /example\.com|课程\//);
});

test('moved resources require explicit association even with matching lightweight fingerprint', async () => {
  const { references } = await loadModules();
  const graph = { nodes: [{
    id: 'ref_1',
    label: '我自己的卡片名',
    resourceRef: {
      provider: 'vault', version: 1, kind: 'markdown', path: '旧目录/注意力.md',
      displayLabel: '注意力机制', fingerprint: { size: 120, mtime: 8 },
    },
  }], edges: [], groups: [] };
  const report = references.reconcileGraphResourceReferences(graph, index, index.rootPath);
  assert.deepEqual(report, { checked: 1, repaired: 0, broken: 1, cleaned: 0 });
  assert.equal(graph.nodes[0].resourceRef.path, '旧目录/注意力.md');
  assert.equal(references.relinkVaultReference(graph.nodes[0], index, '课程/人工智能/注意力.md'), true);
  assert.equal(graph.nodes[0].resourceRef.path, '课程/人工智能/注意力.md');
  assert.equal(graph.nodes[0].label, '我自己的卡片名');
  assert.equal(graph.nodes[0]._resourceReferenceStatus, 'ok');
  assert.equal(graph.nodes[0]._resourceReferencePreview, undefined);
});

test('loading copy is never accepted as reference content', async () => {
  const { references } = await loadModules();
  assert.equal(references.isResourceReferenceLoadingPreview('正在读取笔记内容…'), true);
  assert.equal(references.isResourceReferenceLoadingPreview('正在读取“注意力”小节…'), true);
  assert.equal(references.isResourceReferenceLoadingPreview('注意力会根据查询分配权重'), false);

  const reference = references.resourceReferenceForPath(index, '课程/人工智能/注意力.md');
  const fallback = references.resourceReferenceCardFallback(reference, index);
  assert.doesNotMatch(fallback, /正在读取/);

  const graph = { nodes: [{
    id: 'legacy_loading',
    label: '注意力机制',
    _resourceReferencePreview: '正在读取笔记内容…',
    resourceRef: reference,
  }], edges: [], groups: [] };
  references.reconcileGraphResourceReferences(graph, index, index.rootPath);
  assert.equal(graph.nodes[0]._resourceReferencePreview, undefined);
});

test('a saved Markdown selection cannot drift to a different note with the same name', async () => {
  const { references, excerpt } = await loadModules();
  const text = '人工智能课程的重点。';
  const node = {
    id: 'selected_excerpt',
    label: '摘录',
    note: '我自己的批注',
    resourceRef: {
      provider: 'vault', version: 1, kind: 'markdown',
      path: '另一个目录/注意力.md', displayLabel: '注意力机制',
      fingerprint: { size: 80, mtime: 10 },
      excerpt: { text, from: 15, line: 4, before: 'before', after: 'after' },
    },
  };
  const report = references.reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, index);
  assert.equal(report.broken, 1);
  assert.equal(node.resourceRef.path, '另一个目录/注意力.md');
  assert.equal(node.note, '我自己的批注');
  assert.equal(references.resourceReferenceCardFallback(node.resourceRef, index), text);

  node.resourceRef.path = index.notes[0].path;
  node.resourceRef.excerptVault = excerpt.markdownExcerptVaultKey('D:/另一个资料库');
  assert.equal(references.reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, index).broken, 1);
  assert.equal(excerpt.markdownExcerptVaultKey('d:/gni233_vault/'), excerpt.markdownExcerptVaultKey(index.rootPath));
});

test('a moved excerpt uses matching context and exposes repeated text when the context no longer matches', async () => {
  const { excerpt } = await loadModules();
  const text = '**同一句**，\n含公式 $x^2$。';
  const formerBody = `${'留下的前文。'.repeat(12)}\n${text}\n${'留下的后文。'.repeat(12)}`;
  const original = `# 旧章节\n\n${formerBody}`;
  const from = original.indexOf(text);
  const quote = excerpt.createMarkdownExcerpt(original, { from, to: from + text.length });
  const otherBody = `独立的前文。\n${text}\n独立的后文。`;
  const moved = `# 甲处\n\n${otherBody}\n\n# 复核\n\n${formerBody}`;
  const located = excerpt.locateMarkdownExcerpt(moved.replace(/\n/g, '\r\n'), quote);
  assert.equal(located.kind, 'found');
  assert.equal(located.match.from, moved.lastIndexOf(text));
  assert.equal(located.match.headingPath, '复核');
  const indistinguishable = `# 甲处\n\n${otherBody}\n\n# 乙处\n\n另一种前文。\n${text}\n另一种后文。`;
  const choices = excerpt.locateMarkdownExcerpt(indistinguishable, { ...quote, from: indistinguishable.indexOf(text) });
  assert.equal(choices.kind, 'ambiguous');
  assert.deepEqual(choices.matches.map(match => [match.line, match.headingPath]), [[4, '甲处'], [11, '乙处']]);
  assert.match(choices.matches[0].context, /独立的前文.*独立的后文/u);
  assert.match(choices.matches[1].context, /另一种前文.*另一种后文/u);
  assert.deepEqual(excerpt.locateMarkdownExcerpt('# 已改写\n\n找不到原句。', quote), { kind: 'missing' });
});

test('edge evidence resolves its renamed note without following a different same-name note or Vault', async () => {
  const { references, excerpt } = await loadModules();
  const note = index.notes[0];
  const quote = excerpt.createMarkdownExcerpt('原文说法', { from: 0, to: 4 });
  const reference = references.createVaultExcerptReference(note.path, index, quote);
  const moved = { ...note, path: '归档/已改名.md', name: '已改名.md' };
  const sameName = { ...note, path: '随记/注意力.md', size: note.size + 1 };
  assert.equal(references.resolveVaultExcerptNote(index, reference.excerptVault, reference), note);
  assert.equal(references.resolveVaultExcerptNote({ ...index, notes: [moved, sameName] }, reference.excerptVault, reference), moved);
  assert.equal(references.resolveVaultExcerptNote({ ...index, notes: [sameName] }, reference.excerptVault, reference), null);
  assert.equal(references.resolveVaultExcerptNote({ ...index, notes: [moved, { ...moved, path: '副本.md' }] }, reference.excerptVault, reference), null);
  assert.equal(references.resolveVaultExcerptNote({ ...index, rootPath: 'D:/另一个库' }, reference.excerptVault, reference), null);
});

test('a native rename preserves the excerpt when the old path is reused by a same-name note', async t => {
  const temporary = path.resolve(tmpdir());
  const directory = await mkdtemp(path.join(temporary, 'nodespace-excerpt-native-rename-'));
  assert.equal(path.dirname(directory), temporary);
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const folder of ['.obsidian', '来源', '另一个目录', '归档']) await mkdir(path.join(directory, folder));
  const oldPath = '来源/同名.md';
  const otherPath = '另一个目录/同名.md';
  const newPath = '归档/改名.md';
  const quoteText = '保留的选段。';
  const original = `# 原笔记\r\n\r\n${quoteText}\r\n`;
  await writeFile(path.join(directory, oldPath), original, 'utf8');
  await writeFile(path.join(directory, otherPath), '# 另一篇同名笔记\r\n', 'utf8');
  const { scanVault } = require('../electron/vault-service.cjs');
  const { references, excerpt } = await loadModules();
  const before = scanVault(directory);
  const from = original.replace(/\r\n/g, '\n').indexOf(quoteText);
  const quote = excerpt.createMarkdownExcerpt(original, { from, to: from + quoteText.length });
  const reference = references.createVaultExcerptReference(oldPath, before, quote);
  assert.ok(reference.fingerprint.fileId);
  const node = references.createResourceReferenceNode({ label: '选段' }, reference, { x: 0, y: 0 });
  const graph = { nodes: [node], edges: [], groups: [] };

  await rename(path.join(directory, oldPath), path.join(directory, newPath));
  await rename(path.join(directory, otherPath), path.join(directory, oldPath));
  await appendFile(path.join(directory, newPath), '\r\n外部追加说明。\r\n', 'utf8');
  const after = scanVault(directory);
  const resolved = references.resolveVaultExcerptNote(after, reference.excerptVault, reference);
  assert.equal(resolved?.path, newPath);
  assert.equal(references.reconcileGraphResourceReferences(graph, after).repaired, 1);
  assert.equal(node.resourceRef.path, newPath);
  assert.equal(node.resourceRef.excerpt.text, quoteText);
  assert.equal(await readFile(path.join(directory, oldPath), 'utf8'), '# 另一篇同名笔记\r\n');
  assert.equal(await readFile(path.join(directory, newPath), 'utf8'), original + '\r\n外部追加说明。\r\n');

  const staged = path.join(directory, '归档', '保存中的文件.tmp');
  await writeFile(staged, original + '\r\n正常的原子保存。\r\n', 'utf8');
  await rename(staged, path.join(directory, newPath));
  const saved = scanVault(directory);
  const savedNote = saved.notes.find(note => note.path === newPath);
  assert.notEqual(savedNote.fileId, node.resourceRef.fingerprint.fileId);
  assert.equal(references.resolveVaultExcerptNote(saved, node.resourceRef.excerptVault, node.resourceRef), savedNote);
  assert.equal(references.reconcileGraphResourceReferences(graph, saved).repaired, 0);
  assert.equal(node.resourceRef.fingerprint.fileId, savedNote.fileId);
});

test('missing and ambiguous targets stay visibly broken instead of being guessed', async () => {
  const { references } = await loadModules();
  const graph = { nodes: [{
    id: 'ref_missing', label: '找不到',
    resourceRef: { provider: 'vault', version: 1, kind: 'pdf', path: '论文/失踪.pdf', displayLabel: '失踪' },
  }], edges: [], groups: [] };
  const report = references.reconcileGraphResourceReferences(graph, index, index.rootPath);
  assert.equal(report.broken, 1);
  assert.equal(graph.nodes[0]._resourceReferenceStatus, 'broken');
  assert.equal(graph.nodes[0].resourceRef.path, '论文/失踪.pdf');
});

test('legacy generated path notes are removed without touching user-written wrapper notes', async () => {
  const { references } = await loadModules();
  const generated = {
    id: 'generated',
    note: 'Markdown · 课程/人工智能/注意力.md',
    resourceRef: { provider: 'vault', version: 1, kind: 'markdown', path: '课程/人工智能/注意力.md' },
  };
  const custom = {
    id: 'custom',
    note: '这张引用对期末复习很重要',
    resourceRef: { provider: 'vault', version: 1, kind: 'markdown', path: '课程/人工智能/注意力.md' },
  };
  const graph = { nodes: [generated, custom], edges: [], groups: [] };
  const report = references.reconcileGraphResourceReferences(graph, index, index.rootPath);
  assert.equal(report.cleaned, 1);
  assert.equal(generated.note, '');
  assert.equal(custom.note, '这张引用对期末复习很重要');
});

test('folder previews and graph path rewrites keep references lightweight', async () => {
  const { references } = await loadModules();
  const folder = references.resourceReferenceForPath(index, '课程', 'folder');
  const preview = references.resourceReferencePreviewMarkdown(folder, index);
  assert.match(preview, /人工智能/);
  assert.doesNotMatch(preview, /路径：/);
  const cardPreview = references.resourceReferenceCardFallback(folder, index);
  assert.match(cardPreview, /人工智能/);
  assert.doesNotMatch(cardPreview, /课程\//);

  const graph = { nodes: [{
    id: 'graph_ref',
    resourceRef: { provider: 'vault', version: 1, kind: 'graph', path: 'Graph233/旧图.json' },
  }], edges: [], groups: [] };
  assert.equal(references.rewriteGraphResourceReferencePaths(graph, 'Graph233/旧图.json', 'Graph233/新图.json'), 1);
  assert.equal(graph.nodes[0].resourceRef.path, 'Graph233/新图.json');
});

test('desktop wiring exposes place, preview, enter, return, collapse, and broken-reference feedback', async () => {
  const [main, sidebar, navigation, pixi, css] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'ui-sidebar.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'vault-navigation.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'workspace-ui.css'), 'utf8'),
  ]);
  assert.match(main, /placeResourceReferenceInGraph/);
  assert.match(main, /showReferencePreview/);
  assert.match(main, /openResourceReferenceTarget/);
  assert.match(main, /returnFromResourceReference/);
  assert.match(main, /semanticCardForms:[\s\S]*?\[node\.id\]: 'card'/);
  assert.match(main, /hydrateGraphResourceReferencePreviews/);
  assert.match(main, /ensureGraphResourceReferencePreviews/);
  assert.match(main, /readVaultTextForPreview/);
  assert.match(main, /vaultIndex\?\.rootPath \|\| fileSystemMountPath/);
  assert.match(main, /markdownResourceReferenceExcerpt/);
  assert.match(main, /resourceReferencePreviewCache\.delete\(key\)/);
  assert.match(main, /引用失效/);
  assert.match(sidebar, /作为引用放入图/);
  assert.match(navigation, /ReferenceJourney/);
  assert.match(pixi, /resourceReferenceStatus/);
  assert.match(pixi, /state\.resourceReferencePreview \|\| card\.excerpt/);
  assert.match(css, /is-reference-return/);
});

test('unique same-name file with unrelated content remains unresolved; user can safely choose a different name', async () => {
  const { references } = await loadModules();
  const source = { provider: 'vault', version: 1, kind: 'markdown', path: '实验A/结论.md', displayLabel: '结论', heading: '结果', fingerprint: { size: 12, mtime: 34 } };
  const destination = { ...index, notes: [
    { path: '实验B/结论.md', name: '结论.md', kind: 'markdown', title: '结论', size: 9999, mtime: 12345 },
    { path: '实验A/新文件.md', name: '新文件.md', kind: 'markdown', title: '新文件', size: 123, mtime: 456 },
  ] };
  const node = { id: 'ref', label: '我的解释', note: '我的说明', resourceRef: source };
  const graph = { nodes: [node], edges: [], groups: [] };
  assert.equal(references.reconcileGraphResourceReferences(graph, destination).broken, 1);
  assert.equal(node.resourceRef.path, '实验A/结论.md');
  assert.equal(references.resourceRelinkTargets(destination, source)[0].path, '实验B/结论.md');
  assert.equal(references.relinkVaultReference(node, destination, '../not-in-index.md'), false);
  assert.equal(references.relinkVaultReference(node, destination, '实验A/新文件.md'), true);
  assert.equal(node.resourceRef.path, '实验A/新文件.md');
  assert.equal(node.resourceRef.heading, undefined);
  assert.equal(node.note, '我的说明');
  assert.equal(node.label, '我的解释');
});

test('restored Vault pointers remain inert until explicit relink; unrelated pending items survive', async () => {
  const { references } = await loadModules();
  const sourceRef = { kind: 'markdown', path: '课程/人工智能/注意力.md', block: 'old-block' };
  const node = { id: 'restored', label: '我的卡片', note: '保留正文', backupReferences: { vault: { sourceRef }, space: { graph: 'old.json' } } };
  const graph = { nodes: [node], edges: [], groups: [] };
  assert.deepEqual(references.pendingVaultReference(node), sourceRef);
  assert.equal(references.reconcileGraphResourceReferences(graph, index).checked, 0);
  assert.equal(node.resourceRef, undefined);
  assert.equal(references.relinkVaultReference(node, index, '课程/人工智能/注意力.md'), true);
  assert.equal(node.resourceRef.path, sourceRef.path);
  assert.equal(node.resourceRef.block, undefined);
  assert.equal(node.note, '保留正文');
  assert.deepEqual(node.backupReferences, { space: { graph: 'old.json' } });
  assert.equal(references.pendingVaultReference(node), null);
});

test('same-name folder cannot be silently re-associated', async () => {
  const { references } = await loadModules();
  const node = { id: 'folder', resourceRef: { provider: 'vault', version: 1, kind: 'folder', path: '旧目录/人工智能' } };
  assert.equal(references.reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, index).broken, 1);
  assert.equal(node.resourceRef.path, '旧目录/人工智能');
  assert.equal(references.relinkVaultReference(node, index, '课程/人工智能'), true);
});

test('normal references follow a unique native fileId without guessing from a same-name replacement', async () => {
  const { references } = await loadModules();
  const original = { ...index.notes[0], fileId: 'native-id' };
  const existing = { ...index, notes: [original] };
  const node = references.createResourceReferenceNode({}, references.resourceReferenceForPath(existing, original.path), { x: 0, y: 0 });
  const moved = { ...original, path: '归档/真正资料.md', name: '真正资料.md', size: 999, mtime: 123 };
  const replacement = { ...original, fileId: 'different-id' };
  const newIndex = { ...index, notes: [moved, replacement] };
  assert.equal(references.reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, newIndex).repaired, 1);
  assert.equal(node.resourceRef.path, moved.path);
});

test('normal manual relink cannot discard live or archived Markdown excerpt content', async () => {
  const { references, excerpt } = await loadModules();
  const quote = excerpt.createMarkdownExcerpt('测试选段', { from: 0, to: 4 });
  const source = references.createVaultExcerptReference(index.notes[0].path, index, quote);
  const live = { resourceRef: structuredClone(source) };
  const archived = { backupReferences: { vault: { resourceRef: structuredClone(source) } } };
  const before = structuredClone(archived);
  assert.equal(references.pendingVaultReference(archived), null);
  assert.equal(references.relinkVaultReference(live, index, source.path), false);
  assert.equal(references.relinkVaultReference(archived, index, source.path), false);
  assert.equal(live.resourceRef.excerpt.text, quote.text);
  assert.deepEqual(archived, before);
});

test('Vault preparation is nonmutating and an unavailable target never creates an undo', async () => {
  const { references } = await loadModules();
  const sessionSource = await readFile(path.join(root, 'src', 'reference-edit-session.ts'), 'utf8');
  const { createReferenceEditSession } = await import(dataModule(ts.transpileModule(sessionSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText));
  const node = { id: 'card', label: '我的批注', note: '不丢失', backupReferences: { vault: { sourceRef: { kind: 'markdown', path: 'old.md' } } } };
  const before = structuredClone(node);
  let snapshots = 0;
  const session = () => createReferenceEditSession({ isCurrent: () => true, beforeApply: () => { snapshots++; } });
  assert.equal(await session().run(() => references.prepareVaultReferenceEdit(node, index, 'missing.md')), 'missing');
  assert.equal(snapshots, 0);
  assert.deepEqual(node, before);
  const prepared = references.prepareVaultReferenceEdit(node, index, index.notes[0].path);
  assert.equal(prepared.status, 'ready');
  assert.deepEqual(node, before);
  assert.equal(await session().run(() => prepared), 'committed');
  assert.equal(snapshots, 1);
  assert.equal(node.note, before.note);
  assert.equal(node.resourceRef.path, index.notes[0].path);
});
