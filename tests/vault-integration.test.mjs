import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Vault refresh skips unchanged standalone media and other workspaces', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const routine = main.match(/^  async function reloadOpenVaultProjections[\s\S]*?^  }/m)?.[0];
  assert.ok(routine);
  const { outputText } = ts.transpileModule(`${routine}\nreturn reloadOpenVaultProjections;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const files = ['普通图.json', 'vault-space:资料', 'vault:资料/手记.md', 'vault:资料/录音.wav', 'vault:资料/图片.png'];
  const refreshed = [];
  const context = {
    mountedStorageScope: 'vault-1', fileSystemMountPath: 'D:/Vault',
    runtimeRegistry: { values: () => files.map(fileName => ({ fileName })) },
    isVaultLocationTabId: value => /^vault(?:-space)?:/.test(value),
    vaultPathFromTabId: value => value.startsWith('vault:') ? value.slice(6) : null,
    reloadVaultResourceViews: async file => { refreshed.push(file); },
  };
  const reload = new Function('context', `with (context) { ${outputText} }`)(context);
  await reload(new Set(['资料/另一篇.md']));
  assert.deepEqual(refreshed, files.slice(1, 3));
  refreshed.length = 0;
  await reload(new Set(['资料/图片.png']), new Set(['vault:资料/手记.md']));
  assert.deepEqual(refreshed, [files[1], files[4]]);
  refreshed.length = 0;
  context.reloadVaultResourceViews = async file => {
    refreshed.push(file);
    context.mountedStorageScope = 'vault-2';
  };
  await reload(new Set(['资料/录音.wav']));
  assert.deepEqual(refreshed, [files[1]]);
});

async function importTypeScriptModule(filePath) {
  let source = await import('node:fs/promises').then(fs => fs.readFile(filePath, 'utf8'));
  if (filePath.endsWith(`${path.sep}vault.ts`)) {
    const dependencySource = await readFile(path.join(root, 'src', 'obsidian-links.ts'), 'utf8');
    const dependencyOutput = ts.transpileModule(dependencySource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const dependencyUrl = `data:text/javascript;base64,${Buffer.from(dependencyOutput).toString('base64')}`;
    source = source.replace(/(['"])\.\/obsidian-links\1/g, JSON.stringify(dependencyUrl));
  }
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('vault scan uses ./NodeSpace for a new Obsidian Vault', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, '.history'));
    await mkdir(path.join(directory, '课程'));
    await mkdir(path.join(directory, 'NodeSpace'));
    await writeFile(path.join(directory, '课程', '概率论.md'), '---\ntitle: 课程讲义\naliases: [概率笔记]\n---\n# 第一章\n\n## 随机变量\n内容', 'utf8');
    await writeFile(path.join(directory, '课程', '讲解.mp3'), 'audio');
    await writeFile(path.join(directory, 'NodeSpace', '课程图.json'), '{"nodes":[],"edges":[],"groups":[]}');
    await writeFile(path.join(directory, 'settings.json'), '{}');
    await writeFile(path.join(directory, '.history', '旧稿.md'), '# 不应出现');

    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const index = scanVault(directory);
    assert.equal(index.isObsidianVault, true);
    assert.equal(index.graphRootPath, path.join(directory, 'NodeSpace'));
    assert.equal(index.graphRootRelative, 'NodeSpace');
    assert.equal(index.graphRootSource, 'default');
    assert.deepEqual(index.stats, { notes: 1, attachments: 1, graphs: 1, headings: 2 });
    assert.equal(index.notes[0].path, '课程/概率论.md');
    assert.equal(index.notes[0].title, '概率论');
    assert.equal(index.notes[0].documentTitle, '课程讲义');
    assert.deepEqual(index.notes[0].aliases, ['概率笔记']);
    assert.equal(index.attachments[0].kind, 'audio');
    assert.equal(index.graphs[0].path, 'NodeSpace/课程图.json');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('explicit Obsidian paths preserve the directory and heading in projections and backlinks', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-relative-link-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, 'course', 'reference'), { recursive: true });
    await mkdir(path.join(directory, 'reference'));

    const sourcePath = 'course/index.md';
    const localPath = 'course/reference/topic.md';
    const rootPath = 'reference/topic.md';
    const markdown = [
      '# Sources',
      '[Local source](./reference/topic#Local%20result)',
      '[Parent source](../reference/topic.md#Parent%20result)',
      '[Root source](/reference/topic.md#Root%20result)',
      '[[./missing/topic.md#Unavailable|Missing source]]',
    ].join('\n');
    const local = '# Local result\n\nDetails for the local folder.';
    const rooted = '# Parent result\n\n## Root result\n\nDetails for the root folder.';
    await writeFile(path.join(directory, sourcePath), markdown, 'utf8');
    await writeFile(path.join(directory, localPath), local, 'utf8');
    await writeFile(path.join(directory, rootPath), rooted, 'utf8');

    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const { markdownToGraph } = await importTypeScriptModule(path.join(root, 'src', 'vault.ts'));
    const index = scanVault(directory);
    const project = (notePath, content) => markdownToGraph(
      notePath, content, index.notes.find(note => note.path === notePath), index, directory,
    );

    const sourceGraph = project(sourcePath, markdown);
    const references = sourceGraph.nodes.filter(node => node.resourceRef)
      .map(node => [node.resourceRef.path, node.resourceRef.heading]);
    assert.deepEqual(references, [
      [localPath, 'Local result'],
      [rootPath, 'Parent result'],
      [rootPath, 'Root result'],
    ]);
    assert.equal(sourceGraph.nodes.filter(node => node._obsidianLinkStatus === 'missing').length, 1);

    for (const [notePath, content, headings] of [
      [localPath, local, ['Local result']],
      [rootPath, rooted, ['Parent result', 'Root result']],
    ]) {
      const targetGraph = project(notePath, content);
      const nodes = new Map(targetGraph.nodes.map(node => [node.id, node]));
      const backlinkHeadings = targetGraph.edges.filter(edge => edge.kind === 'obsidian-backlink')
        .map(edge => nodes.get(edge.source)?.sourceRef?.heading || nodes.get(edge.target)?.sourceRef?.heading);
      assert.deepEqual(backlinkHeadings, headings);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Markdown URL encoding keeps the filename separate from the linked heading', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-encoded-link-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, 'methods'));
    const sourcePath = 'index.md';
    const targetPath = 'methods/v2#draft.md';
    const targetHeading = 'Partial result (draft)';
    const markdown = '# Index\n[Working result](./methods/v2%23draft.md#Partial%20result%20%28draft%29)';
    const target = `# Methods\n\n## ${targetHeading}\n\nWorking detail.`;
    await writeFile(path.join(directory, sourcePath), markdown, 'utf8');
    await writeFile(path.join(directory, targetPath), target, 'utf8');
    await writeFile(path.join(directory, 'methods/v2.md'), '# Published results', 'utf8');

    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const { markdownToGraph } = await importTypeScriptModule(path.join(root, 'src', 'vault.ts'));
    const index = scanVault(directory);
    const source = index.notes.find(note => note.path === sourcePath);
    assert.deepEqual(source.links.map(link => [link.target, link.heading]), [[`./${targetPath}`, targetHeading]]);

    const sourceGraph = markdownToGraph(sourcePath, markdown, source, index, directory);
    const targetCard = sourceGraph.nodes.find(node => node._obsidianLinkRole === 'outgoing');
    assert.equal(targetCard?.resourceRef.path, targetPath);
    assert.equal(targetCard?.resourceRef.heading, targetHeading);

    const targetGraph = markdownToGraph(targetPath, target, index.notes.find(note => note.path === targetPath), index, directory);
    const anchor = targetGraph.nodes.find(node => node.sourceRef?.heading === targetHeading);
    const backlink = targetGraph.edges.find(edge => edge.kind === 'obsidian-backlink');
    assert.ok(anchor && backlink && [backlink.source, backlink.target].includes(anchor.id));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Markdown paths with parentheses open the exact note and preserve unresolved targets', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-parenthesis-link-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, 'course', 'references'), { recursive: true });
    await mkdir(path.join(directory, 'references'));
    const sourcePath = 'course/index.md';
    const localPath = 'course/references/work(draft).md';
    const rootedPath = 'references/work(draft).md';
    const anglePath = 'course/references/old ) work.md';
    const notes = {
      [sourcePath]: [
        '# Index',
        '[Work](./references/work(draft).md#Local%20result)',
        '[Earlier work](<./references/old ) work.md#Old result>)',
        '[Unavailable](./missing/work(draft).md#Unwritten)',
      ].join('\n'),
      [localPath]: '# Work\n\n## Local result\n\nLocal details.',
      [rootedPath]: '# Published\n\nOther details.',
      [anglePath]: '# Archive\n\n## Old result\n\nArchived details.',
    };
    for (const [notePath, content] of Object.entries(notes)) {
      await writeFile(path.join(directory, notePath), content, 'utf8');
    }
    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const { markdownToGraph } = await importTypeScriptModule(path.join(root, 'src', 'vault.ts'));
    const index = scanVault(directory);
    const project = notePath => markdownToGraph(
      notePath, notes[notePath], index.notes.find(note => note.path === notePath), index, directory,
    );

    const sourceGraph = project(sourcePath);
    const outgoing = sourceGraph.nodes.filter(node => node._obsidianLinkRole === 'outgoing' && node.resourceRef)
      .map(node => [node.resourceRef.path, node.resourceRef.heading]);
    assert.deepEqual(outgoing, [[localPath, 'Local result'], [anglePath, 'Old result']]);
    assert.equal(sourceGraph.nodes.filter(node => node._obsidianLinkStatus === 'missing').length, 1);
    assert.equal(project(rootedPath).edges.filter(edge => edge.kind === 'obsidian-backlink').length, 0);
    for (const [notePath, heading] of outgoing) {
      const graph = project(notePath);
      const anchor = graph.nodes.find(node => node.sourceRef?.heading === heading);
      const backlink = graph.edges.find(edge => edge.kind === 'obsidian-backlink');
      assert.ok(anchor && backlink && [backlink.source, backlink.target].includes(anchor.id));
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('cross-note and same-note block references point to distinct genuine projected blocks', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-block-link-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, 'course'));
    await mkdir(path.join(directory, 'reference'));
    const sourcePath = 'course/entry.md';
    const decoyPath = 'course/topic.md';
    const targetPath = 'reference/topic.md';
    const notes = {
      [sourcePath]: '[[../reference/topic#^answer]]\n[[topic]]',
      [decoyPath]: 'Unrelated same-name topic. ^answer',
      [targetPath]: [
        '````md', '```', 'Fenced example ^answer', '[[#^example]]', '````', '',
        'Genuine paragraph. ^answer', '', 'Another genuine paragraph. ^extra', '',
        '[[#^answer]] [[#^extra]]',
      ].join('\r\n'),
    };
    for (const [notePath, text] of Object.entries(notes)) {
      await writeFile(path.join(directory, notePath), text, 'utf8');
    }
    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const { markdownToGraph } = await importTypeScriptModule(path.join(root, 'src', 'vault.ts'));
    const index = scanVault(directory);
    const project = notePath => markdownToGraph(
      notePath, notes[notePath], index.notes.find(note => note.path === notePath), index, directory,
    );

    const sourceGraph = project(sourcePath);
    assert.deepEqual(sourceGraph.nodes.filter(node => node.resourceRef).map(node => [node.resourceRef.path, node.resourceRef.block]), [
      [targetPath, 'answer'], [decoyPath, undefined],
    ]);
    const graph = project(targetPath);
    const blockNodes = graph.nodes.filter(node => node.sourceRef?.block);
    assert.deepEqual(blockNodes.map(node => [node.sourceRef.block, node.sourceRef.line]), [['answer', 7], ['extra', 9]]);
    assert.equal(new Set(graph.nodes.map(node => node.id)).size, graph.nodes.length);
    const rootId = graph.nodes[0].id;
    for (const block of blockNodes) {
      assert.ok(graph.edges.some(edge => edge.kind === 'obsidian-link' && edge.source === rootId && edge.target === block.id));
    }
    assert.ok(graph.edges.some(edge => edge.kind === 'obsidian-backlink' && edge.target === blockNodes[0].id));
    assert.equal(project(decoyPath).nodes.filter(node => node.sourceRef?.block).length, 0);

    for (const [notePath, text] of Object.entries(notes)) {
      assert.equal(await readFile(path.join(directory, notePath), 'utf8'), text);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a hierarchical heading link projects the addressed repeated title past the initial outline limit', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-deep-heading-link-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    const notePath = '物理讲义.md';
    const sourcePath = '索引.md';
    const heading = '复核（温度，低）';
    const markdown = [
      '# 讲义', '##### 初稿', `###### ${heading}`, '这里是初稿。',
      ...Array.from({ length: 190 }, (_, index) => `## 案例 ${index}`),
      '##### 校订', `###### ${heading}`, '这里是校订。',
    ].join('\r\n');
    const source = `[[${notePath}#校订#${heading}]]`;
    await writeFile(path.join(directory, notePath), markdown, 'utf8');
    await writeFile(path.join(directory, sourcePath), source, 'utf8');
    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const { markdownToGraph } = await importTypeScriptModule(path.join(root, 'src', 'vault.ts'));
    const index = scanVault(directory);
    const graph = markdownToGraph(notePath, markdown, index.notes.find(note => note.path === notePath), index, directory);
    const anchors = graph.nodes.filter(node => node.sourceRef?.heading === heading);
    assert.equal(anchors.length, 2);
    assert.match(anchors[0].note, /这里是初稿/);
    assert.match(anchors[1].sourceRef.headingPath, /#校订#/);
    assert.match(anchors[1].note, /这里是校订/);
    assert.equal(graph.edges.find(edge => edge.kind === 'obsidian-backlink')?.target, anchors[1].id);
    assert.equal(await readFile(path.join(directory, notePath), 'utf8'), markdown);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('bare local image names keep each note attached to the file beside it', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-local-image-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, '课程'));
    const image = '结果 图（第一组）.png';
    const encoded = encodeURIComponent(image);
    const sources = {
      '手记.md': `![图例](${encoded})`,
      '课程/讲义.md': [`![图例](${encoded})`, `![[${image}]]`, `![邻近图](<./${image}>)`,
        `![库根图](/${encoded})`, `![缺失](<./缺失/${image}>)`].join('\r\n'),
    };
    await writeFile(path.join(directory, image), 'root-image');
    await writeFile(path.join(directory, '课程', image), 'classroom-image');
    for (const [notePath, text] of Object.entries(sources)) await writeFile(path.join(directory, notePath), text, 'utf8');

    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));
    const [{ markdownToGraph }, { resolveObsidianLink }] = await Promise.all([
      importTypeScriptModule(path.join(root, 'src', 'vault.ts')),
      importTypeScriptModule(path.join(root, 'src', 'obsidian-links.ts')),
    ]);
    const index = scanVault(directory);
    for (const [notePath, text] of Object.entries(sources)) {
      const note = index.notes.find(note => note.path === notePath);
      const graph = markdownToGraph(notePath, text, note, index, directory);
      const cards = graph.nodes.filter(node => node.resourceRef?.kind === 'image');
      const localImage = notePath.includes('/') ? `课程/${image}` : image;
      const nested = notePath.includes('/');
      assert.deepEqual(note.links.map(link => resolveObsidianLink(index, notePath, link).resource?.path),
        nested ? [localImage, localImage, localImage, image, undefined] : [image]);
      assert.deepEqual(cards.map(card => card.resourceRef.path), nested ? [localImage, image] : [image]);
      assert.equal(graph.nodes.filter(node => node._obsidianLinkStatus === 'missing').length, nested ? 1 : 0);
      assert.equal(await readFile(cards[0].mediaUrl, 'utf8'), notePath.includes('/') ? 'classroom-image' : 'root-image');
      assert.equal(await readFile(path.join(directory, notePath), 'utf8'), text);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('vault scan accepts a user-selected graph folder and preserves the legacy folder once', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-folder-'));
  try {
    await mkdir(path.join(directory, '.obsidian'));
    await mkdir(path.join(directory, '我的图'));
    await writeFile(path.join(directory, '我的图', '自选.json'), '{"nodes":[],"edges":[],"groups":[]}');
    const { scanVault } = require(path.join(root, 'electron', 'vault-service.cjs'));

    const selected = scanVault(directory, './我的图');
    assert.equal(selected.graphRootRelative, '我的图');
    assert.equal(selected.graphRootSource, 'configured');
    assert.equal(selected.graphs[0].path, '我的图/自选.json');

    await mkdir(path.join(directory, 'Graph233'));
    const legacy = scanVault(directory);
    assert.equal(legacy.graphRootRelative, 'Graph233');
    assert.equal(legacy.graphRootSource, 'legacy');
    assert.throws(() => scanVault(directory, '../外部'), /必须位于当前资料库内|不能包含/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rescans only changed notes and removes cached metadata when a note cannot be read', async t => {
  const { createVaultScanner } = require('../electron/vault-service.cjs');
  const fs = require('node:fs');
  const { rename, unlink } = await import('node:fs/promises');
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-cache-'));
  t.after(async () => {
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('nodespace-vault-cache-'));
    await rm(resolved, { recursive: true, force: true });
  });
  const first = path.join(directory, '一.md');
  const second = path.join(directory, '二.md');
  const renamed = path.join(directory, '三.md');
  await writeFile(first, '# 引言\n\n[[目标 A]]');
  await writeFile(second, '# 摘要\n\n摘要内容');
  const reads = [];
  const readFileSync = fs.readFileSync;
  const accessSync = fs.accessSync;
  let denySecond = false;
  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    if (file === first || file === second || file === renamed) reads.push(file);
    return readFileSync(file, ...args);
  });
  t.mock.method(fs, 'accessSync', (file, ...args) => {
    if (denySecond && file === second) throw Object.assign(new Error('Access denied'), { code: 'EACCES' });
    return accessSync(file, ...args);
  });
  const scan = createVaultScanner();
  const original = scan(directory);
  assert.equal(original.notes.length, 2);
  assert.deepEqual(new Set(reads.splice(0)), new Set([first, second]));
  assert.deepEqual(scan(directory), original);
  assert.deepEqual(reads, []);

  await writeFile(first, '# 修订\n\n[[目标 B]]\n## 新小节');
  denySecond = true;
  const changed = scan(directory);
  assert.deepEqual(reads.splice(0), [first]);
  const edited = changed.notes.find(note => note.path === '一.md');
  assert.equal(edited.documentTitle, '修订');
  assert.equal(edited.links[0].target, '目标 B');
  assert.equal(edited.headingCount, 2);
  assert.equal(changed.notes.find(note => note.path === '二.md').excerpt, '');

  denySecond = false;
  assert.deepEqual(scan(directory).notes.find(note => note.path === '二.md'), original.notes.find(note => note.path === '二.md'));
  assert.deepEqual(reads.splice(0), [second]);
  await rename(first, renamed);
  await unlink(second);
  assert.deepEqual(scan(directory).notes.map(note => note.path), ['三.md']);
  assert.deepEqual(reads, [renamed]);
});

