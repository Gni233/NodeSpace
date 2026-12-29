import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { nodeRadiusModuleUrl } from './helpers/node-radius-module.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('../src/ui-edit.ts', import.meta.url), 'utf8');
const file = ts.createSourceFile('ui-edit.ts', source, ts.ScriptTarget.ES2022, true);
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const url = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const declarations = file.statements.filter(node => ts.isFunctionDeclaration(node)
  && ['createNodeTextEditor', 'bindNodeTextInput'].includes(node.name?.text)).map(node => node.getText(file));
const { createNodeTextEditor, bindNodeTextInput } = await import(url(compile(declarations.join('\n'))));
const undoSource = (await readFile(new URL('../src/undo-redo.ts', import.meta.url), 'utf8'))
  .replace("'./toast'", `'${url('export const showToast = () => {};')}'`);
const { UndoManager } = await import(url(compile(undoSource)));
const { getConfiguredNodeRadius } = await import(nodeRadiusModuleUrl);
const { setGraphColorOverride } = await import(url(compile(await readFile(new URL('../src/utils/color.ts', import.meta.url), 'utf8'))));
const { MIN_NODE_NOTE_PREVIEW_HEIGHT, NODE_NOTE_PREVIEW_INSET } = await import(url(compile(
  await readFile(new URL('../src/node-note-preview-geometry.ts', import.meta.url), 'utf8'),
)));

class TextInput extends EventTarget {
  value = '';
  blurs = 0;
  focus() { this.dispatchEvent(new Event('focus')); }
  blur() { this.blurs++; this.dispatchEvent(new Event('blur')); }
  send(type, properties = {}) {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, properties);
    this.dispatchEvent(event);
    return event;
  }
  type(value) { this.value = value; this.send('input'); }
}

async function inlineTitleFixture() {
  const source = (await readFile(new URL('../src/inline-node-title.ts', import.meta.url), 'utf8'))
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const bounds = { left: 0, top: 0, right: 390, bottom: 640 };
  const input = Object.assign(new TextInput(), { style: {}, setAttribute() {}, setSelectionRange() {} });
  const host = Object.assign(new EventTarget(), { append() {}, getBoundingClientRect: () => bounds });
  const tasks = [];
  const document = { createElement: () => input };
  const editor = new Function('document', 'window', 'Z_TOOLTIP', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout',
    `${compile(source)}\nreturn createInlineNodeTitleEditor;`)(document, { innerWidth: 390, innerHeight: 640 }, 70,
    () => 1, () => {}, callback => tasks.push(callback))(host);
  const commits = [];
  const label = String.raw`斜率 $\frac{dy}{dx}$`;
  assert.equal(editor.begin({ label, selectContents: false, fontFamily: 'sans-serif', restoreTitle() {},
    anchor: () => ({ x: 90, y: 160, width: 130, height: 24, fontSize: 18, startAligned: false, canvas: bounds }),
    commit: value => commits.push(value) }), true);
  return { editor, host, input, commits, label, tasks };
}

