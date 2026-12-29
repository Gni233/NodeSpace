import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { mediaImportModuleUrl } from './helpers/media-import-module.mjs';
const ts = createRequire(import.meta.url)('typescript');
const katex = createRequire(import.meta.url)('katex');
const mathSource = (await readFile(new URL('../src/markdown-math.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const mathOutput = ts.transpileModule(mathSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const { findMarkdownMath, renderMathInMarkdown, renderMarkdownMath } = new Function('katex', `${mathOutput}\nreturn { findMarkdownMath, renderMathInMarkdown, renderMarkdownMath };`)(katex);
const titleSource = (await readFile(new URL('../src/node-title-math.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const titleOutput = ts.transpileModule(titleSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const renderTitle = new Function('findMarkdownMath', 'renderMarkdownMath', `${titleOutput}\nreturn nodeTitleMathHtml;`)(findMarkdownMath, renderMarkdownMath);
const linksSource = (await readFile(new URL('../src/obsidian-links.ts', import.meta.url), 'utf8')).replace(/^export /gm, '');
const linksOutput = ts.transpileModule(linksSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const parseObsidianWikiLink = new Function(`${linksOutput}\nreturn parseObsidianWikiLink;`)();
const footnoteSource = (await readFile(new URL('../src/media-markdown-footnotes.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const footnoteOutput = ts.transpileModule(footnoteSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const footnote = new Function(`${footnoteOutput}\nreturn { footnoteLinkAttribute, installMediaFootnotes };`)();
const pictureSource = (await readFile(new URL('../src/vault-markdown-images.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const pictureOutput = ts.transpileModule(pictureSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const { mediaTypeForFile } = await import(mediaImportModuleUrl);
const parseVaultWikiImage = new Function('mediaTypeForFile', `${pictureOutput}\nreturn parseVaultWikiImage;`)(mediaTypeForFile);
const vaultLinkSource = (await readFile(new URL('../src/vault-markdown-links.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const vaultLinkOutput = ts.transpileModule(vaultLinkSource, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const isVaultMarkdownLink = new Function(`${vaultLinkOutput}\nreturn isVaultMarkdownLink;`)();
const source = (await readFile(new URL('../src/media-markdown.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
class ReaderElement {}
class ReaderImage extends ReaderElement {}
const { renderMediaMarkdown: render, markdownReaderAnchorIndex, bindMediaMarkdownNavigation, bindMediaMarkdownImages } = new Function(
  'MarkdownIt', 'renderMathInMarkdown', 'parseObsidianWikiLink', 'footnoteLinkAttribute', 'installMediaFootnotes', 'Element',
  'parseVaultWikiImage', 'HTMLImageElement', 'isVaultMarkdownLink',
  `${output}\nreturn { renderMediaMarkdown, markdownReaderAnchorIndex, bindMediaMarkdownNavigation, bindMediaMarkdownImages };`,
)(
  createRequire(import.meta.url)('markdown-it'), renderMathInMarkdown, parseObsidianWikiLink,
  footnote.footnoteLinkAttribute, footnote.installMediaFootnotes, ReaderElement, parseVaultWikiImage, ReaderImage, isVaultMarkdownLink,
);

test('imported Markdown keeps safe links, formatting and text without creating executable attributes', () => {
  const html = render('# 雨\n\n**声音**与 `空白`\n- [原文](https://example.test/a?q=rain&lang=zh)\n[本节](#rain)');
  assert.match(html, /<h1[^>]*>雨<\/h1>/); assert.match(html, /<strong>声音<\/strong>/);
  assert.match(html, /<code[^>]*>空白<\/code>/); assert.match(html, /<li><a href="https:\/\/example.test\/a\?q=rain&amp;lang=zh"/);
  assert.match(html, /rel="noopener noreferrer"/); assert.match(html, /href="#rain"/);
  const injection = render('[引用](https://example.test/" onpointerenter="alert(1))\n<img src=x onerror=alert(1)>');
  assert.match(injection, /&quot; onpointerenter=&quot;/);
  assert.match(injection, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(injection, /<img|" onpointerenter="/);
});

test('script, data and file links remain plain text in imported notes', () => {
  for (const target of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,hello', 'file:///C:/secret', 'vbscript:msgbox(1)', 'java\tscript:alert(1)']) {
    assert.doesNotMatch(render(`[引用](${target})`), /<a /, target);
  }
});

test('only a source-bound reader gets local image markup and unsupported destinations remain readable', () => {
  const source = [
    '![标准 **图片**](map%20view.png)', '![[map view.png|另一种 & 说明]]',
    '![失效 <标记>](missing.png)', '![远端图](https://outside.invalid/image.png)', '![越界](../escape.png)',
    '`![行内例子](map%20view.png)`', '```md', '![[map view.png|围栏例子]]', '```',
    '[通常链接](./map%20view.png) [裸目标](map.png) ![[附注.md]]',
  ].join('\r\n');
  const seen = [];
  const local = 'file:///c:/Notes/session/map%20view.png';
  const resolve = image => {
    seen.push(image);
    return image.target === 'map%20view.png' || image.target === 'map view.png'
      ? { path: 'session/map view.png', name: 'map view.png', url: local }
      : null;
  };
  assert.doesNotMatch(render(source, true), /fg-media-embedded-image/);
  assert.equal(render(source, false, resolve), render(source));
  assert.equal(seen.length, 0);
  const html = render(source, true, resolve);
  assert.equal((html.match(/<img /g) || []).length, 2);
  assert.ok(html.includes(`src="${local}" alt="标准 图片"`));
  assert.ok(html.includes(`src="${local}" alt="另一种 &amp; 说明"`));
  for (const alternative of ['失效 &lt;标记&gt;', '远端图', '越界']) {
    assert.ok(html.includes(`<span class="fg-media-image-fallback">${alternative}</span>`));
  }
  assert.match(html, /<code>!\[行内例子\]\(map%20view\.png\)<\/code>/);
  assert.match(html, /\[\[map view\.png\|围栏例子\]\]/);
  assert.match(html, /href="\.\/map%20view\.png"[^>]*>通常链接<\/a> \[裸目标\]\(map\.png\)/);
  assert.match(html, /!\[\[附注\.md\]\]/);
  assert.equal(seen.length, 5);
});

test('a failed local image is replaced by the same literal alternative text', () => {
  let onError, replacement;
  const content = {
    ownerDocument: { createElement: tag => ({ tag }) },
    addEventListener(type, listener, options) {
      assert.equal(type, 'error');
      assert.equal(options.capture, true);
      onError = listener;
    },
  };
  bindMediaMarkdownImages(content);
  const image = Object.assign(new ReaderImage(), {
    classList: { contains: name => name === 'fg-media-embedded-image' },
    alt: '本地 <图>', replaceWith: next => { replacement = next; },
  });
  onError({ target: image });
  assert.deepEqual(replacement, { tag: 'span', className: 'fg-media-image-fallback', textContent: '本地 <图>' });
});

test('only Vault readers mark standard note links as local reading actions', () => {
  const source = '[同目录](同名.md) [别处](../乙/同名.md#目标) [库根](/乙/同名.md) [缺失](./缺失.md)\n'
    + '[外链](https://example.test/reading.md) [本篇](#标题) [系统](file:///C:/some.md)';
  assert.doesNotMatch(render(source, true), /data-vault-markdown-link/);
  const html = render(source, true, undefined, true);
  assert.equal((html.match(/data-vault-markdown-link=/g) ?? []).length, 4);
  assert.match(html, /<a data-vault-markdown-link="%E5%90%8C%E5%90%8D.md" role="link" tabindex="0">同目录<\/a>/);
  assert.match(html, /<a data-vault-markdown-link="\.\.\/[^\"]+\.md#[^\"]+" role="link"/);
  assert.match(html, /<a href="https:\/\/example.test\/reading.md" target="_blank"/);
  assert.match(html, /<a href="#%E6%A0%87%E9%A2%98"/);
  assert.doesNotMatch(html, /href="file:/);
});

test('Markdown headings keep their levels through H6', () => {
  const html = render('#### 概念\r\n##### **介质** #####\r\n###### 各反射光、透射光的复振幅\r\n普通内容');
  assert.match(html, /<h4>概念<\/h4>/);
  assert.match(html, /<h5><strong>介质<\/strong><\/h5>/);
  assert.match(html, /<h6>各反射光、透射光的复振幅<\/h6>/);
  assert.match(html, /<p[^>]*>普通内容<\/p>/);
});

test('same-document reader fragments resolve visible headings without guessing ambiguous titles', () => {
  const headings = ['讲义', '实验 结论（复测）', 'Repeat heading', '重复章节', '重复章节'];
  assert.equal(markdownReaderAnchorIndex(encodeURIComponent(headings[1]), headings), 1);
  assert.equal(markdownReaderAnchorIndex('repeat-heading', headings), 2);
  assert.equal(markdownReaderAnchorIndex('重复章节', headings), -1);
  assert.equal(markdownReaderAnchorIndex('unknown', headings), -1);
  assert.equal(markdownReaderAnchorIndex('%E6%', headings), -1);
  assert.equal(markdownReaderAnchorIndex('', headings), -1);
});

test('Obsidian heading Wiki links use reader navigation while ordinary links and examples retain their syntax', () => {
  const heading = '实验 过程（复测）';
  const link = `[[#${heading}|前往 <说明>]]`;
  assert.doesNotMatch(render(link), /<a /);
  const html = render([link, '[[#未加别名]]', '[外链 [[#章节]]](https://example.test/reading)', '',
    '`[[#行内代码]]`', '', '```markdown', '[[#围栏代码]]', '```', '',
    '![[#嵌入]] [[#^block-id]] [[## 搜索]] [[另一篇#章节]] \\[[#已转义]] [^脚注]'].join('\n'), true);
  assert.match(html, new RegExp(`href="#${encodeURIComponent(heading)}"[^>]*>前往 &lt;说明&gt;<`));
  assert.match(html, />未加别名<\/a>/);
  assert.match(html, /<a href="https:\/\/example.test\/reading" target="_blank" rel="noopener noreferrer">外链 \[\[#章节\]\]<\/a>/);
  assert.match(html, /<code>\[\[#行内代码\]\]<\/code>/);
  assert.match(html, /<pre><code class="language-markdown">\[\[#围栏代码\]\]/);
  assert.match(html, /!\[\[#嵌入\]\] \[\[#\^block-id\]\] \[\[## 搜索\]\] \[\[另一篇#章节\]\] \[\[#已转义\]\] \[\^脚注\]/);
  assert.equal((html.match(/<a /g) || []).length, 3);
});

test('repeated reader footnotes share a number and preserve their own return links', () => {
  const input = ['初次[^测验]。再来[^测验]。缺失[^缺失]。', '', '`代码 [^测验]`', '',
    '```md', '[^测验]: 围栏中的例子。', '```', '', '[^测验]: **解释** $x^2$。'].join('\r\n');
  const html = render(input, true);
  assert.match(html, /href="#ns-reader-fn-1" id="ns-reader-fnref-1-1"[^>]*>\[1\]/);
  assert.match(html, /href="#ns-reader-fn-1" id="ns-reader-fnref-1-2"[^>]*>\[1\]/);
  assert.match(html, /id="ns-reader-fn-1"><sup>1\.<\/sup> <strong>解释<\/strong>/);
  assert.match(html, /<msup>/);
  assert.match(html, /href="#ns-reader-fnref-1-1"[^>]*>↩︎1<\/a>/);
  assert.match(html, /href="#ns-reader-fnref-1-2"[^>]*>↩︎2<\/a>/);
  assert.match(html, /缺失\[\^缺失\]/);
  assert.match(html, /<code>代码 \[\^测验\]<\/code>/);
  assert.match(html, /<pre><code[^>]*>\[\^测验\]: 围栏中的例子。/);
  assert.doesNotMatch(render(input), /ns-reader-fn/);
});

test('ambiguous and unsupported footnotes keep their source visible', () => {
  const html = render(['正文 [^重复] [^两行] [^缩进] ^[内联] \\[^转义]', '',
    '[^重复]: 第一处。', '[^重复]: 第二处。', '[^两行]: 第一行。', '  第二行。', '', '    [^缩进]: 代码。', '',
    '[^转义]: 未使用。'].join('\n'), true);
  assert.doesNotMatch(html, /ns-reader-fn/);
  assert.match(html, /正文 \[\^重复\] \[\^两行\] \[\^缩进\] \^\[内联\] \[\^转义\]/);
  assert.match(html, /\[\^重复\]: 第一处。/);
  assert.match(html, /\[\^重复\]: 第二处。/);
  assert.match(html, /\[\^两行\]: 第一行。<br>\n第二行。/);
  assert.match(html, /<pre><code>\[\^缩进\]: 代码。/);
  assert.match(html, /\[\^转义\]: 未使用。/);
});

test('reader history restores links in order across preview re-rendering and a shorter viewport', () => {
  const body = Object.assign(new ReaderElement(), { scrollTop: 420, clientHeight: 280, getBoundingClientRect: () => ({ top: 200 }) });
  let focused, click, available;
  const element = (textContent, position, href) => {
    const entry = Object.assign(new ReaderElement(), {
      textContent, getAttribute: () => href, hasAttribute: () => false, closest: () => entry,
      getBoundingClientRect: () => ({ top: 200 + position - body.scrollTop, height: 20 }),
      focus: () => { focused = entry; },
    });
    return entry;
  };
  const headings = [element('方法', 1000), element('结论', 2000)];
  let links = [element('去方法', 500, '#方法'), element('去结论', 1040, '#结论')];
  const content = Object.assign(new ReaderElement(), {
    parentElement: body,
    contains: target => headings.includes(target) || links.includes(target),
    querySelectorAll: selector => selector.startsWith('a') ? links : headings,
    addEventListener: (_type, listener) => { click = listener; },
  });
  const nav = bindMediaMarkdownNavigation(content, body, shown => { available = shown; });
  for (const target of links) click({ button: 0, target, preventDefault() {} });
  assert.equal(focused, headings[1]);
  assert.equal(body.scrollTop, 2000);
  assert.equal(available, true);
  assert.equal(nav.back(new ReaderElement()), false);

  content.parentElement = null;
  nav.refresh();
  assert.equal(available, false);
  assert.equal(nav.back(), false);
  links = [element('去方法', 500, '#方法'), element('去结论', 1040, '#结论')];
  content.parentElement = body;
  nav.refresh();
  assert.equal(available, true);
  assert.equal(nav.back(headings[1]), true);
  assert.equal(focused, links[1]);
  assert.equal(body.scrollTop, 1000);

  body.clientHeight = 70;
  assert.equal(nav.back(), true);
  assert.equal(focused, links[0]);
  assert.equal(body.scrollTop, 450);
  assert.equal(available, false);

  click({ button: 0, target: links[0], preventDefault() {} });
  nav.reset();
  assert.equal(available, false);
  assert.equal(nav.back(), false);
});

test('cross-note reading shares return history and discards an out-of-date read', async () => {
  const area = Object.assign(new ReaderElement(), { scrollTop: 420, clientHeight: 300, getBoundingClientRect: () => ({ top: 0 }) });
  let focused, current = '起点', available, unavailable = 0, read, active = true;
  const handler = new Map();
  const element = (text, position, tagName, attributes = {}) => Object.assign(new ReaderElement(), {
    textContent: text, tagName,
    getAttribute: name => attributes[name] ?? null,
    hasAttribute: name => name in attributes,
    closest() { return this; },
    getBoundingClientRect: () => ({ top: position - area.scrollTop, height: 20 }),
    focus() { focused = this; },
  });
  const origin = element('打开下一篇', 500, 'A', { 'data-vault-markdown-link': '../乙/同名.md#目标' });
  const target = element('目标', 900, 'H2');
  const inner = element('到末尾', 970, 'A', { href: '#末尾' });
  const end = element('末尾', 1200, 'H2');
  const content = Object.assign(new ReaderElement(), {
    childNodes: [origin], parentElement: area,
    addEventListener: (name, listener) => handler.set(name, listener),
    contains(node) { return this.childNodes.includes(node); },
    querySelectorAll(selector) { return this.childNodes.filter(item => selector.startsWith('a') ? item.tagName === 'A' : item.tagName === 'H2'); },
    replaceChildren(...nodes) { this.childNodes = nodes; },
  });
  const targetPage = {
    content: { childNodes: [target, inner, end], querySelectorAll: () => [target, end] }, fragment: '目标',
    enter() { current = '目标篇'; return () => { current = '起点'; }; },
  };
  const nav = bindMediaMarkdownNavigation(content, area, shown => { available = shown; }, {
    isCurrent: () => active, open: async () => read(), onUnavailable: () => { unavailable++; },
  });
  const invoke = (type, node, input = {}) => handler.get(type)({ target: node, button: 0, preventDefault() {}, stopPropagation() {}, ...input });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  read = () => targetPage;
  invoke('keydown', origin, { key: 'Enter' });
  await settle();
  assert.equal(current, '目标篇');
  assert.equal(area.scrollTop, 900);
  assert.equal(focused, target);
  invoke('click', inner);
  assert.equal(focused, end);
  assert.equal(nav.back(), true);
  assert.equal(focused, inner);
  assert.equal(nav.back(), true);
  assert.equal(current, '起点');
  assert.equal(area.scrollTop, 420);
  assert.equal(focused, origin);
  assert.equal(available, false);

  read = () => ({ ...targetPage, fragment: '不存在' });
  invoke('click', origin);
  await settle();
  assert.equal(unavailable, 1);
  assert.deepEqual(content.childNodes, [origin]);

  let finish;
  read = () => new Promise(resolve => { finish = resolve; });
  invoke('click', origin);
  nav.cancelPending();
  active = false;
  finish(targetPage);
  await settle();
  assert.equal(current, '起点');
  assert.equal(unavailable, 1);
  assert.equal(available, false);
});

test('a canvas title renders inline formulas alongside literal text and preserves plain currency labels', () => {
  const html = renderTitle(String.raw`斜率 <a> $\frac{dy}{dx}$ 与 $x^2$ & 误差`);
  assert.match(html, /^斜率 &lt;a&gt; /);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msup>/);
  assert.match(html, / &amp; 误差$/);
  assert.doesNotMatch(html, /<a>|katex-display/);
  assert.equal(renderTitle('预算 $20'), undefined);
  assert.equal(renderTitle(String.raw`文字 \$x^2\$`), undefined);
});

test('a canvas title keeps malformed TeX as literal text alongside valid formulas', () => {
  assert.equal(renderTitle(String.raw`斜率 $\frac{d}{x$`), undefined);
  const html = renderTitle(String.raw`$\frac{d}{x$ 与 $x^2$ 和 $\notACommand$`);
  assert.ok(html.startsWith(String.raw`$\frac{d}{x$ 与 `));
  assert.match(html, /<msup>/);
  assert.ok(html.endsWith(String.raw` 和 $\notACommand$`));
});

test('inline and display math render through KaTeX without letting Markdown rewrite TeX', () => {
  const markdown = ['# 方程 $x_1$', String.raw`斜率 $\frac{dy}{dx}$`, '$$', String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`, '$$'].join('\r\n');
  const expressions = findMarkdownMath(markdown);
  assert.deepEqual(expressions.map(({ formula, displayMode }) => [formula, displayMode]), [
    ['x_1', false], [String.raw`\frac{dy}{dx}`, false], [String.raw`\int_0^1 x^2\,dx = \frac{1}{3}`, true],
  ]);
  assert.equal(markdown.slice(expressions[0].from, expressions[0].to), '$x_1$');
  const html = render(markdown);
  assert.match(html, /<h1[^>]*>方程 <span class="katex">/);
  assert.match(html, /<span class="katex-display">/);
  assert.match(html, /<annotation encoding="application\/x-tex">\\frac\{dy\}\{dx\}<\/annotation>/);
});

test('currency, escaped dollars and code remain ordinary Markdown', () => {
  const markdown = [
    String.raw`价格为 $5 或 $7，也可写为 \$9。`,
    '`$notMath$` 和 [原文](https://example.test/$query$)',
    '```js',
    '$stillNotMath$ < 1',
    '```',
    '    $indentedCode$',
    '最后写 $x+1$，未配对的 $number 保留。',
  ].join('\n');
  assert.deepEqual(findMarkdownMath(markdown).map(math => math.formula), ['x+1']);
  const html = render(markdown);
  assert.match(html, /价格为 \$5 或 \$7，也可写为 \$9。/);
  assert.match(html, /<code[^>]*>\$notMath\$<\/code>/);
  assert.match(html, /<pre><code[^>]*>\$stillNotMath\$ &lt; 1\n<\/code><\/pre>/);
  assert.match(html, /href="https:\/\/example\.test\/\$query\$"/);
  assert.equal((html.match(/class="katex"/g) || []).length, 1);
});

test('a currency amount before Chinese prose leaves the next complete formula intact', () => {
  const markdown = [
    '纯金额预算 $20，保留收据。',
    '混排材料 $20，令$x^2$ 作为速度。',
    '材料 $20.50（含税），设$v_0$ 为初始速度。',
    '空格对照 $20，令 $z^2$ 作为速度。',
    String.raw`普通公式 $2$、$20x$、$2\pi$ 继续渲染。`,
    '没有下一段公式时保留已有的 `$2，甲$` 与 $2，甲$。',
  ].join('\r\n');
  const expressions = findMarkdownMath(markdown);
  assert.deepEqual(expressions.map(({ formula }) => formula), ['x^2', 'v_0', 'z^2', '2', '20x', String.raw`2\pi`, '2，甲']);
  assert.equal(markdown.slice(expressions[0].from, expressions[0].to), '$x^2$');
  const html = render(markdown);
  assert.match(html, /混排材料 \$20，令<span class="katex"/);
  assert.match(html, /材料 \$20\.50（含税），设<span class="katex"/);
  assert.match(html, /纯金额预算 \$20，保留收据。/);
});

test('inline math errors stay visible and untrusted TeX cannot create a link', () => {
  const html = render(String.raw`$\badcommand{$` + '\n' + String.raw`$\href{javascript:alert(1)}{hello}$`);
  assert.match(html, /class="katex-error"/);
  assert.doesNotMatch(html, /<a |href="javascript:/);
});

test('the reader renders blockquotes, tables and paragraphs while preserving TeX in link attributes', () => {
  const html = render([
    '先看下表。', '', '> 记下 $x$。', '', '| 条目 | 数量 |', '| --- | ---: |', '| 手记 | 2 |', '',
    '[结果][ref]', '', '[ref]: https://example.test/notes "记录 $x$"',
  ].join('\n'));
  assert.match(html, /<p>先看下表。<\/p>/);
  assert.match(html, /<blockquote>\s*<p>记下 .*class="katex"/);
  assert.match(html, /<div class="fg-media-markdown-table"><table>/);
  assert.match(html, /<td>手记<\/td>/);
  assert.match(html, /title="记录 \$x\$"/);
  assert.equal((html.match(/class="katex"/g) || []).length, 1);
  assert.doesNotMatch(html, /\ue000/);
});