test('the background scanner keeps concurrent Vault requests separate and recovers after a scan error', async t => {
  const { createVaultWorker } = require('../electron/vault-worker.cjs');
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nodespace-vault-worker-'));
  const worker = createVaultWorker();
  t.after(async () => {
    await worker.close();
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('nodespace-vault-worker-'));
    await rm(resolved, { recursive: true, force: true });
  });
  const left = path.join(directory, 'left');
  const right = path.join(directory, 'right');
  const leftNote = path.join(left, '同名.md');
  await mkdir(path.join(left, '.obsidian'), { recursive: true });
  await mkdir(path.join(right, '.obsidian'), { recursive: true });
  await writeFile(leftNote, '# Left');
  await writeFile(path.join(right, '同名.md'), '# Else');
  const [a, b] = await Promise.all([worker.scan(left), worker.scan(right)]);
  assert.equal(a.notes[0].documentTitle, 'Left');
  assert.equal(b.notes[0].documentTitle, 'Else');
  await assert.rejects(worker.scan(left, '../invalid'), /必须位于当前资料库内|不能包含/);
  await writeFile(leftNote, '# Left updated');
  assert.equal((await worker.scan(left)).notes[0].documentTitle, 'Left updated');
});

test('short Markdown remains one source card and never becomes writable graph data', async () => {
  const { isVaultTabId, markdownToGraph, vaultDisplayName, vaultPathFromTabId, vaultTabId } = await importTypeScriptModule(
    path.join(root, 'src', 'vault.ts'),
  );
  const tab = vaultTabId('随笔/今天.md');
  const graph = markdownToGraph('随笔/今天.md', '# 今天\n\n突然想到一个点子。');
  assert.equal(isVaultTabId(tab), true);
  assert.equal(vaultPathFromTabId(tab), '随笔/今天.md');
  assert.equal(vaultDisplayName(tab), '今天');
  assert.equal(graph.nodes.length, 1);
  assert.equal(graph.nodes[0].mediaType, 'md');
  assert.equal(graph.nodes[0].sourceRef.path, '随笔/今天.md');
  assert.equal(graph.settings.sourceMode, 'vault-readonly');
  assert.equal(graph.settings.semanticCardDensity, 'full');
});