test('an inline title ending composition during blur saves only the previously confirmed text', async () => {
  const { editor, host, input, commits, label } = await inlineTitleFixture();
  const confirmed = `${label} 已确认`;
  input.value = confirmed;
  input.send('input');
  input.send('compositionstart');
  input.value = `${confirmed}weiquerending`;
  input.send('input', { isComposing: true });
  const key = input.send('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  assert.equal(key.defaultPrevented, false);
  assert.equal(editor.isActive(), true);
  assert.deepEqual(commits, []);

  host.dispatchEvent(new Event('pointerdown'));
  input.send('compositionend', { data: 'weiquerending' });
  input.blur();
  assert.deepEqual(commits, [confirmed]);
  assert.equal(editor.isActive(), false);
});

test('a separately confirmed composition survives the immediately following click or keyboard action', async () => {
  for (const next of ['pointer', 'tab', 'task', 'Enter', 'Escape']) {
    const { editor, host, input, commits, label, tasks } = await inlineTitleFixture();
    input.send('compositionstart');
    const confirmed = `${label} 中文`;
    input.value = confirmed;
    input.send('compositionend', { data: '中文' });
    if (next === 'pointer') host.dispatchEvent(new Event('pointerdown'));
    else if (next === 'task') tasks.shift()();
    else input.send('keydown', { key: next === 'tab' ? 'Tab' : next });
    input.blur();
    assert.deepEqual(commits, next === 'Escape' ? [] : [confirmed], next);
    assert.equal(editor.isActive(), false);
  }
});

test('an inline relation saves confirmed text on focus changes and preserves clear and cancel', async () => {
  const [title, caption] = await Promise.all(['inline-node-title.ts', 'inline-edge-caption.ts'].map(async name =>
    (await readFile(new URL(`../src/${name}`, import.meta.url), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '')));
  const bounds = { left: 0, top: 0, right: 390, bottom: 640 };
  class Element extends TextInput {
    children = [];
    style = {};
    scrollHeight = 22;
    append(...children) { this.children.push(...children); }
    classList = { add() {} };
    getContext() { return { measureText: text => ({ width: text.length * 16 }) }; }
    getBoundingClientRect() { return bounds; }
    setAttribute() {}
    setSelectionRange() {}
  }
  const host = new Element();
  const document = { createElement: () => new Element(), createElementNS: () => new Element() };
  const create = new Function('document', 'window', 'Z_TOOLTIP', 'placeEdgeCaption', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout',
    `${compile(`${title}\n${caption}`)}\nreturn createInlineEdgeCaptionEditor;`)(document, { innerWidth: 390, innerHeight: 640 }, 70,
    () => ({ left: 80, top: 160 }), () => 1, () => {}, () => {});
  const editor = create(host);
  const [, input] = host.children;
  const values = [], focus = [];
  const session = value => ({ value, progress: 0.5, anchor: () => ({ canvas: bounds, samples: [], font: 'sans-serif', fontSize: 16 }),
    end: text => values.push(text), focusCanvas: () => focus.push(true) });
  assert.equal(editor.begin(session('校准')), true);
  input.value = '校准 已确认';
  input.send('compositionstart');
  input.value += 'weiqueren';
  input.send('compositionend', { data: 'weiqueren' });
  input.blur();
  assert.deepEqual(values, ['校准 已确认']);

  editor.begin(session('校准 已确认'));
  input.send('compositionstart');
  input.value += ' 立即确认';
  input.send('compositionend', { data: '立即确认' });
  host.send('pointerdown');
  editor.finish(true);
  assert.deepEqual(values, ['校准 已确认', '校准 已确认 立即确认']);

  editor.begin(session('校准'));
  input.value = '';
  input.send('keydown', { key: 'Enter' });
  editor.begin(session('校准'));
  input.value = '放弃';
  input.send('keydown', { key: 'Escape' });
  assert.deepEqual(values, ['校准 已确认', '校准 已确认 立即确认', '', undefined]);
  assert.deepEqual(focus, [true, true]);
});

function fixture() {
  const graph = { nodes: [{ id: 'a', label: '阳光', note: '', headingLevel: 6 }, { id: 'b', label: '晚风' }], edges: [], groups: [] };
  const state = { graph, selected: graph.nodes[0], mutable: true, updates: [] };
  const history = new UndoManager();
  const editor = createNodeTextEditor({
    getGraph: () => state.graph,
    getSelectedNode: () => state.selected,
    canMutate: () => state.mutable,
    saveUndo: () => history.pushSnapshot(state.graph),
    onChange: (node, field) => state.updates.push([node.id, field]),
  });
  const name = new TextInput(), note = new TextInput();
  bindNodeTextInput(name, 'label', editor);
  bindNodeTextInput(note, 'note', editor);
  return { state, graph, history, editor, name, note };
}

async function notePreviewFixture() {
  const previewSource = (await readFile(new URL('../src/node-note-preview.ts', import.meta.url), 'utf8'))
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  class Element extends TextInput {
    children = [];
    style = { setProperty() {} };
    firstChild = {};
    scrollTop = 0;
    scrollHeight = 320;
    clientHeight = 120;
    offsetHeight = 56;
    offsetWidth = 120;
    classList = new Set();
    append(...children) { this.children.push(...children); }
    getBoundingClientRect() { return { left: 0, top: 0, right: 360, bottom: 420 }; }
    setAttribute() {}
    setSelectionRange(start, end) { this.selection = [start, end]; }
  }
  const host = new Element();
  const document = { createElement() { const element = new Element(); element.classList.remove = key => element.classList.delete(key); element.classList.toggle = () => {}; return element; } };
  const create = new Function('document', 'bindNodeTextInput', 'Z_TOOLTIP',
    'MIN_NODE_NOTE_PREVIEW_HEIGHT', 'NODE_NOTE_PREVIEW_INSET', `${compile(previewSource)}\nreturn createNodeNotePreview;`)(
    document, bindNodeTextInput, 70, MIN_NODE_NOTE_PREVIEW_HEIGHT, NODE_NOTE_PREVIEW_INSET,
  );
  const note = create(host);
  return { host, document, note };
}

test('completing a node note from its touch control flushes the draft and blurs the text field', async () => {
  const { host, note } = await notePreviewFixture();
  const commits = [];
  assert.equal(note.show('便签', '原文', 150, 180, 8, host.getBoundingClientRect(), () => ({ note: '原文', commit: draft => commits.push(draft) })), true);
  assert.equal(note.edit(), true);
  const [surface] = host.children;
  const [, , input, done] = surface.children;
  assert.equal(surface.classList.has('is-editing'), true);
  assert.equal(done.hidden, false);
  input.type('  新增内容\n');
  assert.equal(done.send('pointerdown').defaultPrevented, true);
  done.onclick();
  assert.equal(input.blurs, 1);
  assert.deepEqual(commits, ['  新增内容\n']);
  assert.equal(surface.classList.has('is-editing'), false);
  assert.equal(done.hidden, true);
});

test('an explicit note reader edits at the tapped offset and keeps its reading position after saving', async () => {
  const { host, document, note } = await notePreviewFixture();
  const [surface] = host.children;
  const [, excerpt, input, done, close] = surface.children;
  let value = '首段\n读到这里\n最后一段';
  const editor = () => ({ note: value, commit: draft => { value = draft; } });
  const reader = { halfHeight: 8, dismiss() { assert.fail('Editing should return to the open reader'); } };
  const show = () => note.show('便签', value, 150, 180, 8, host.getBoundingClientRect(), editor, reader);
  assert.equal(show(), true);
  excerpt.scrollTop = 66;
  document.caretPositionFromPoint = () => ({ offsetNode: excerpt.firstChild, offset: 5 });
  assert.equal(excerpt.onclick({ detail: 1, clientX: 160, clientY: 210 }), true);
  assert.deepEqual(input.selection, [5, 5]);
  assert.ok(input.scrollTop > 0);
  input.type('首段\n读到这里（补记）\n最后一段');
  done.onclick();
  assert.equal(surface.hidden, false);
  assert.equal(close.hidden, false);
  assert.equal(excerpt.scrollTop, 66);
  assert.equal(show(), true);
  assert.equal(excerpt.textContent, value);
  assert.equal(excerpt.scrollTop, 66);
});

test('a continuous note edit saves live and undoes atomically with exact whitespace', () => {
  const { graph, state, note, history } = fixture();
  note.focus();
  note.type('  窗边的光\n');
  note.type('  窗边的光\n\n  下午的雨  \n');
  note.type(note.value);
  assert.equal(graph.nodes[0].note, note.value);
  assert.equal(graph.nodes[0].color, undefined);
  assert.equal(state.updates.length, 2);
  note.blur();
  assert.equal(history.undo(graph), true);
  assert.equal(graph.nodes[0].note, '');
  assert.equal(history.canUndo(), false);
  assert.equal(history.redo(graph), true);
  assert.equal(graph.nodes[0].note, note.value);
});

test('IME candidate confirmation never finishes editing or saves partial phonetics', () => {
  for (const field of ['label', 'note']) {
    const { state, graph, name, note } = fixture();
    const input = field === 'label' ? name : note;
    const before = graph.nodes[0][field];
    input.focus();
    input.send('compositionstart');
    input.type('chuang');
    const confirming = input.send('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
    assert.equal(confirming.defaultPrevented, false);
    assert.equal(input.blurs, 0);
    assert.equal(graph.nodes[0][field], before);
    input.value = '窗边';
    input.send('compositionend');
    input.send('input'); // Browsers may emit a trailing input after compositionend.
    assert.equal(graph.nodes[0][field], '窗边');
    assert.equal(state.updates.length, 1);
    input.send('keydown', { key: 'Enter', keyCode: 229 });
    assert.equal(input.blurs, 0);
  }
});

test('a legacy multiline title survives focus changes until the displayed name is edited', () => {
  const { state, graph, name, history } = fixture();
  const original = '第一行\r\n第二行\n第三行';
  const displayed = '第一行第二行第三行';
  graph.nodes[0].label = original;
  name.value = displayed;
  name.focus();
  name.send('compositionstart');
  name.send('compositionend');
  name.send('keydown', { key: 'Enter' });
  name.focus();
  name.value = '界面重绘';
  name.blur();
  assert.equal(graph.nodes[0].label, original);
  assert.deepEqual(state.updates, []);
  assert.equal(history.canUndo(), false);

  name.value = displayed;
  name.focus();
  name.type(`${displayed}追加`);
  name.blur();
  assert.equal(graph.nodes[0].label, `${displayed}追加`);
  assert.deepEqual(state.updates, [['a', 'label']]);
  assert.equal(history.undo(graph), true);
  assert.equal(graph.nodes[0].label, original);
  assert.equal(history.canUndo(), false);
});

test('Enter creates note paragraphs; Ctrl or Command Enter finishes, and names finish with Enter', () => {
  for (const modifier of ['ctrlKey', 'metaKey']) {
    const { name, note } = fixture();
    note.focus();
    note.type('第一行');
    assert.equal(note.send('keydown', { key: 'Enter' }).defaultPrevented, false);
    assert.equal(note.blurs, 0);
    assert.equal(note.send('keydown', { key: 'Enter', [modifier]: true }).defaultPrevented, true);
    assert.equal(note.blurs, 1);
    name.focus();
    name.type('窗边');
    assert.equal(name.send('keydown', { key: 'Enter' }).defaultPrevented, true);
    assert.equal(name.blurs, 1);
  }
});

test('text sessions reject stale selections, graph switches, undo replacements and read-only changes', () => {
  for (const mode of ['selection', 'graph', 'undo', 'readonly', 'removed']) {
    const { state, graph, note, history } = fixture();
    note.focus();
    if (mode === 'selection') state.selected = graph.nodes[1];
    if (mode === 'graph') { state.graph = structuredClone(graph); state.selected = state.graph.nodes[0]; }
    if (mode === 'undo') { history.pushSnapshot(graph); history.undo(graph); state.selected = graph.nodes[0]; }
    if (mode === 'readonly') state.mutable = false;
    if (mode === 'removed') graph.nodes.shift();
    const before = structuredClone(graph), current = structuredClone(state.graph);
    note.type('不应写入新选择');
    note.blur();
    assert.deepEqual(graph, before, mode);
    assert.deepEqual(state.graph, current, mode);
    assert.deepEqual(state.updates, [], mode);
  }
});

test('moving to another field starts a separate undo step and read-only focus cannot begin', () => {
  const { state, graph, name, note, history } = fixture();
  name.focus(); name.type('窗边的光'); name.blur();
  note.focus(); note.type('下午的雨'); note.blur();
  history.undo(graph);
  assert.equal(graph.nodes[0].label, '窗边的光');
  assert.equal(graph.nodes[0].note, '');
  history.undo(graph);
  assert.equal(graph.nodes[0].label, '阳光');
  assert.equal(history.canUndo(), false);
  state.selected = graph.nodes[0]; state.mutable = false;
  name.focus(); name.type('只读'); name.blur();
  assert.equal(graph.nodes[0].label, '阳光');
  assert.equal(history.canUndo(), false);
});

function closure(name, context) {
  let initializer;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === name) initializer = node.initializer;
    if (!initializer) ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(initializer, name);
  return new Function('context', `with (context) { ${compile(`const handler = ${initializer.getText(file)};`)}\nreturn handler; }`)(context);
}

function formFixture() {
  const node = { id: 'a', label: '窗边', note: '正文\n', headingLevel: 6 };
  const context = {
    ctx: { graph: { nodes: [node], edges: [], groups: [] }, triggerSave() { context.saved++; }, draw() {}, syncGraphToOtherPanes() {} },
    getSelNode: () => context.selected, getSelEdge: () => null, getSelGroup: () => null,
    getSimulation: () => null, isStructureNode: () => false, getConfiguredNodeRadius, draw() {},
    selected: 'a', saved: 0, displayedGraph: null, displayedItem: null, propertyEdit: null,
    formBaseline: new Map(), touchedControls: new Set(), inheritedColorPickers: new Set(), setGraphColorOverride,
    nCol: { value: '#000000' }, nMediaType: { value: '' }, nMediaUrl: { value: '' },
    radModeSelect: { value: 'level' }, radLevelSlider: { value: '6' }, nRad: { value: '7' },
  };
  context.controlValue = closure('controlValue', context);
  context.changed = closure('changed', context);
  context.beginPropertyEdit = closure('beginPropertyEdit', context);
  context.savePropertyUndo = closure('savePropertyUndo', context);
  context.commitPickerColor = closure('commitPickerColor', context);
  context.rememberForm = closure('rememberForm', context);
  context.rememberForm(node, ['nCol', 'nMediaType', 'nMediaUrl', 'radModeSelect', 'radLevelSlider', 'nRad'].map(key => context[key]));
  context.saveCurrent = closure('saveCurrent', context);
  return { node, context };
}

test('attachment input reaches its exact node before an immediate selection switch', () => {
  const { node, context } = formFixture();
  const input = new TextInput();
  context.nMediaUrl = input;
  context.formBaseline.set(input, '');
  closure('bindAutoSave', context)(input);
  input.focus(); input.type('final-photo.png');
  context.selected = 'b';
  context.displayedItem = { id: 'b' };
  input.blur();
  assert.equal(node.mediaUrl, 'final-photo.png');
  assert.equal(context.displayedItem.mediaUrl, undefined);
});

test('leaving an untouched inspector preserves inherited theme colors and exact text', async () => {
  const { node, context } = formFixture();
  const before = structuredClone(node);
  await context.saveCurrent();
  assert.deepEqual(node, before);
  assert.equal(context.saved, 0);
  context.nMediaUrl.value = 'photo.png';
  context.nMediaType.value = 'image';
  await context.saveCurrent();
  assert.deepEqual(node, { ...before, mediaUrl: 'photo.png', mediaType: 'image' });
  assert.equal(node.color, undefined);
  assert.equal(node.radiusMode, undefined);
  assert.equal(context.saved, 1);
  await context.saveCurrent();
  assert.equal(context.saved, 1);
});

test('inspector form saves reject replaced nodes and do not overwrite text during composition', async () => {
  const { node, context } = formFixture();
  context.nName = { value: 'chuang' };
  context.nNote = { value: 'yu' };
  context.nCol.value = '#a8563e';
  await context.saveCurrent();
  assert.equal(node.label, '窗边');
  assert.equal(node.note, '正文\n');
  const replacement = { ...node, note: '另一个版本' };
  context.ctx.graph.nodes[0] = replacement;
  context.nMediaUrl.value = 'stale.png';
  await context.saveCurrent();
  assert.equal(replacement.mediaUrl, undefined);
  assert.equal(context.saved, 1);
});

test('property text composes safely and commits one undo step before switching selection', () => {
  const { node, context } = formFixture(), history = new UndoManager();
  context.ctx.saveUndo = () => history.pushSnapshot(context.ctx.graph);
  const input = new TextInput();
  context.nMediaUrl = input;
  context.formBaseline.set(input, '');
  closure('bindAutoSave', context)(input);
  input.focus();
  input.send('compositionstart'); input.type('wen');
  assert.equal(node.mediaUrl, undefined);
  input.value = '文档'; input.send('compositionend');
  input.type('文档.md'); input.send('change'); input.blur();
  assert.equal(node.mediaUrl, '文档.md');
  assert.equal(context.saved, 2);
  history.undo(context.ctx.graph);
  assert.equal(context.ctx.graph.nodes[0].mediaUrl, undefined);
  assert.equal(history.canUndo(), false);
});

test('late property events reject graph switches, replaced objects, new selection and readonly state', () => {
  for (const mode of ['graph', 'object', 'selection', 'readonly']) {
    const { node, context } = formFixture();
    const input = new TextInput();
    context.nMediaUrl = input; context.formBaseline.set(input, '');
    closure('bindAutoSave', context)(input);
    input.focus(); input.send('compositionstart'); input.type('pending');
    if (mode === 'graph') context.ctx.graph = structuredClone(context.ctx.graph);
    if (mode === 'object') context.ctx.graph.nodes[0] = { ...node };
    if (mode === 'selection') {
      context.selected = 'b'; context.displayedItem = { id: 'b' };
      context.ctx.graph.nodes.push(context.displayedItem);
    }
    if (mode === 'readonly') context.ctx.canMutate = () => false;
    input.value = '迟到.md'; input.send('compositionend'); input.send('change'); input.blur();
    assert.equal(context.saved, 0, mode);
    assert.equal(node.mediaUrl, undefined, mode);
    assert.ok(context.ctx.graph.nodes.every(node => node.mediaUrl === undefined), mode);
  }
});

test('a continuous custom-size edit is one undo step and keeps inherited colors', async () => {
  const { node, context } = formFixture(), history = new UndoManager();
  const before = structuredClone(context.ctx.graph);
  context.ctx.saveUndo = () => history.pushSnapshot(context.ctx.graph);
  context.beginPropertyEdit();
  context.radModeSelect.value = 'custom'; context.nRad.value = '24';
  await context.saveCurrent();
  context.nRad.value = '32'; await context.saveCurrent();
  assert.equal(node.radius, 32);
  assert.equal(node.radiusMode, 'custom');
  assert.equal(node.headingLevel, undefined);
  assert.equal(node.color, undefined);
  history.undo(context.ctx.graph);
  assert.deepEqual(context.ctx.graph, before);
  assert.equal(history.canUndo(), false);
  history.redo(context.ctx.graph);
  assert.equal(context.ctx.graph.nodes[0].radius, 32);
});

test('finishing a custom size normalizes invalid input within the inspector limits', () => {
  for (const [input, expected] of [['100', 45], ['-4', 5], ['', 9], ['NaN', 9]]) {
    const { node, context } = formFixture();
    context.radModeSelect.value = 'custom'; context.nRad.value = input;
    closure('finishCustomRadius', context)();
    assert.equal(node.radius, expected);
    assert.equal(context.nRad.value, String(expected));
    assert.equal(context.changed(context.nRad), false);
  }
});

test('explicit black and returning to theme color each remain undoable inspector edits', async () => {
  const { node, context } = formFixture(), history = new UndoManager();
  context.ctx.saveUndo = () => history.pushSnapshot(context.ctx.graph);
  context.beginPropertyEdit();
  context.touchedControls.add(context.nCol); // Choosing the same native value is still an explicit choice.
  await context.saveCurrent();
  assert.equal(node.color, '#000000');
  assert.equal(node.colorMode, 'custom');
  context.beginPropertyEdit();
  context.inheritedColorPickers.add(context.nCol);
  context.nCol.value = '#a8563e'; context.touchedControls.add(context.nCol);
  await context.saveCurrent();
  assert.equal(node.color, undefined);
  assert.equal(node.colorMode, undefined);
  history.undo(context.ctx.graph);
  assert.equal(context.ctx.graph.nodes[0].color, '#000000');
  assert.equal(context.ctx.graph.nodes[0].colorMode, 'custom');
  history.redo(context.ctx.graph);
  assert.equal(context.ctx.graph.nodes[0].color, undefined);
});

test('native color input commits the explicit sentinel before an immediate selection switch', () => {
  const { node, context } = formFixture(), history = new UndoManager();
  const picker = new TextInput(); picker.type = 'color'; picker.value = '#000000';
  context.nCol = picker; context.formBaseline.set(picker, picker.value);
  context.inheritedColorPickers.add(picker);
  context.ctx.saveUndo = () => history.pushSnapshot(context.ctx.graph);
  // The palette's input listener is registered before the persistence listener.
  picker.addEventListener('input', () => {
    context.inheritedColorPickers.delete(picker); context.touchedControls.add(picker);
  });
  closure('bindAutoSave', context)(picker);
  context.beginPropertyEdit(); picker.send('click'); picker.send('input');
  assert.equal(node.color, '#000000');
  assert.equal(node.colorMode, 'custom');
  context.selected = 'b'; context.displayedItem = { id: 'b' };
  picker.send('change'); picker.blur();
  assert.equal(context.saved, 1);
  history.undo(context.ctx.graph);
  assert.equal(context.ctx.graph.nodes[0].color, undefined);
  assert.equal(history.canUndo(), false);
});
