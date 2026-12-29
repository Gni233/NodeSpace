import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync, transformSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../src/edge-evidence.ts', import.meta.url))],
  platform: 'node', bundle: true, format: 'esm', write: false,
});
const { captureEvidenceLine, findEvidenceReference, resolveEvidenceLine } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const reference = (path, text, from) => ({
  provider: 'vault', version: 1, kind: 'markdown', path, displayLabel: text, excerptVault: 'scope',
  excerpt: { text, from, line: 2 },
});
const pair = [reference('课程/照度.md', '增加照度', 14), reference('随记/照度.md', '复测一致', 26)];
const line = (label, evidence = []) => ({ source: 'lamp', target: 'reading', label, evidence });

test('returning to evidence follows the renamed relation through reordered parallel edges', () => {
  const original = line('支持', pair), sibling = line('不同条件', [pair[0]]);
  const departure = captureEvidenceLine([original, sibling], original, pair);
  original.label = '改了说明';
  assert.equal(resolveEvidenceLine([sibling, original], departure), original);

  const changed = structuredClone(original);
  changed.source = { id: 'lamp' };
  changed.evidence[0].sourceLocation = { path: '新目录/照度.md', excerpt: { text: pair[0].excerpt.text, from: 46, line: 5 } };
  assert.equal(resolveEvidenceLine([structuredClone(sibling), changed], departure), changed);
  assert.equal(findEvidenceReference(changed, pair[0]), changed.evidence[0]);
});

test('a removed, rewired, or ambiguous relation cannot redirect evidence return to a sibling', () => {
  const original = line('同名', pair), sibling = line('同名', [pair[0]]);
  const departure = captureEvidenceLine([original, sibling], original, pair);
  const impostor = line('同名', pair);
  assert.equal(resolveEvidenceLine([structuredClone(sibling)], departure), undefined);
  assert.equal(resolveEvidenceLine([structuredClone(original), impostor], departure), undefined);
  assert.equal(resolveEvidenceLine([{ ...original, source: 'sun' }], departure), undefined);
  assert.equal(resolveEvidenceLine([{ ...original, _dyingAt: 1 }], departure), undefined);
  const duplicateAtDeparture = captureEvidenceLine([original, impostor], original, pair);
  assert.equal(resolveEvidenceLine([structuredClone(original)], duplicateAtDeparture), undefined);
});

test('a unique relation id stays bound even when its original evidence has changed', () => {
  const original = { ...line('支持', pair), id: 'measurement' };
  const parallel = { ...line('不同条件', pair), id: 'revision' };
  const departure = captureEvidenceLine([original, parallel], original, pair);
  const changed = { ...original, evidence: [pair[1]], label: '改了说明' };
  assert.equal(resolveEvidenceLine([parallel, changed], departure), changed);
  assert.equal(resolveEvidenceLine([parallel, { ...changed, target: 'elsewhere' }], departure), undefined);
  assert.equal(resolveEvidenceLine([changed, structuredClone(changed)], departure), undefined);
});

test('only explicitly dismissing the evidence list returns focus to its owning canvas', async () => {
  const source = await readFile(new URL('../src/edge-evidence-dialog.ts', import.meta.url), 'utf8');
  const code = transformSync(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), { loader: 'ts' }).code;
  class Element extends EventTarget {
    children = [];
    slots = new Map();
    open = false;
    classList = { toggle() {} };
    setAttribute() {}
    focus() {}
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    querySelector(selector) { return this.slots.get(selector); }
    button() { return this.children.find(child => child.onclick); }
    showModal() { this.open = true; }
    close() { this.open = false; }
    click() { this.onclick?.(); }
  }
  const dialog = new Element(), close = new Element(), picker = new Element(), excerpts = new Element(), compareBar = new Element();
  const compare = new Element();
  dialog.slots = new Map([
    ['h2', new Element()], ['.ns-edge-evidence-target', new Element()], ['button', close],
    ['.ns-edge-evidence-picker', picker], ['.ns-edge-evidence-excerpts', excerpts], ['.ns-edge-evidence-compare', compareBar],
  ]);
  picker.slots = new Map([['input', new Element()], ['ul', new Element()], ['[role="status"]', new Element()]]);
  compareBar.slots = new Map([['p', new Element()], ['button', compare]]);
  const document = { createElement: tag => tag === 'dialog' ? dialog : new Element(), createDocumentFragment: () => new Element() };
  const create = new Function('document', 'normalizeSearchText', 'edgeEvidenceLocation', 'renderMediaMarkdown',
    `${code}\nreturn createEdgeEvidenceDialog;`)(document, String, value => value, String);
  const viewer = create(new Element());
  const events = [];
  const review = {
    canOpen: () => true,
    onDismiss() { assert.equal(dialog.open, false); events.push('dismiss'); },
    open(value) { assert.equal(value, pair[0]); events.push('open'); },
    async compare(values) { assert.deepEqual(values, pair); events.push('compare'); },
  };
  const footer = index => excerpts.children[index].children.at(-1);
  const show = () => viewer.show('关系', pair, review);

  show();
  close.click();
  show();
  const cancel = new Event('cancel', { cancelable: true });
  dialog.dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented, true);
  assert.deepEqual(events, ['dismiss', 'dismiss']);

  show();
  footer(0).button().click();
  show();
  footer(0).children[1].click();
  footer(1).children[1].click();
  await compare.onclick();
  show();
  const picked = viewer.pick('关系', []);
  close.click();
  assert.equal(await picked, null);
  assert.deepEqual(events, ['dismiss', 'dismiss', 'open', 'compare']);
});