test('long Markdown becomes a bounded heading hierarchy with source locations', async () => {
  const { markdownToGraph, parseMarkdownSections } = await importTypeScriptModule(
    path.join(root, 'src', 'vault.ts'),
  );
  const markdown = [
    '# 人工智能',
    '课程总览。'.repeat(500),
    '```md',
    '## 代码里的标题不算',
    '```',
    '## 机器学习',
    '梯度下降和反向传播。',
    '### 优化',
    '学习率。',
    '## 计算机视觉',
    '卷积与图像。',
  ].join('\n');
  const sections = parseMarkdownSections(markdown);
  assert.deepEqual(sections.map(section => section.title), ['人工智能', '机器学习', '优化', '计算机视觉']);
  const graph = markdownToGraph('课程/人工智能导读.md', markdown);
  assert.equal(graph.nodes.length, 5);
  assert.equal(graph.edges.length, 4);
  assert.equal(graph.nodes[0].label, '人工智能导读');
  assert.equal(graph.nodes[1].label, '人工智能');
  assert.equal(graph.nodes[1].sourceRef.heading, '人工智能');
  assert.equal(graph.edges[0].source, graph.nodes[0].id);
  assert.equal(graph.edges[0].target, graph.nodes[1].id);
  const machineLearning = graph.nodes.find(node => node.label === '机器学习');
  const optimization = graph.nodes.find(node => node.label === '优化');
  const mlEdge = graph.edges.find(edge => edge.target === machineLearning.id);
  const optimizationEdge = graph.edges.find(edge => edge.target === optimization.id);
  assert.equal(mlEdge.kind, 'hierarchy');
  assert.equal(optimizationEdge.source, machineLearning.id);
  assert.ok(machineLearning.sourceRef.line > 1);
  assert.equal(optimization.sourceRef.headingPath, '人工智能#机器学习#优化');
  assert.equal(graph.settings.sourceMode, 'vault-readonly');
});

