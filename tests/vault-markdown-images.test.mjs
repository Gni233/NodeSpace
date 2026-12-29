import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const { build } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/vault-markdown-images.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'browser',
});
const { resolveVaultMarkdownImage, parseVaultWikiImage } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const name = '共用 图（甲）.png';
const note = '一楼/原文.md';
const resource = (path, kind = 'image') => ({ path, name: path.split('/').at(-1), kind });
const vault = {
  rootPath: 'D:\\测试 Vault', isObsidianVault: true,
  notes: [resource(note, 'markdown'), resource('二楼/原文.md', 'markdown')],
  attachments: [name, `一楼/${name}`, `二楼/${name}`, `图册/${name}`, `一楼/图册/${name}`,
    '一楼/字面%23.png', '一楼/带#号.png', '一楼/目录/file.png'].map(path => resource(path)),
};
const resolve = (target, syntax = 'markdown') => resolveVaultMarkdownImage(vault, note, { target, syntax });

test('Vault image destinations use the source folder and canonical indexed attachment path', () => {
  assert.deepEqual(resolve(`./${encodeURIComponent(name)}`), {
    path: `一楼/${name}`, name,
    url: `file:///d:/%E6%B5%8B%E8%AF%95%20Vault/%E4%B8%80%E6%A5%BC/${encodeURIComponent(name)}`,
  });
  assert.equal(resolve(name, 'wikilink')?.path, `一楼/${name}`);
  assert.equal(resolve(`图册/${name}`)?.path, `一楼/图册/${name}`);
  assert.equal(resolve(`../${name}`)?.path, name);
  assert.equal(resolve('字面%2523.png')?.path, '一楼/字面%23.png');
  assert.equal(resolve('带%23号.png')?.path, '一楼/带#号.png');
  assert.equal(resolve(name.toUpperCase())?.path, `一楼/${name}`);
  assert.equal(resolveVaultMarkdownImage(vault, '未索引/原文.md', { syntax: 'markdown', target: name }), null);
});

test('missing, out-of-Vault, remote and ambiguous destinations leave the image unresolved', () => {
  for (const target of [`./不存在/${name}`, `../../${name}`, `./../..%2f${name}`, `/${name}`, `//example.test/${name}`,
    'https://example.test/image.png', 'file:///D:/image.png', '目录%2Ffile.png', '带#号.png', '字面%23.png',
    '目录/file.png/.', '%E5.png', '目录/file.png?download', '目录/file.png/']) {
    assert.equal(resolve(target), null, target);
  }
  for (const target of [`../${name}`, `图册/${name}`, `二楼/${name}`]) assert.equal(resolve(target, 'wikilink'), null);

  const ambiguous = { ...vault, attachments: [...vault.attachments, resource(`一楼/${name.toUpperCase()}`)] };
  assert.equal(resolveVaultMarkdownImage(ambiguous, note, { syntax: 'markdown', target: name }), null);
  const externalProvider = { ...vault, attachments: [{ ...resource(`一楼/${name}`), mediaUrl: 'https://example.test/image.png' }] };
  assert.equal(resolveVaultMarkdownImage(externalProvider, note, { syntax: 'markdown', target: name }), null);
});

test('SAF images use the indexed URL under the selected encoded tree', () => {
  const origin = 'https://localhost';
  const authority = 'com.android.externalstorage.documents';
  const photo = '海面 #5%.png';
  const path = `一楼/${photo}`;
  const destination = { syntax: 'markdown', target: encodeURIComponent(photo) };
  const mount = treeId => {
    const rootPath = `content://${authority}/tree/${encodeURIComponent(treeId)}`;
    const treeUrl = `${origin}/_capacitor_content_/${authority}/tree/${encodeURIComponent(treeId)}`;
    const url = `${treeUrl}/document/${encodeURIComponent(`${treeId}/${path}`)}?size=full%2Fimage`;
    const index = { ...vault, rootPath, attachments: [{ ...resource(path), mediaUrl: url }] };
    return { index, context: { treeUrl, origin }, url };
  };
  const paper = mount('primary:笔记 #1');
  const night = mount('primary:笔记 #1 深夜');
  for (const { index, context, url } of [paper, night]) {
    assert.deepEqual(resolveVaultMarkdownImage(index, note, destination, context), { path, name: photo, url });
    assert.equal(resolveVaultMarkdownImage(index, note, { ...destination, syntax: 'wikilink' }, context)?.url, url);
    assert.equal(resolveVaultMarkdownImage(index, note, destination), null);
    assert.equal(resolveVaultMarkdownImage(index, note, { ...destination, target: `../../${destination.target}` }, context), null);
    assert.equal(resolveVaultMarkdownImage(index, '未知/原文.md', destination, context), null);
  }

  assert.equal(resolveVaultMarkdownImage(paper.index, note, destination, night.context), null);
  const changedUrl = mediaUrl => ({ ...paper.index, attachments: [{ ...resource(path), mediaUrl }] });
  for (const invalid of [
    undefined,
    night.url,
    paper.url.replace(authority, 'another.provider'),
    paper.url.replace(origin, 'https://other.localhost'),
    paper.url.replace(origin, 'https://user@localhost'),
    paper.url.replace('/_capacitor_content_/', '/_capacitor_file_/'),
    `${paper.context.treeUrl}/document/`,
    `${paper.url}#unexpected`,
  ]) assert.equal(resolveVaultMarkdownImage(changedUrl(invalid), note, destination, paper.context), null, invalid);
});

test('only image Wiki embeds are offered for preview, with a readable label', () => {
  assert.deepEqual(parseVaultWikiImage(`![[${name}|参考图]]`), { syntax: 'wikilink', target: name, label: '参考图' });
  assert.deepEqual(parseVaultWikiImage(`![[${name}|200x100]]`), { syntax: 'wikilink', target: name, label: name });
  assert.deepEqual(parseVaultWikiImage(`![[${encodeURIComponent(name)}]]`), {
    syntax: 'wikilink', target: encodeURIComponent(name), label: name,
  });
  for (const source of ['![[笔记.md]]', '![[#标题]]', '![[附件.pdf]]', '[[照片.png]]', '`![[照片.png]]`']) {
    assert.equal(parseVaultWikiImage(source), null, source);
  }
});
