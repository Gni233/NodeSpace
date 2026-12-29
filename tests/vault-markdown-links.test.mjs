import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/vault-markdown-links.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { isVaultMarkdownLink, resolveVaultMarkdownLink } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const source = '甲/起点.md';
const index = (paths, rootPath = 'C:\\隔离资料库') => ({
  isObsidianVault: true, rootPath, notes: paths.map(path => ({ path, kind: 'markdown' })),
});

test('Vault readers resolve the exact standard Markdown path and preserve the fragment', () => {
  const vault = index([source, '甲/同名.md', '乙/同名.md', '甲/另处/记录.md', '乙/值%20.md', '同名.md']);
  for (const [href, expected] of [
    ['同名.md', '甲/同名.md'], ['./同名.MD', '甲/同名.md'], ['../乙/同名.md', '乙/同名.md'],
    ['/乙/同名.md', '乙/同名.md'], ['另处/记录.md', '甲/另处/记录.md'],
    ['../乙/值%2520.md', '乙/值%20.md'], ['/同名.md', '同名.md'],
  ]) assert.equal(resolveVaultMarkdownLink(vault, source, href)?.note.path, expected, href);
  assert.equal(resolveVaultMarkdownLink(vault, source, '../%E4%B9%99/%E5%90%8C%E5%90%8D.md#%E7%9B%AE%E6%A0%87')?.fragment, '%E7%9B%AE%E6%A0%87');
});

test('missing, ambiguous, escaped or external paths stay out of local note reads', () => {
  const vault = index([source, '乙/同名.md', '乙/同名.MD', '泄漏.md', '甲/记录.md']);
  for (const href of ['../乙/同名.md', '同名.md', '../../泄漏.md', '%2e%2e/%2e%2e/泄漏.md',
    '%2f泄漏.md', '../%5c泄漏.md', './记录.md?version=1', '/C:/outside.md', './%E6.md']) {
    assert.equal(isVaultMarkdownLink(href), true, href);
    assert.equal(resolveVaultMarkdownLink(vault, source, href), null, href);
  }
  for (const href of ['https://example.test/同名.md', '//example.test/同名.md', 'file:///C:/same.md', '#本节', './图.png']) {
    assert.equal(isVaultMarkdownLink(href), false, href);
    assert.equal(resolveVaultMarkdownLink(vault, source, href), null, href);
  }
  assert.equal(resolveVaultMarkdownLink(vault, '未授权.md', '/泄漏.md'), null);
  const saf = index([source, '甲/记录.md'], 'content://provider/tree/test');
  assert.equal(resolveVaultMarkdownLink(saf, source, './记录.MD'), null);
  assert.equal(resolveVaultMarkdownLink(saf, source, './记录.md')?.note.path, '甲/记录.md');
});