test('very large outlines are capped and media files become integrated source cards', async () => {
  const { attachmentToGraph, markdownToGraph } = await importTypeScriptModule(
    path.join(root, 'src', 'vault.ts'),
  );
  const markdown = Array.from({ length: 240 }, (_, index) => `## 小节 ${index + 1}\n内容 ${index + 1}`).join('\n');
  const documentGraph = markdownToGraph('大纲.md', markdown);
  assert.equal(documentGraph.nodes.length, 182);
  assert.match(documentGraph.nodes.at(-1).label, /另有 60 个小节/);
  const pdfGraph = attachmentToGraph('资料/论文.pdf', 'D:\\Vault\\资料\\论文.pdf', 'pdf');
  assert.equal(pdfGraph.nodes[0].mediaType, 'pdf');
  assert.equal(pdfGraph.nodes[0].sourceRef.kind, 'pdf');
  assert.equal(pdfGraph.settings.sourceMode, 'vault-readonly');
});

test('desktop wiring keeps the Vault root and graph storage root separate', async () => {
  const { readFile } = await import('node:fs/promises');
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const electron = await readFile(path.join(root, 'electron', 'main.cjs'), 'utf8');
  const preload = await readFile(path.join(root, 'electron', 'preload.cjs'), 'utf8');
  const sidebar = await readFile(path.join(root, 'src', 'ui-sidebar.ts'), 'utf8');
  const vite = await readFile(path.join(root, 'vite.config.ts'), 'utf8');
  const mcp = await readFile(path.join(root, 'mcp-server', 'server.js'), 'utf8');
  assert.match(main, /graphStorageMountPath/);
  assert.match(main, /markdownToGraph/);
  assert.match(main, /sourceMode === 'vault-readonly'/);
  assert.match(electron, /vault-scan/);
  assert.match(electron, /vault-open-in-obsidian/);
  assert.match(preload, /onVaultFileChange/);
  assert.match(sidebar, /Obsidian 资料库/);
  assert.match(vite, /resolveGraphDirectory\(config\.folderPath, config\.graphFolderRelative\)/);
  assert.match(mcp, /resolveGraphDirectory\(config\.folderPath, config\.graphFolderRelative\)/);
  assert.doesNotMatch(vite, /path\.join\(config\.folderPath, 'Graph233'\)/);
  assert.doesNotMatch(mcp, /join\(config\.folderPath, 'Graph233'\)/);
});

