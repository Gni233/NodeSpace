import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const dataModule = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

async function loadVaultModules() {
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
  const navigationSource = await readFile(path.join(root, 'src', 'vault-navigation.ts'), 'utf8');
  const navigationOutput = ts.transpileModule(navigationSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/(['"])\.\/vault\1/g, JSON.stringify(vaultUrl));
  return {
    vault: await import(vaultUrl),
    navigation: await import(dataModule(navigationOutput)),
  };
}

const index = {
  rootPath: 'D:\\Gni233_vault',
  name: 'Gni233_vault',
  isObsidianVault: true,
  graphRootPath: 'D:\\Gni233_vault\\Graph233',
  graphRootRelative: 'Graph233',
  notes: [
    { path: '课程/人工智能/注意力.md', name: '注意力.md', kind: 'markdown', size: 100, mtime: 1, title: '注意力机制', headingCount: 4, charCount: 1200 },
    { path: '课程/数据结构.md', name: '数据结构.md', kind: 'markdown', size: 100, mtime: 1, title: '数据结构', headingCount: 8, charCount: 2400 },
    { path: '随笔.md', name: '随笔.md', kind: 'markdown', size: 50, mtime: 1, title: '随笔' },
  ],
  attachments: [
    { path: '课程/人工智能/示意图.png', name: '示意图.png', kind: 'image', size: 20, mtime: 1 },
  ],
  graphs: [
    { path: 'Graph233/课程图.json', name: '课程图.json', kind: 'graph', size: 30, mtime: 1 },
  ],
  stats: { notes: 3, attachments: 1, graphs: 1, headings: 12 },
};

test('Vault folders are deterministic read-only projections of direct children', async () => {
  const { vault } = await loadVaultModules();
  const rootChildren = vault.vaultFolderResources(index, '');
  assert.deepEqual(rootChildren.map(child => [child.name, child.kind]), [
    ['课程', 'folder'], ['Graph233', 'folder'], ['随笔.md', 'markdown'],
  ]);
  assert.equal(rootChildren.find(child => child.name === '课程').resourceCount, 3);

  const course = vault.vaultFolderToGraph(index, '课程', index.rootPath);
  const secondPass = vault.vaultFolderToGraph(index, '课程', index.rootPath);
  assert.deepEqual(course.nodes.map(node => node.label), ['人工智能', '数据结构']);
  assert.deepEqual(course.nodes.map(node => node.id), secondPass.nodes.map(node => node.id));
  assert.equal(course.nodes[0].sourceRef.kind, 'folder');
  assert.equal(course.nodes[1].sourceRef.kind, 'markdown');
  assert.equal(course.settings.sourceMode, 'vault-readonly');
  assert.equal(course.settings.vaultSpacePath, '课程');
  const notes = vault.vaultFolderToGraph(index, '课程/人工智能', index.rootPath);
  assert.equal(notes.nodes[0].label, '注意力');
  assert.equal(notes.nodes[0].sourceRef.displayLabel, '注意力');
});

test('Vault location ids and breadcrumbs move between root, folders, and source files', async () => {
  const { vault, navigation } = await loadVaultModules();
  const folderTab = vault.vaultSpaceTabId('课程/人工智能');
  const noteTab = vault.vaultTabId('课程/人工智能/注意力.md');
  assert.equal(vault.isVaultLocationTabId(folderTab), true);
  assert.equal(vault.vaultSpacePathFromTabId(folderTab), '课程/人工智能');
  assert.equal(vault.vaultDisplayName(folderTab), '人工智能');
  assert.equal(vault.vaultGraphFileName(index, 'Graph233/课程图.json'), '课程图.json');

  assert.deepEqual(navigation.vaultLocationCrumbs(index, noteTab).map(crumb => [crumb.label, crumb.current]), [
    ['Gni233_vault', false], ['课程', false], ['人工智能', false], ['注意力', true],
  ]);
  assert.deepEqual(navigation.vaultLocationCrumbs(index, folderTab).map(crumb => crumb.label), [
    'Gni233_vault', '课程', '人工智能',
  ]);
});

test('a moved note restores the selected source heading rather than a same-name reference card', async () => {
  const { vault } = await loadVaultModules();
  const beforePath = '来源/同名.md';
  const afterPath = '归档/改名.md';
  const markdown = ['# 讲义', '## 甲处', '### 复核（低温）', '甲处正文。',
    '## 乙处', '### 复核（低温）', '乙处正文。'].join('\n');
  const before = vault.markdownToGraph(beforePath, markdown);
  const after = vault.markdownToGraph(afterPath, '\n\n' + markdown);
  const selected = before.nodes.find(node => node.sourceRef?.headingPath === '讲义#乙处#复核（低温）');
  const restored = after.nodes.find(node => node.sourceRef?.headingPath === selected.sourceRef.headingPath);
  assert.notEqual(selected.id, restored.id);
  assert.notEqual(selected.sourceRef.line, restored.sourceRef.line);
  const reference = { ...restored, id: 'external-reference', resourceRef: { path: '另一处/同名.md', kind: 'markdown' } };
  const foreign = { ...restored, id: 'foreign-source', sourceRef: { ...restored.sourceRef, path: '另一处/同名.md' } };

  assert.equal(vault.findRelocatedVaultNode(selected, [reference, foreign, ...after.nodes], beforePath, afterPath), restored);
  assert.equal(vault.findRelocatedVaultNode(selected, [reference, foreign], beforePath, afterPath), null);
  assert.equal(vault.findRelocatedVaultNode(before.nodes[0], after.nodes, beforePath, afterPath), after.nodes[0]);
  assert.equal(vault.findRelocatedVaultNode(selected, [selected, ...after.nodes], beforePath, afterPath), selected);
  assert.equal(vault.findRelocatedVaultNode(selected, [selected, { ...selected }], beforePath, afterPath), null);
  assert.equal(vault.findRelocatedVaultNode(selected, [...after.nodes, { ...reference, id: restored.id }], beforePath, afterPath), null);
  assert.equal(vault.findRelocatedVaultNode(selected, after.nodes, '另一处/同名.md', afterPath), null);
});

test('relocated blocks and repeated complete heading paths require a unique source location', async () => {
  const { vault } = await loadVaultModules();
  const oldPath = '原文.md', newPath = '归档/原文.md';
  const sourceNode = (id, path, address) => ({ id, sourceRef: { path, kind: 'markdown', ...address } });
  const address = { heading: '问题', headingPath: '讲义#问题' };
  const previous = sourceNode('old', oldPath, { ...address, line: 8 });
  const early = sourceNode('early', newPath, { ...address, line: 4 });
  const exact = sourceNode('exact', newPath, { ...address, line: 8 });
  const later = sourceNode('later', newPath, { ...address, line: 18 });
  assert.equal(vault.findRelocatedVaultNode(previous, [early, later, exact], oldPath, newPath), exact);
  assert.equal(vault.findRelocatedVaultNode(previous, [early, later], oldPath, newPath), null);
  assert.equal(vault.findRelocatedVaultNode(previous, [early, exact, { ...exact, id: 'also-exact' }], oldPath, newPath), null);
  const oldUnaddressed = sourceNode('old-legacy', oldPath, { heading: '问题', line: 8 });
  assert.equal(vault.findRelocatedVaultNode(oldUnaddressed, [exact], oldPath, newPath), null);

  const oldBlock = sourceNode('old-block', oldPath, { block: 'quote-id', line: 22 });
  const movedBlock = sourceNode('moved-block', newPath, { block: 'quote-id', line: 29 });
  const otherBlock = sourceNode('other-block', newPath, { block: 'elsewhere', line: 22 });
  assert.equal(vault.findRelocatedVaultNode(oldBlock, [otherBlock, movedBlock], oldPath, newPath), movedBlock);
  assert.equal(vault.findRelocatedVaultNode(oldBlock, [movedBlock, { ...movedBlock, id: 'ambiguous-block' }], oldPath, newPath), null);
});

test('Vault viewport memory is local UI state and ignores ordinary graph tabs', async () => {
  const { vault, navigation } = await loadVaultModules();
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const memory = new navigation.VaultViewportMemory(storage);
  const tab = vault.vaultSpaceTabId('课程');
  memory.save(tab, { centerX: 120, centerY: -30, scale: 0.42 });
  assert.deepEqual(memory.load(tab), { centerX: 120, centerY: -30, scale: 0.42, touchedAt: memory.load(tab).touchedAt });
  memory.save('普通图.json', { centerX: 1, centerY: 2, scale: 3 });
  assert.equal(memory.load('普通图.json'), null);
});

test('space viewports are remembered separately by mounted library, graph and pane', async () => {
  const { navigation } = await loadVaultModules();
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  let scope = 'library:a';
  const memory = new navigation.ViewportMemory(storage, () => scope);
  memory.save('[0,"A.json"]', { centerX: 120, centerY: 15, scale: .8 });
  memory.save('[1,"A.json"]', { centerX: -3, centerY: 40, scale: 1.4 });
  scope = 'library:b';
  assert.equal(memory.load('[0,"A.json"]'), null);
  memory.save('[0,"A.json"]', { centerX: 99, centerY: 10, scale: 2.4 });
  scope = 'library:a';
  assert.equal(memory.load('[0,"A.json"]').centerX, 120);
  assert.equal(memory.load('[1,"A.json"]').centerX, -3);
  assert.equal(memory.load('[0,"B.json"]'), null);
});

test('moving a graph carries its pane viewports without inheriting either reused path', async () => {
  const { navigation } = await loadVaultModules();
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  let scope = 'library:a';
  const memory = new navigation.ViewportMemory(storage, () => scope);
  const key = (pane, tab) => JSON.stringify([pane, tab]);
  const oldPath = 'A/同名图.json', sibling = 'B/同名图.json', newPath = 'A/改名图.json';
  const remember = (pane, tab, scale) => memory.save(key(pane, tab), { centerX: scale * 30, centerY: -scale * 25, scale });
  remember(0, oldPath, 1.55);
  remember(1, oldPath, .62);
  remember(5, oldPath, 2.1);
  remember(0, sibling, .86);
  remember(1, newPath, 2.3);
  remember(3, newPath, 3.2);
  const original = memory.load(key(1, oldPath));
  scope = 'library:b';
  remember(0, oldPath, .9);
  remember(1, newPath, 1.28);
  scope = 'library:a';

  memory.moveSpace(oldPath, newPath);
  assert.equal(memory.load(key(0, newPath))?.scale, 1.55);
  assert.deepEqual(memory.load(key(1, newPath)), original);
  assert.equal(memory.load(key(5, newPath))?.scale, 2.1);
  assert.equal(memory.load(key(3, newPath)), null);
  assert.equal(memory.load(key(0, sibling))?.scale, .86);
  assert.ok([0, 1, 5].every(index => memory.load(key(index, oldPath)) === null));
  scope = 'library:b';
  assert.equal(memory.load(key(0, oldPath))?.scale, .9);
  assert.equal(memory.load(key(1, newPath))?.scale, 1.28);
});

test('desktop wiring makes read-only Vault cards enterable and keeps breadcrumb responsive', async () => {
  const [main, events, sidebar, css] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'ui-events.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'ui-sidebar.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'workspace-ui.css'), 'utf8'),
  ]);
  assert.match(main, /openVaultProjectionTarget/);
  assert.match(main, /vaultGraphFileName/);
  assert.match(main, /restorePaneOpeningViewport/);
  assert.match(main, /if \(isVaultLocationTabId\(fileName\)\) return true/);
  assert.match(events, /canDoubleClickReadOnlyNode/);
  assert.match(sidebar, /onSelectVaultFolder/);
  assert.match(sidebar, /双击进入空间/);
  assert.match(css, /\.fg-vault-space-breadcrumb/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*?\.fg-vault-space-context/);
  assert.match(css, /\.fg-media-reader \{ top: var\(--fg-floating-top-bottom, 58px\)/);
});
