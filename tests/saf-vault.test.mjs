import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Capacitor } from '@capacitor/core';
import ts from 'typescript';

async function load(name, dependencies = {}) {
  let source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
  for (const [specifier, resolved] of Object.entries(dependencies)) {
    source = source.replace(`'${specifier}'`, JSON.stringify(resolved));
  }
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
}

const fileAdapter = await load('file-adapter');
const saf = await load('saf-bridge', {
  './file-adapter': fileAdapter,
  '@capacitor/filesystem': import.meta.resolve('@capacitor/filesystem'),
});
const { createSAFAdapter } = await import(saf);
const { detectSAFVault, scanSAFVault } = await import(await load('saf-vault', {
  './file-adapter': fileAdapter,
  './saf-bridge': saf,
  '@capacitor/core': import.meta.resolve('@capacitor/core'),
}));
const vault = await load('vault', { './obsidian-links': await load('obsidian-links') });
const { getVaultWallFolder } = await import(await load('vault-wall', { './vault': vault }));
const { userFacingGraphPaths } = await import(await load('file-tree-visibility'));

const selection = { path: 'content://provider/tree/Notes', name: '笔记库' };
const entry = (path, kind = 'file') => ({ path, name: path.split('/').at(-1), size: 100, mtime: 900, kind });
const directory = path => entry(path, 'directory');
const file = name => ({ name, kind: 'file', children: [] });

function fixture(t, plugin) {
  const previous = globalThis.window;
  globalThis.window = { Capacitor: { Plugins: { SafPlugin: plugin } } };
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
}

test('SAF distinguishes a Vault root from an ordinary folder and retains actual root-level graphs from the old app', async t => {
  const root = [entry('notes.json'), entry('旧图.json'), directory('NodeSpace')];
  fixture(t, {
    listWorkspaceEntries: async () => ({ entries: root }),
    readFile: async ({ fileName }) => ({ data: fileName === '旧图.json' ? '{"nodes":[],"edges":[]}' : '{"appearance":{}}' }),
  });
  assert.equal(await detectSAFVault(selection), null);
  root.push(directory('.obsidian'));
  assert.deepEqual(await detectSAFVault(selection), { directory: selection, graphDirectory: 'NodeSpace', legacyRootGraphs: ['旧图.json'] });
  root.push(directory('Graph233'));
  assert.equal((await detectSAFVault(selection)).graphDirectory, 'Graph233');
});