test('Vault projections inherit user appearance defaults without surrendering projection layout', async () => {
  const { applyVaultProjectionDefaults } = await importTypeScriptModule(
    path.join(root, 'src', 'vault-defaults.ts'),
  );
  const graph = applyVaultProjectionDefaults(
    { nodes: [], edges: [], groups: [], settings: { layoutMode: 'auto', semanticCardDensity: 'full', sourceMode: 'vault-readonly' } },
    { graphTheme: 'nord-dark', fontFamily: 'serif', nodeColorStyle: 'uniform', gridVis: true },
    { graphTheme: 'atom-light', fontFamily: 'system-ui', nodeColorStyle: 'spectrum-narrow', gridVis: false, layoutMode: 'force' },
  );
  assert.equal(graph.settings.graphTheme, 'atom-light');
  assert.equal(graph.settings.fontFamily, 'system-ui');
  assert.equal(graph.settings.nodeColorStyle, 'spectrum-narrow');
  assert.equal(graph.settings.gridVis, false);
  assert.equal(graph.settings.layoutMode, 'auto');
  assert.equal(graph.settings.sourceMode, 'vault-readonly');
});

test('Vault card titles remain authoritative when layout views contain only internal ids', async () => {
  const { resolveNodeDisplayLabel } = await importTypeScriptModule(
    path.join(root, 'src', 'node-display.ts'),
  );
  const internalId = 'vault_adj45do';
  const graphNodes = new Map([[internalId, { id: internalId, label: '注意力机制' }]]);

  assert.equal(resolveNodeDisplayLabel({ id: internalId, x: 12, y: 24 }, graphNodes), '注意力机制');
  assert.equal(resolveNodeDisplayLabel({ id: internalId, label: '临时标题' }, graphNodes), '注意力机制');
  assert.equal(resolveNodeDisplayLabel(
    { id: internalId },
    new Map([[internalId, { id: internalId, label: internalId, sourceRef: { displayLabel: '注意力机制', path: '课程/人工智能.md' } }]]),
  ), '注意力机制');
  assert.equal(resolveNodeDisplayLabel({ id: 'n_1', label: '普通节点' }, new Map()), '普通节点');
  assert.equal(resolveNodeDisplayLabel({ id: 'n_2' }, new Map()), 'n_2');
});

