import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = ts.createSourceFile('ui-edit.ts', await readFile(new URL('../src/ui-edit.ts', import.meta.url), 'utf8'), ts.ScriptTarget.ES2022, true);
function actual(name, context) {
  let expression;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) expression = node.initializer;
    if (!expression) ts.forEachChild(node, visit);
  };
  visit(source);
  const code = ts.transpileModule(`const handler = ${expression.getText(source)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function('context', `with(context) { ${code}; return handler; }`)(context);
}

test('a hidden scrolled editor reopens at its new content while refreshing the same item preserves reading position', () => {
  let scroll = 240;
  const panel = {
    style: { display: 'none' }, setAttribute() {}, querySelectorAll: () => [],
    // A display:none element has no scrolling box. Browsers ignore writes to
    // scrollTop until that box is rendered again.
    get scrollTop() { return this.style.display === 'none' ? 0 : scroll; },
    set scrollTop(value) { if (this.style.display !== 'none') scroll = value; },
  };
  const section = () => ({ style: {} }), graph = {}, item = {};
  const reveal = [];
  const context = {
    editPanel: panel, _cleanedUp: false, resetScrollOnShow: false,
    ctx: { graph, canMutate: () => true }, displayedGraph: null, displayedItem: null,
    inspectorTitle: {}, document: { activeElement: null },
    radModeSelect: {}, groupDelBtn: {}, isStructureNode: () => false, isStructureCollection: () => false,
    nodeEdit: section(), edgeEdit: section(), groupEdit: section(), titleBar: section(),
    resizeHandle: section(), collapsedHandle: section(), readNoteBtn: { hidden: true }, collapsed: false, compactSelection: false,
    getSelNode: () => 'a', getSelEdge: () => null, getSelGroup: () => null,
    revealCoordinator: { request() { reveal.push('request'); }, cancel() { reveal.push('cancel'); } },
  };
  const sectionFor = actual('showSection', context), show = actual('showPanel', context);
  sectionFor('node', item);
  assert.equal(scroll, 240, 'hidden scroll writes cannot reset the retained reading position');
  context.displayedGraph = graph; context.displayedItem = item;
  show();
  assert.equal(panel.scrollTop, 0, 'the new item starts with its name and content visible');
  panel.scrollTop = 140;
  sectionFor('node', item); show();
  assert.equal(panel.scrollTop, 140, 'refreshing the same item does not interrupt reading');
  panel.style.display = 'none';
  context.displayedGraph = null; context.displayedItem = null;
  sectionFor('edge', {}); show();
  assert.equal(panel.scrollTop, 0, 'changing section also resets after the hidden panel is rendered');
  context.compactSelection = true;
  show();
  assert.equal(context.nodeEdit.style.display, 'none');
  assert.equal(context.collapsedHandle.style.display, 'flex');
  assert.equal(context.readNoteBtn.hidden, true);
  context.ctx.openNodeNote = () => {};
  context.displayedItem = { note: '一段正文' };
  show();
  assert.equal(context.readNoteBtn.hidden, false);
  assert.equal(reveal.at(-1), 'cancel', 'a compact selection leaves the camera alone');
  context.compactSelection = false;
  show();
  assert.equal(context.nodeEdit.style.display, 'flex');
  assert.equal(context.titleBar.style.display, 'flex');
  assert.equal(reveal.at(-1), 'request');
});

test('touch selection in a narrow landscape pane uses the compact inspector', () => {
  let touchToolbar = true;
  let canvasWidth = 458;
  const context = {
    window: { innerWidth: 922 },
    document: { documentElement: { classList: { contains: name => name === 'has-mobile-toolbar' && touchToolbar } } },
    ctx: { getCanvasWidth: () => canvasWidth },
  };
  const prefersCompact = actual('prefersCompactSelection', context);
  assert.equal(prefersCompact(), true);
  canvasWidth = 620;
  assert.equal(prefersCompact(), false);
  canvasWidth = 0;
  assert.equal(prefersCompact(), false, 'an unmounted canvas supplies no width');
  context.window.innerWidth = 394;
  assert.equal(prefersCompact(), true, 'a portrait viewport already fits the compact mobile layout');
  touchToolbar = false;
  canvasWidth = 458;
  assert.equal(prefersCompact(), false, 'a narrow desktop window keeps the regular inspector');
});