test('the mobile wall traverses the Vault one folder at a time with notes and attachments', async t => {
  const previousConvert = Capacitor.convertFileSrc;
  Capacitor.convertFileSrc = uri => `https://localhost/_capacitor_content_/${uri}`;
  t.after(() => { Capacitor.convertFileSrc = previousConvert; });
  fixture(t, {
    listWorkspaceEntries: async ({ recursive }) => {
      assert.equal(recursive, true);
      return { entries: [
        directory('.obsidian'), entry('.obsidian/internal.md'), directory('NodeSpace'), entry('NodeSpace/示例.json'),
        directory('课程'), directory('课程/空目录'), entry('课程/概论.md'), entry('课程/配置.json'),
        { ...entry('课程/附图.png'), uri: 'content://provider/image' },
      ] };
    },
  });
  const index = await scanSAFVault({ directory: selection, graphDirectory: 'NodeSpace', legacyRootGraphs: [] });
  assert.equal(index.name, selection.name);
  assert.deepEqual(index.graphs.map(graph => graph.path), ['NodeSpace/示例.json']);
  assert.deepEqual(index.notes.map(note => note.path), ['课程/概论.md']);
  assert.match(index.attachments[0].mediaUrl, /^https:\/\/localhost\/_capacitor_content_\//);
  assert.deepEqual(getVaultWallFolder(index).entries.map(child => child.path).sort(), ['NodeSpace', '课程']);
  const folder = getVaultWallFolder(index, '课程');
  assert.equal(folder.parentPath, '');
  assert.deepEqual(folder.entries.map(child => child.path), ['课程/空目录', '课程/概论.md', '课程/附图.png']);
});

test('the Vault graph adapter lists and writes within NodeSpace while keeping same-named older root graphs accessible', async t => {
  const contents = new Map([
    ['NodeSpace/同名.json', 'subfolder graph'], ['同名.json', 'old root graph'], ['旧图.json', 'old graph'],
    ['NodeSpace/课题/已存.json', 'nested graph'],
  ]);
  const writes = [];
  const stats = [];
  fixture(t, {
    listFiles: async ({ directory }) => ({ files: directory
      ? [file('同名.json'), { name: '课题', kind: 'directory', children: [file('已存.json')] }]
      : [file('同名.json'), file('旧图.json'), file('配置.json')] }),
    async readFile({ fileName }) {
      if (!contents.has(fileName)) throw new Error(`File not found: ${fileName}`);
      return { data: contents.get(fileName) };
    },
    async statFile({ fileName }) {
      stats.push(fileName);
      return contents.has(fileName) ? { size: contents.get(fileName).length, mtime: 42 } : {};
    },
    async writeFile({ fileName, data }) { writes.push(fileName); contents.set(fileName, data); },
  });
  const adapter = createSAFAdapter('NodeSpace', ['同名.json', '旧图.json']);
  assert.deepEqual(userFacingGraphPaths((await adapter.listFiles()).value), ['同名.json', '课题/已存.json', '同名（旧版）.json', '旧图.json']);
  assert.equal((await adapter.readFile('同名.json')).value, 'subfolder graph');
  assert.equal((await adapter.readFile('同名（旧版）.json')).value, 'old root graph');
  assert.equal((await adapter.readFile('课题/已存.json')).value, 'nested graph');
  assert.deepEqual((await adapter.statFile('课题/已存.json')).value, { size: 12, mtime: 42 });
  assert.deepEqual((await adapter.statFile('同名（旧版）.json')).value, { size: 14, mtime: 42 });
  assert.deepEqual(stats, ['NodeSpace/课题/已存.json', '同名.json']);
  assert.equal((await adapter.writeFile('新图.json', 'new')).ok, true);
  assert.equal((await adapter.writeFile('课题/已存.json', 'changed')).ok, true);
  assert.equal((await adapter.writeFile('../越界.json', 'invalid')).ok, false);
  assert.deepEqual(writes, ['NodeSpace/新图.json', 'NodeSpace/课题/已存.json']);

  const ordinary = createSAFAdapter();
  assert.equal((await ordinary.writeFile('普通目录图.json', 'new')).ok, true);
  assert.equal(writes.at(-1), '普通目录图.json');
  const unidentified = createSAFAdapter(null);
  assert.equal((await unidentified.writeFile('不允许写入.json', 'new')).ok, false);
});

test('SAF locked transfers never override existing files, report delete failure, and preserve changed copies', async t => {
  const contents = new Map([['NodeSpace/old/A.json','original'],['NodeSpace/target/A.json','existing']]);
  let failDelete = false, changeSource = false;
  fixture(t, {
    async readFile({ fileName }) {
      if (!contents.has(fileName)) throw Error('File not found: ' + fileName);
      return { data: contents.get(fileName) };
    },
    async writeFile({ fileName, data }) {
      contents.set(fileName, data);
      if (changeSource) contents.set('NodeSpace/old/A.json', 'outside change');
    },
    async deleteFile({ fileName }) {
      if (failDelete) throw Error('locked');
      contents.delete(fileName);
    },
  });
  const adapter = createSAFAdapter('NodeSpace');
  assert.equal((await adapter.moveFile('old/A.json','target')).ok, false);
  assert.equal(contents.get('NodeSpace/target/A.json'),'existing');
  contents.delete('NodeSpace/target/A.json');
  failDelete = true;
  assert.match((await adapter.moveFile('old/A.json','target')).error,/deletion failed/);
  assert.equal(contents.get('NodeSpace/old/A.json'),'original');
  assert.equal(contents.get('NodeSpace/target/A.json'),'original');
  contents.delete('NodeSpace/target/A.json');
  failDelete = false; changeSource = true;
  assert.match((await adapter.moveFile('old/A.json','target')).error,/changed/);
  assert.equal(contents.get('NodeSpace/old/A.json'),'outside change');
  assert.equal(contents.get('NodeSpace/target/A.json'),'original');
  contents.delete('NodeSpace/target/A.json');
  changeSource = false;
  assert.deepEqual(await adapter.moveFile('old/A.json','target'),{ok:true,value:true});
  assert.equal(contents.has('NodeSpace/old/A.json'),false);
  assert.equal(contents.get('NodeSpace/target/A.json'),'outside change');
});