test('Vault projections cannot be renamed by the legacy inspector and saved folders restore access first', async () => {
  const [main, editor, electron] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'ui-edit.ts'), 'utf8'),
    readFile(path.join(root, 'electron', 'main.cjs'), 'utf8'),
  ]);
  assert.match(editor, /if \(ctx\.canMutate\?\.\(\) === false\) return;/);
  assert.match(main, /canMutate: \(\) => paneRuntimeGraph\(focusedPaneState\(\)\)\.settings\?\.sourceMode !== 'vault-readonly'/);
  const tapStart = main.indexOf('onTap: (x: number, y: number, nodeId?: string');
  const vaultTap = main.slice(tapStart, main.indexOf('fillNode,', tapStart));
  assert.ok(vaultTap.indexOf('if (isVaultProjection())') < vaultTap.indexOf('saveCurrent()'));
  const restoreStart = main.indexOf('const permission = savedPath');
  const restore = main.slice(restoreStart, main.indexOf('} else {', restoreStart));
  assert.ok(restore.indexOf('addAllowedDir') < restore.indexOf('exists(savedPath)'));
  assert.match(electron, /restoreConfiguredFolderAccess\(\);\s*\n\s*createWindow\(\)/);
});

test('closing a Vault source card clears expanded state and cannot click through', async () => {
  const [main, media] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'media-nodes.ts'), 'utf8'),
  ]);
  assert.match(main, /showMedia\(mediaOverlayContainer, \{ id: node\.id, owner: px, pane: sourcePane\.canvasContainer \}/);
  assert.match(main, /resolveNodeDisplayLabel\(n, graphNodeById\)/);
  assert.match(media, /event\.stopPropagation\(\)/);
  assert.match(media, /onClose\?\.\(reason\)/);
});
