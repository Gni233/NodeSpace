import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/workbench-search.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source.replace(/^import.*$/gm, '').replace(/^export /gm, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
});
const loadSearch = new Function('document', 'HTMLElement', 'matchMedia', 'setTimeout', 'clearTimeout',
  outputText + '\nreturn createWorkbenchSearch;');

const matchingQuery = '同名节点';
const result = file => ({ file, label: matchingQuery, nodeId: 'same-id' });
const original = Array.from({ length: 10 }, (_, index) => result(`目录/${index}.json`));
const earlier = Array.from({ length: 4 }, (_, index) => result(`前面的文件/${index}.json`));
const rowHeight = 50;
const viewportHeight = 200;

function fixture() {
  const document = { activeElement: null };
  class Element {
    children = [];
    attributes = new Map();
    listeners = new Map();
    slots = new Map();
    dataset = {};
    classList = { toggle() {}, remove() {} };
    clientTop = 1;
    clientHeight = viewportHeight;
    position = 0;
    value = '';
    open = false;

    querySelector(selector) {
      if (!this.slots.has(selector)) this.slots.set(selector, new Element());
      return this.slots.get(selector);
    }
    querySelectorAll() { return []; }
    append(...children) {
      this.children.push(...children);
      for (const child of children) child.parent = this;
    }
    replaceChildren(fragment) { this.children = []; this.append(...(fragment?.children ?? [])); }
    get scrollTop() { return this.position; }
    set scrollTop(top) { this.position = Math.max(0, Math.min(top, this.children.length * rowHeight - viewportHeight)); }
    getBoundingClientRect() {
      if (!this.parent) return { top: 100, height: viewportHeight };
      const { parent } = this;
      return { top: 100 + parent.clientTop + parent.children.indexOf(this) * rowHeight - parent.scrollTop, height: rowHeight };
    }
    scrollIntoView() {
      const { parent } = this;
      const top = parent.children.indexOf(this) * rowHeight;
      parent.scrollTop = Math.max(top + rowHeight - viewportHeight, Math.min(parent.scrollTop, top));
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    addEventListener(name, callback) { this.listeners.set(name, callback); }
    emit(name, values = {}) { this.listeners.get(name)?.({ preventDefault() {}, ...values }); }
    focus() { document.activeElement = this; }
    contains(value) { return value === this; }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  document.createElement = () => new Element();
  document.createDocumentFragment = () => new Element();
  const tasks = new Set();
  const schedule = callback => { tasks.add(callback); return callback; };
  const create = loadSearch(document, Element, () => ({ matches: false }), schedule, callback => tasks.delete(callback));
  let notify;
  const index = {
    rows: original,
    indexing: false,
    subscribe(callback) { notify = callback; return () => { notify = undefined; }; },
    search(query) {
      const results = query === matchingQuery ? this.rows : [];
      return { results, total: results.length };
    },
  };
  const opened = [];
  const search = create(async row => { opened.push(row); search.close(); }, new Element());
  const input = search.element.querySelector('input');
  const list = search.element.querySelector('[role=listbox]');
  const selected = () => list.children.find(child => child.attributes.get('aria-selected') === 'true');
  const flush = () => { for (const task of tasks) { tasks.delete(task); task(); } };
  const query = value => { input.value = value; input.emit('input'); flush(); };
  const key = value => input.emit('keydown', { key: value });
  search.open(index);
  query(matchingQuery);
  for (let index = 1; index < original.length; index++) key('ArrowDown');
  return { search, input, list, index, key, query, opened, selected, document,
    update: () => { notify?.(); flush(); }, selectedPath: () => selected()?.children[1].title };
}

test('returning to a visible result keeps the same file and vertical position after new matches arrive above it', () => {
  const f = fixture();
  const top = f.selected().getBoundingClientRect().top;
  const scroll = f.list.scrollTop;
  f.key('Enter');
  assert.deepEqual(f.opened, [original.at(-1)]);
  f.index.rows = [...earlier, ...original];
  f.search.open(f.index, { returning: true });
  assert.equal(f.document.activeElement, f.input);
  assert.equal(f.input.value, matchingQuery);
  assert.equal(f.selectedPath(), original.at(-1).file);
  assert.equal(f.selected().getBoundingClientRect().top, top);
  assert.equal(f.list.scrollTop, scroll + earlier.length * rowHeight);
  f.key('ArrowUp');
  assert.equal(f.selectedPath(), original.at(-2).file);
  f.key('Enter');
  assert.deepEqual(f.opened, [original.at(-1), original.at(-2)]);
});

test('keeps manual scrolling away from selection and resets the keyboard target on a new query', () => {
  const f = fixture();
  f.list.scrollTop = 75;
  f.index.rows = [...earlier, ...original];
  f.update();
  assert.equal(f.selectedPath(), original.at(-1).file);
  assert.equal(f.list.scrollTop, 75);
  f.search.close();
  f.search.open(f.index, { returning: true });
  assert.equal(f.list.scrollTop, 75);
  f.query('没有匹配的词');
  assert.equal(f.selected(), undefined);
  assert.equal(f.input.attributes.has('aria-activedescendant'), false);
  f.key('Enter');
  assert.deepEqual(f.opened, []);
  assert.equal(f.search.element.open, true);
  f.query(matchingQuery);
  assert.equal(f.list.scrollTop, 0);
  assert.equal(f.selectedPath(), earlier[0].file);
});

test('restores a selected result when it arrives in a later indexing batch', () => {
  const f = fixture();
  const top = f.selected().getBoundingClientRect().top;
  f.key('Enter');
  f.index.indexing = true;
  f.index.rows = earlier;
  f.search.open(f.index, { returning: true });
  f.index.rows = [...earlier, ...original];
  f.index.indexing = false;
  f.update();
  assert.equal(f.selectedPath(), original.at(-1).file);
  assert.equal(f.selected().getBoundingClientRect().top, top);
});
