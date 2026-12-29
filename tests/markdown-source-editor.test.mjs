import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { build } = require('esbuild');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let editorModule;
function loadEditorModule() {
  return editorModule ??= build({
    entryPoints: [path.join(root, 'src', 'markdown-source-editor.ts')],
    bundle: true, write: false, format: 'esm', platform: 'browser',
  }).then(({ outputFiles }) => import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`));
}

test('markdown edit sessions never overwrite a changed source silently', async () => {
  const { MarkdownEditSession } = await loadEditorModule();
  const session = new MarkdownEditSession('# 初稿\n正文');
  session.updateDraft('# 我的修改\n正文');

  assert.equal(session.dirty, true);
  assert.deepEqual(session.planSave('# 别处的修改\n正文'), {
    kind: 'conflict',
    diskContent: '# 别处的修改\n正文',
  });
  assert.equal(session.conflicted, true);
  assert.deepEqual(session.planSave('# 别处的修改\n正文', true), {
    kind: 'write',
    content: '# 我的修改\n正文',
  });
  session.acceptSaved('# 我的修改\n正文');
  assert.equal(session.dirty, false);
  assert.equal(session.conflicted, false);
});

async function createEditorFixture(t, dependencies) {
  const { createMarkdownSourceEditor } = await loadEditorModule();
  const controls = new Map();
  function element() {
    return {
      children: [], dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute() {}, focus() {}, setSelectionRange() {}, querySelectorAll: () => [],
      querySelector(selector) {
        if (!controls.has(selector)) controls.set(selector, element());
        return controls.get(selector);
      },
      addEventListener(type, callback) { this[type] = callback; },
    };
  }
  const oldDocument = globalThis.document;
  const oldFrame = globalThis.requestAnimationFrame;
  globalThis.document = { createElement: element };
  globalThis.requestAnimationFrame = callback => callback();
  t.after(() => { globalThis.document = oldDocument; globalThis.requestAnimationFrame = oldFrame; });
  const host = element();
  const editor = createMarkdownSourceEditor(host, dependencies);
  return { editor, controls, rootElement: host.children[0] };
}

test('closing a source edit explicitly releases its focused input', async t => {
  const { editor, controls, rootElement } = await createEditorFixture(t, {
    readFile: async () => '原文',
    writeFile: async () => ({ ok: true }),
    confirmDiscard: async () => true,
  });
  await editor.open({ path: 'notes/a.md', absolutePath: 'Vault/notes/a.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  document.activeElement = input;
  rootElement.contains = element => element === input;
  let blurred = false;
  input.blur = () => { blurred = true; document.activeElement = null; };
  assert.equal(await editor.requestClose(), true);
  assert.equal(blurred, true);
  assert.equal(editor.isOpen(), false);
});

test('a staged evidence reader locates its own excerpt using shared source text without taking focus', async t => {
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => assert.fail('Use the comparison’s shared source snapshot'),
    writeFile: async () => assert.fail('Opening or refreshing evidence never writes its source'),
    confirmDiscard: async () => true,
  });
  let focuses = 0, selection;
  controls.get('.ns-md-editor-close').focus = () => { focuses++; };
  controls.get('.ns-md-editor-textarea').setSelectionRange = (from, to) => { selection = { from, to }; };
  const content = '# 记录\n\n## 二次测量\n\n在室外复测。';
  const text = '在室外复测。';
  const target = { path: '已阅/记录.md', absolutePath: 'Vault/已阅/记录.md', title: '二次测量', editable: false,
    comparisonSide: '右侧', excerptReview: { relation: '说明', confirmLocation: false },
    excerpt: { text, line: 5, from: content.indexOf(text), before: '', after: '' } };
  assert.ok(await editor.open(target, content, false));
  assert.equal(focuses, 0);
  assert.equal(controls.get('.ns-md-editor-eyebrow').textContent, '右侧 · 已阅/记录.md');
  assert.equal(content.slice(selection.from, selection.to), text);
  const updated = '更新的上下文\n\n' + content;
  await editor.handleExternalChange(target.path, updated);
  assert.equal(updated.slice(selection.from, selection.to), text);
  assert.equal(focuses, 0);
});

test('typing during an in-flight original-file save keeps the newer text unsaved', async t => {
  const disk = new Map([['notes/a.md', '原文']]);
  let startWrite, release, announceSaved, finishRefresh;
  const writing = new Promise(resolve => { startWrite = resolve; });
  const writeGate = new Promise(resolve => { release = resolve; });
  const saved = new Promise(resolve => { announceSaved = resolve; });
  const refreshGate = new Promise(resolve => { finishRefresh = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async target => disk.get(target.path),
    writeFile: async (target, content, expectedContent) => {
      assert.equal(expectedContent, '原文');
      startWrite();
      await writeGate;
      disk.set(target.path, content);
      return { ok: true };
    },
    confirmDiscard: async () => assert.fail('Closing an in-flight save must not ask to discard it'),
    onSaved: async () => { announceSaved(); await refreshGate; },
  });
  await editor.open({ path: 'notes/a.md', absolutePath: 'Vault/notes/a.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  const saveButton = controls.get('.ns-md-editor-save');
  input.value = '准备保存的版本';
  input.input();
  saveButton.click();
  await writing;
  assert.equal(await editor.requestClose(), false);
  controls.get('.ns-md-editor-close').click();
  input.value = '保存时继续输入的版本';
  input.input();
  release();
  await saved;
  controls.get('.ns-md-editor-close').click();
  input.value = '刷新时进一步补充的草稿';
  input.input();
  finishRefresh();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(disk.get('notes/a.md'), '准备保存的版本');
  assert.equal(input.value, '刷新时进一步补充的草稿');
  assert.equal(editor.isOpen(), true);
  assert.equal(editor.hasDraft(), true);
  assert.equal(saveButton.disabled, false);
});

test('a close requested during projection refresh returns once the saved source appears in the projection', async t => {
  let disk = '原文';
  let startRefresh, finishRefresh;
  const refreshing = new Promise(resolve => { startRefresh = resolve; });
  const refreshGate = new Promise(resolve => { finishRefresh = resolve; });
  let returns = 0;
  const notices = [];
  const { editor, controls, rootElement } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async (_target, content) => { disk = content; return { ok: true }; },
    confirmDiscard: async () => assert.fail('The saved draft needs no discard confirmation'),
    notify: (_message, type) => notices.push(type),
    onSaved: async () => { startRefresh(); await refreshGate; },
  });
  await editor.open({ path: 'a.md', absolutePath: '/vault/a.md', title: 'A', editable: true,
    returnToExcerpt: () => { returns++; },
  });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '已写入的更改';
  input.input();
  const button = controls.get('.ns-md-editor-save');
  button.click();
  await refreshing;
  const state = controls.get('.ns-md-editor-state');
  assert.equal(disk, '已写入的更改');
  assert.equal(state.dataset.state, 'saving');
  assert.equal(state.querySelector('span').textContent, '正在保存…');
  assert.equal(button.textContent, '正在保存…');
  assert.deepEqual(notices, []);
  const close = controls.get('.ns-md-editor-close');
  close.click();
  rootElement.keydown({ key: 'Escape', preventDefault() {} });
  assert.equal(returns, 0);
  assert.equal(editor.isOpen(), true);
  finishRefresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(editor.isOpen(), false);
  assert.equal(returns, 1);
  assert.deepEqual(notices, ['success']);
});

test('a second disk change during confirmed overwrite keeps the newer draft and reports a conflict', async t => {
  let disk = '初稿';
  let releaseWrite;
  let writeStarted;
  let report;
  const started = new Promise(resolve => { writeStarted = resolve; });
  const gate = new Promise(resolve => { releaseWrite = resolve; });
  const firstConflict = new Promise(resolve => { report = resolve; });
  const notifications = [];
  let saved = 0;
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async (_target, content, expectedContent) => {
      assert.equal(content, '准备覆盖的草稿');
      assert.equal(expectedContent, '第一次外部修改');
      writeStarted();
      await gate;
      return { conflict: true, content: disk };
    },
    confirmDiscard: async () => false,
    notify: (_message, type) => {
      notifications.push(type);
      report(type);
    },
    onSaved: () => { saved++; },
  });
  await editor.open({ path: 'notes/a.md', absolutePath: 'Vault/notes/a.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '准备覆盖的草稿';
  input.input();
  disk = '第一次外部修改';
  controls.get('.ns-md-editor-save').click();
  assert.equal(await firstConflict, 'warning');

  const nextConflict = new Promise(resolve => { report = resolve; });
  controls.get('[data-action="overwrite"]').click();
  await started;
  input.value = '保存期间继续编辑的草稿';
  input.input();
  controls.get('.ns-md-editor-close').click();
  // An editor may restore the initial content before the guarded write reaches disk.
  disk = '初稿';
  releaseWrite();
  assert.equal(await nextConflict, 'warning');
  assert.deepEqual(notifications, ['warning', 'warning']);
  assert.equal(saved, 0);
  assert.equal(disk, '初稿');
  assert.equal(input.value, '保存期间继续编辑的草稿');
  assert.equal(editor.isOpen(), true);
  assert.equal(editor.hasDraft(), true);
  assert.equal(controls.get('.ns-md-editor-state').dataset.state, 'conflict');
});

test('overwrite confirmation covers only the disk contents already reported as a conflict', async t => {
  let disk = '初稿';
  const writes = [];
  const messages = [];
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async (_target, content, expectedContent) => {
      writes.push(expectedContent);
      if (disk !== expectedContent) return { conflict: true, content: disk };
      disk = content;
      return { ok: true };
    },
    confirmDiscard: async () => false,
    notify: (_message, type) => messages.push(type),
  });
  await editor.open({ path: 'a.md', absolutePath: '/vault/a.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = 'NodeSpace 的草稿';
  input.input();

  const nextTurn = () => new Promise(resolve => setImmediate(resolve));
  disk = '外部保存的第一版';
  controls.get('.ns-md-editor-save').click();
  await nextTurn();
  assert.equal(controls.get('.ns-md-editor-state').dataset.state, 'conflict');

  disk = '同名文件已被替换的第二版';
  controls.get('[data-action="overwrite"]').click();
  await nextTurn();
  assert.deepEqual(writes, []);
  assert.deepEqual(messages, ['warning', 'warning']);
  assert.equal(disk, '同名文件已被替换的第二版');
  assert.equal(input.value, 'NodeSpace 的草稿');
  assert.equal(editor.hasDraft(), true);

  controls.get('[data-action="overwrite"]').click();
  await nextTurn();
  assert.deepEqual(writes, ['同名文件已被替换的第二版']);
  assert.equal(disk, 'NodeSpace 的草稿');
  assert.equal(editor.hasDraft(), false);
});

test('returning to the gallery reuses the source-editor close policy', async t => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const source = ts.createSourceFile('main.ts', main, ts.ScriptTarget.ES2022, true);
  let action;
  function visit(node) {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && node.left.getText(source) === 'showWorkbench') action = node.right.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(action);

  let confirmCount = 0;
  let respond;
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => '# 原文',
    writeFile: () => assert.fail('Closing the source editor must not write to disk'),
    confirmDiscard: () => {
      confirmCount++;
      return new Promise(resolve => { respond = resolve; });
    },
  });
  const target = { path: 'notes/a.md', absolutePath: 'Vault/notes/a.md', title: 'A', editable: true };
  const calls = [];
  const context = {
    showingWorkbench: false,
    openingGraphFromWall: false,
    committedWorkbenchEntry: undefined,
    workbenchPanePick: null,
    blockForTextDraft: () => false,
    markdownSourceEditor: editor,
    markdownReferenceVisit: undefined,
    draftComparison: {},
    closeDraftComparison() { context.draftComparison = null; calls.push('comparison'); },
    closeNodeRelations() { calls.push('relations'); },
    closeSearchNeighbors() { calls.push('neighbors'); },
    closeEvidenceComparison() { calls.push('evidence'); },
    closeTidyPreview() { calls.push('tidy'); },
    closeGraphPath() { calls.push('path'); },
    allPaneOwners: () => [],
    clearPaneMedia() {},
    closeManualNotePreview() {},
    imagePreviews: { sync() {} },
    wordSea: { repaint() {} },
    overview: { hide() { calls.push('overview'); } },
    draw() {},
    invalidateWorkbenchCovers() {},
    updateWorkbench() {},
    workbenchHome: {
      element: { open: false },
      setVisible(visible) {
        assert.equal(editor.isOpen(), false);
        this.element.open = visible;
        calls.push('gallery');
      },
    },
    refreshFileTree: async () => {},
    reportWorkbenchActionError: assert.fail,
  };
  const compiled = ts.transpileModule(`const show = ${action};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const show = new Function('context', `with (context) { ${compiled}\nreturn show; }`)(context);

  await editor.open(target);
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '# 本地草稿';
  input.input();
  const cancel = show();
  await show();
  assert.equal(confirmCount, 1);
  assert.deepEqual(calls, []);
  respond(false);
  await cancel;
  assert.equal(input.value, '# 本地草稿');
  assert.equal(editor.hasDraft(), true);
  assert.equal(editor.isOpen(), true);
  assert.ok(context.draftComparison);

  const discard = show();
  respond(true);
  await discard;
  assert.deepEqual(calls, ['comparison', 'relations', 'neighbors', 'evidence', 'tidy', 'path', 'overview', 'gallery']);
  assert.equal(editor.hasDraft(), false);
  assert.equal(editor.isOpen(), false);

  context.workbenchHome.element.open = false;
  await editor.open(target);
  await show();
  assert.equal(confirmCount, 2);
  assert.equal(editor.isOpen(), false);
  assert.deepEqual(calls, ['comparison', 'relations', 'neighbors', 'evidence', 'tidy', 'path', 'overview', 'gallery',
    'relations', 'neighbors', 'evidence', 'tidy', 'path', 'overview', 'gallery']);
});

test('clean sessions can reload external changes without manufacturing a draft', async () => {
  const { MarkdownEditSession } = await loadEditorModule();
  const session = new MarkdownEditSession('旧内容');
  session.reload('新内容');
  assert.equal(session.draft, '新内容');
  assert.equal(session.baseContent, '新内容');
  assert.equal(session.dirty, false);
});

test('a clean external refresh asks the live editor to preserve the current reading position', async t => {
  const original = '###### 推导 $x_1$\r\n\r\n在这里继续读。';
  const updated = `外部加入一段。\r\n\r\n${original}`;
  const values = [];
  const { editor } = await createEditorFixture(t, {
    readFile: async () => original,
    writeFile: async () => assert.fail('Refreshing a note must leave its source untouched'),
    confirmDiscard: async () => true,
    createLiveInput: async () => ({
      setValue: (value, preservePosition = false) => values.push({ value, preservePosition }),
      setReadOnly() {}, setLabel() {}, focusAt() {},
    }),
  });
  const target = { path: '推导.md', absolutePath: '/vault/推导.md', title: '推导', editable: true };
  assert.ok(await editor.open(target));
  await editor.handleExternalChange(target.path, updated);
  assert.deepEqual(values, [{ value: original, preservePosition: false }, { value: updated, preservePosition: true }]);
  assert.equal(editor.hasDraft(), false);
});

test('opening another note leaves text typed while the new source is loading in the current draft', async t => {
  const first = { path: 'a.md', absolutePath: '/vault/a.md', title: 'A', editable: true };
  const second = { path: 'b.md', absolutePath: '/vault/b.md', title: 'B', editable: true };
  let finishRead;
  const reading = new Promise(resolve => { finishRead = resolve; });
  let confirmations = 0;
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async target => target === first ? 'A 原文' : reading,
    writeFile: async () => assert.fail('Opening a note must not write the file'),
    confirmDiscard: async () => { confirmations++; return true; },
  });
  await editor.open(first);
  const opening = editor.open(second);
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '加载期间写下的新文字';
  input.input();
  finishRead('B 原文');
  assert.equal(await opening, false);
  assert.equal(editor.activePath(), 'a.md');
  assert.equal(editor.hasDraft(), true);
  assert.equal(input.value, '加载期间写下的新文字');
  assert.equal(confirmations, 0);

  assert.equal(await editor.open(second), true);
  assert.equal(confirmations, 1);
  assert.equal(editor.activePath(), 'b.md');
  assert.equal(input.value, 'B 原文');
});

test('relocating an open source preserves its selection and the original save baseline', async t => {
  const target = { path: '来源/原文.md', absolutePath: '/vault/来源/原文.md', title: '原文', editable: true };
  const moved = { path: '归档/改名.md', absolutePath: '/vault/归档/改名.md' };
  const base = '# 记录\r\n\r\n原来的正文。';
  const disk = new Map([[target.absolutePath, base]]);
  const notices = [];
  const writes = [];
  let delayedRead;
  let finishOldRead;
  let startWrite;
  let finishWrite;
  let reportSaved;
  const writing = new Promise(resolve => { startWrite = resolve; });
  const writeGate = new Promise(resolve => { finishWrite = resolve; });
  const saved = new Promise(resolve => { reportSaved = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async ({ absolutePath }) => delayedRead ?? disk.get(absolutePath),
    writeFile: async (source, content, expected) => {
      writes.push([source.absolutePath, content, expected]);
      startWrite();
      await writeGate;
      if (expected !== disk.get(source.absolutePath)) return { conflict: true, content: disk.get(source.absolutePath) };
      disk.set(source.absolutePath, content);
      return { ok: true };
    },
    confirmDiscard: async () => false,
    notify: (_text, type) => notices.push(type),
    onSaved: () => reportSaved(),
  });
  assert.ok(await editor.open(target));
  const draft = base.replace('原来的正文。', '尚未保存的正文。');
  const input = controls.get('.ns-md-editor-textarea');
  input.value = draft;
  input.input();
  Object.assign(input, { selectionStart: 8, selectionEnd: 13, selectionDirection: 'backward', scrollTop: 40 });
  const expected = editor.activeTarget();
  assert.ok(Object.isFrozen(expected));
  disk.set(moved.absolutePath, base);
  disk.set(expected.absolutePath, '# 另一篇占用旧路径');
  delayedRead = new Promise(resolve => { finishOldRead = resolve; });
  const stale = editor.handleExternalChange(expected.path);
  delayedRead = undefined;

  assert.equal(editor.relocateTarget({ ...expected }, moved), false);
  assert.ok(editor.relocateTarget(expected, moved));
  assert.ok(editor.hasTarget(target));
  assert.equal(editor.relocateTarget(expected, moved), false);
  assert.deepEqual(editor.activeTarget(), moved);
  finishOldRead(disk.get(expected.absolutePath));
  await stale;
  assert.deepEqual(notices, []);
  assert.ok(editor.hasDraft());
  assert.equal(input.value, draft);
  assert.deepEqual([input.selectionStart, input.selectionEnd, input.selectionDirection, input.scrollTop], [8, 13, 'backward', 40]);

  controls.get('.ns-md-editor-save').click();
  await writing;
  assert.equal(editor.relocateTarget(editor.activeTarget(), expected), false);
  finishWrite();
  await saved;
  await Promise.resolve();
  assert.deepEqual(writes, [[moved.absolutePath, draft, base]]);
  assert.equal(disk.get(expected.absolutePath), '# 另一篇占用旧路径');
  assert.equal(disk.get(moved.absolutePath), draft);
  assert.equal(editor.hasDraft(), false);

  input.value = `${draft}\r\n后续草稿。`;
  input.input();
  const external = `${draft}\r\n外部修改。`;
  disk.set(moved.absolutePath, external);
  await editor.handleExternalChange(moved.path);
  controls.get('.ns-md-editor-save').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.equal(disk.get(moved.absolutePath), external);
  assert.equal(input.value, `${draft}\r\n后续草稿。`);
  assert.equal(controls.get('.ns-md-editor-state').dataset.state, 'conflict');
});

test('a relocated read-only source returns to its original graph and expires its session', async t => {
  let returns = 0;
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => '只读正文',
    writeFile: async () => assert.fail('A moved read-only note must remain read-only'),
    confirmDiscard: async () => false,
  });
  const target = { path: '原文.md', absolutePath: '/vault/原文.md', title: '摘录', editable: false,
    returnToExcerpt: () => { returns++; } };
  assert.ok(await editor.open(target));
  const old = editor.activeTarget();
  const moved = { path: '改名.md', absolutePath: '/vault/改名.md' };
  assert.ok(editor.relocateTarget(old, moved));
  assert.equal(controls.get('.ns-md-editor-textarea').readOnly, true);
  assert.equal(controls.get('.ns-md-editor-save').disabled, true);
  controls.get('.ns-md-editor-save').click();
  const previousSession = editor.activeTarget();
  controls.get('.ns-md-editor-close').click();
  await Promise.resolve();
  assert.equal(returns, 1);
  assert.equal(editor.activeTarget(), null);
  assert.ok(await editor.open(target));
  assert.equal(editor.relocateTarget(previousSession, old), false);
});

test('a confirmed discard does not cover newer changes written during a different source read', async t => {
  const first = { path: 'a.md', absolutePath: '/vault/a.md', title: 'A', editable: true };
  const second = { path: 'b.md', absolutePath: '/vault/b.md', title: 'B', editable: true };
  let startedRead, finishRead;
  const started = new Promise(resolve => { startedRead = resolve; });
  const reading = new Promise(resolve => { finishRead = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async target => {
      if (target === first) return 'A 原文';
      startedRead();
      return reading;
    },
    writeFile: async () => assert.fail('Opening a note must not write the file'),
    confirmDiscard: async () => true,
  });
  await editor.open(first);
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '准备放弃的草稿';
  input.input();
  const opening = editor.open(second);
  await started;
  input.value += '，后来补记了这一句';
  input.input();
  finishRead('B 原文');
  assert.equal(await opening, false);
  assert.equal(editor.activePath(), 'a.md');
  assert.equal(editor.hasDraft(), true);
  assert.equal(input.value, '准备放弃的草稿，后来补记了这一句');
});

test('projected headings, repeated heading paths, blocks, and lines focus the source text', async () => {
  const { markdownFocusOffset } = await loadEditorModule();
  const markdown = [
    '# 课程',
    '开头',
    '## 绪论',
    '第一处',
    '# 项目',
    '## 绪论',
    '目标段落 ^focus-me',
  ].join('\n');
  assert.equal(markdown.slice(markdownFocusOffset(markdown, { headingPath: '项目#绪论' })).startsWith('## 绪论'), true);
  assert.equal(markdown.slice(markdownFocusOffset(markdown, { block: 'focus-me' })).startsWith('目标段落'), true);
  assert.equal(markdown.slice(markdownFocusOffset(markdown, { line: 4 })).startsWith('第一处'), true);
});

test('the source editor uses projected heading positions beyond frontmatter and fenced examples', async t => {
  const lines = [
    '\uFEFF---',
    '# 课程',
    '---',
    '````markdown',
    '# 课程',
    '## 定律 C#',
    '```',
    '## 还是代码',
    '````',
    '',
    '# 课程',
    '',
    '  ## 定律 C# ##',
    '分式 $\\frac{1}{2}$',
  ];
  const original = lines.join('\r\n');
  let sourceOffset;
  const { editor } = await createEditorFixture(t, {
    readFile: async () => original,
    writeFile: async () => assert.fail('Locating a heading must leave its source untouched'),
    confirmDiscard: async () => true,
    createLiveInput: async () => ({
      setValue: content => assert.equal(content, original),
      setReadOnly() {}, setLabel() {},
      focusAt: offset => { sourceOffset = offset; },
    }),
  });
  assert.ok(await editor.open({
    path: '课程.md', absolutePath: '/vault/课程.md', title: '定律 C#',
    heading: '定律 C#', headingPath: '课程#定律 C#', line: 2,
  }));
  assert.equal(sourceOffset, original.indexOf(lines[12]));
});

test('repeated real headings use the projected line and line-only targets recognize CR files', async () => {
  const { markdownFocusOffset } = await loadEditorModule();
  const note = '# 课程\r## 复习\r第一份\r\r## 复习\r第二份';
  assert.equal(markdownFocusOffset(note, { headingPath: '课程#复习', line: 5 }), note.lastIndexOf('## 复习'));
  assert.equal(markdownFocusOffset(note, { line: 6 }), note.indexOf('第二份'));
});

test('a nested link address focuses the correct level-six heading when its title also occurs elsewhere', async () => {
  const { markdownFocusOffset } = await loadEditorModule();
  const heading = '复核（温度，低）';
  const text = ['# 讲义', '##### 初稿', `###### ${heading}`, '初稿的正文',
    '##### 校订', `###### ${heading}`, '校订后的正文'].join('\r\n');
  assert.equal(markdownFocusOffset(text, { heading: `校订#${heading}` }), text.lastIndexOf(`###### ${heading}`));
});

test('a projected block focuses its real source after frontmatter and nested code fences', async t => {
  const lines = [
    '\uFEFF---', 'description: Example ^answer', '---',
    '````md', '```', 'Example in code ^answer', '````', '',
    'Real paragraph begins here.', 'The last line carries the identifier. ^answer', '',
    '> A linked quotation.', '> The source selection starts here.', '', '', '^quote',
  ];
  const original = lines.join('\r\n');
  const { markdownFocusOffset } = await loadEditorModule();
  const offsets = [];
  const { editor } = await createEditorFixture(t, {
    readFile: async () => original,
    writeFile: async () => assert.fail('Locating a block must leave its source untouched'),
    confirmDiscard: async () => true,
    createLiveInput: async () => ({
      setValue: content => assert.equal(content, original),
      setReadOnly() {}, setLabel() {}, focusAt: offset => offsets.push(offset),
    }),
  });
  const source = { path: 'course.md', absolutePath: '/vault/course.md', title: 'Course' };
  assert.ok(await editor.open({ ...source, block: 'answer' }));
  assert.ok(await editor.open({ ...source, block: 'quote' }));
  assert.deepEqual(offsets, [original.indexOf(lines[8]), original.indexOf(lines[11])]);
  assert.equal(markdownFocusOffset(original, { block: 'absent', line: 9 }), original.indexOf(lines[8]));
});

test('editing a projected section saves only its title and returns to the graph', async t => {
  const original = '---\r\ntitle: A\r\n---\r\n## 旧标题 ##\r\n\r\n原样保留\r\n';
  let disk = original;
  let startRefresh, finishRefresh;
  const refreshing = new Promise(resolve => { startRefresh = resolve; });
  const refreshGate = new Promise(resolve => { finishRefresh = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async (_, content, expected) => {
      assert.equal(expected, original);
      disk = content;
      return { ok: true };
    },
    confirmDiscard: async () => true,
    onSaved: async () => { startRefresh(); await refreshGate; },
  });
  await editor.open({ path: 'A.md', absolutePath: '/vault/A.md', title: '旧标题', editable: true,
    projection: { field: 'title', target: { kind: 'section', heading: '旧标题' } },
  });
  const input = controls.get('.ns-md-editor-textarea');
  assert.equal(input.value, '旧标题');
  input.value = '新标题';
  input.input();
  controls.get('.ns-md-editor-save').click();
  await refreshing;
  assert.equal(disk, original.replace('旧标题', '新标题'));
  assert.equal(editor.isOpen(), true);
  assert.equal(input.readOnly, true);
  finishRefresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(editor.isOpen(), false);
});

test('projected body editing keeps its local draft on an external change elsewhere in the file', async t => {
  let disk = '前言\n\n## 标题\n当前正文\n';
  let report;
  const warning = new Promise(resolve => { report = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async () => assert.fail('Conflicting projection must never write the source'),
    confirmDiscard: async () => false,
    notify: (_, type) => report(type),
  });
  await editor.open({ path: 'A.md', absolutePath: '/vault/A.md', title: '标题', editable: true,
    projection: { field: 'body', target: { kind: 'section', heading: '标题' } },
  });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '本地草稿\n';
  input.input();
  disk = disk.replace('前言', '外部修改过的前言');
  controls.get('.ns-md-editor-save').click();
  assert.equal(await warning, 'warning');
  assert.equal(input.value, '本地草稿\n');
  assert.equal(controls.get('[data-action="overwrite"]').hidden, true);
  assert.equal(editor.hasDraft(), true);
});

test('a projected body uses the original line endings and saves local changes to repeated lines', async t => {
  const before = '\uFEFF---\r\ntitle: 原笔记\r\n---\r\n## 实验\r\n';
  const body = '重复\r\n留着两个空格  \n重复\n\n分式 $\\frac{1}{2}$\r\n';
  const after = '## 复核\n下一节不变\r\n';
  const original = before + body + after;
  const changedBody = body.replace('重复\n\n', '只改第二处重复\n新增一行\n\n');
  let shown;
  let update;
  let onSaved;
  const saved = new Promise(resolve => { onSaved = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => original,
    writeFile: async (_target, content, expected) => {
      assert.equal(expected, original);
      return { ok: true };
    },
    confirmDiscard: async () => true,
    onSaved: (_target, content) => onSaved(content),
    createLiveInput: async (_host, onInput) => {
      update = onInput;
      return { setValue(value) { shown = value; }, setReadOnly() {}, setLabel() {}, focusAt() {} };
    },
  });
  assert.ok(await editor.open({
    path: '实验.md', absolutePath: '/vault/实验.md', title: '实验', editable: true,
    projection: { field: 'body', target: { kind: 'section', heading: '实验' } },
  }));
  assert.equal(shown, body);
  update(changedBody);
  controls.get('.ns-md-editor-save').click();
  assert.equal(await saved, before + changedBody + after);
});

test('replacing a nested task group keeps its original sequence of line endings', async () => {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, 'src', 'markdown-live-input.ts')],
    bundle: true, write: false, format: 'esm', platform: 'browser', loader: { '.css': 'empty' },
  });
  const { applyMarkdownInputChanges } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
  const { ChangeSet } = require('@codemirror/state');
  const body = '- [ ] 主任务  \r\n    - [X] 保持缩进\n\t- [ ] 检查\r\n说明。\n';
  const normalized = body.replace(/\r\n/g, '\n');
  const insert = '- [x] 主任务  \n    - [X] 保持缩进\n\t- [x] 检查\n';
  const changes = ChangeSet.of({ from: 0, to: normalized.indexOf('说明。'), insert }, normalized.length);
  const expected = body.replace('- [ ] 主任务', '- [x] 主任务').replace('- [ ] 检查', '- [x] 检查');
  assert.equal(applyMarkdownInputChanges(body, changes), expected);
});

test('live preview combines a formula with its link label and reveals the original syntax upon selection', async () => {
  const src = path.join(root, 'src');
  const input = await readFile(path.join(src, 'markdown-live-input.ts'), 'utf8');
  const { outputFiles } = await build({
    stdin: { contents: `${input}\nexport { EditorState, livePreview };`, resolveDir: src, loader: 'ts' },
    bundle: true, write: false, format: 'esm', platform: 'browser', loader: { '.css': 'empty' },
  });
  const { EditorState, livePreview } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
  const doc = ['光标在正文', '', '##### [查资料](https://example.test/plain)', '',
    '###### [函数 $x^2$ 的图像](https://example.test/graph)', '',
    '跨越 [公式 $x](https://example.test/cross) 加 y$'].join('\n');
  const state = EditorState.create({ doc, extensions: [livePreview] });
  const decorations = (view, lineNumber) => {
    const line = view.doc.line(lineNumber);
    const spans = [];
    for (const range = view.field(livePreview).decorations.iter(line.from); range.value && range.from <= line.to; range.next()) {
      spans.push({ text: view.sliceDoc(range.from, range.to), ...range.value.spec });
    }
    return spans;
  };
  const h5 = decorations(state, 3);
  const h6 = decorations(state, 5);
  assert.ok(h5.some(span => span.class === 'ns-md-live-heading ns-md-live-h5'));
  assert.ok(h6.some(span => span.class === 'ns-md-live-heading ns-md-live-h6'));
  assert.ok(h6.some(span => span.class === 'ns-md-live-link' && span.text.includes('$x^2$')));
  assert.ok(h6.some(span => span.widget?.formula === 'x^2'));
  assert.ok(h6.some(span => span.text === '](https://example.test/graph)' && !span.widget));
  assert.ok(decorations(state, 7).some(span => span.widget?.formula.includes('example.test/cross')));
  assert.ok(decorations(state, 7).every(span => span.class !== 'ns-md-live-link'));

  const formulaAt = doc.indexOf('$x^2$');
  const editing = state.update({ selection: { anchor: formulaAt, head: formulaAt + 5 } }).state;
  assert.deepEqual(decorations(editing, 5), []);
  assert.equal(editing.sliceDoc(editing.selection.main.from, editing.selection.main.to), '$x^2$');
  const reading = editing.update({ selection: { anchor: 0 } }).state;
  assert.deepEqual(decorations(reading, 5), h6);
});

test('an empty-looking section exposes its original blank spacing to the live editor', async t => {
  const body = '  \n\t\r\n';
  let shown;
  const { editor } = await createEditorFixture(t, {
    readFile: async () => '## 空正文\r\n' + body + '## 下一节\n',
    writeFile: async () => assert.fail('Displaying the projection should leave the file untouched'),
    confirmDiscard: async () => true,
    createLiveInput: async () => ({
      setValue(value) { shown = value; }, setReadOnly() {}, setLabel() {}, focusAt() {},
    }),
  });
  await editor.open({
    path: '笔记.md', absolutePath: '/vault/笔记.md', title: '空正文', editable: true,
    projection: { field: 'body', target: { kind: 'section', heading: '空正文' } },
  });
  assert.equal(shown, body);
  assert.equal(editor.hasDraft(), false);
});

test('an excerpt from a projection preserves selected Markdown and the location in the full original', async t => {
  const source = [
    '# 第一章', '', '重复的句子。', '', '## 第二节', '',
    '重复的句子。', '', '计算 $x^2$。', '', '不在选区内。',
  ].join('\r\n');
  const normalized = source.replace(/\r\n/g, '\n');
  const text = '重复的句子。\n\n计算 $x^2$。';
  const captured = [];
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => source,
    writeFile: async () => assert.fail('Capturing an excerpt does not write Markdown'),
    confirmDiscard: async () => false,
    excerptDestination: () => ({
      label: '引用到左侧「实验图」', place: excerpt => { captured.push(excerpt); return true; },
    }),
  });
  await editor.open({
    path: '资料/第一次.md', absolutePath: '/vault/资料/第一次.md', title: '第二节', editable: true,
    projection: { field: 'body', target: { kind: 'section', heading: '第二节' } },
  });
  const input = controls.get('.ns-md-editor-textarea');
  const action = controls.get('.ns-md-editor-excerpt');
  assert.equal(action.hidden, true);
  input.selectionStart = input.value.indexOf(text);
  input.selectionEnd = input.selectionStart + text.length;
  input.select();
  assert.equal(action.textContent, '引用到左侧「实验图」');
  assert.equal(action.disabled, false);
  action.click();
  assert.equal(captured.length, 1);
  const [excerpt] = captured;
  assert.equal(excerpt.text, text);
  assert.equal(excerpt.from, normalized.indexOf(text));
  assert.equal(excerpt.line, 7);
  assert.equal(excerpt.headingPath, '第一章#第二节');
  assert.match(excerpt.before, /^[a-z0-9]+$/);
  assert.match(excerpt.after, /^[a-z0-9]+$/);
  assert.doesNotMatch(JSON.stringify(excerpt), /不在选区内/);
  assert.equal(input.value.slice(input.selectionStart, input.selectionEnd), text);
  input.value += '未写入磁盘的草稿。';
  input.input();
  assert.equal(action.disabled, true);
  action.click();
  assert.equal(captured.length, 1);
});

test('switching excerpts within the same open file clears a prior source highlight', async t => {
  const source = '# 实验结果\n\n原文摘录。';
  const revealed = [];
  const returns = [];
  let reads = 0;
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => { reads++; return source; },
    writeFile: async () => assert.fail('Opening an excerpt never writes the file'),
    confirmDiscard: async () => false,
    createLiveInput: async () => ({
      setValue() {}, setReadOnly() {}, setLabel() {}, focusAt() {},
      revealRange: range => { revealed.push(range); },
    }),
  });
  const target = { path: '实验.md', absolutePath: '/vault/实验.md', title: '实验', editable: true };
  const sample = { text: '原文摘录。', from: source.indexOf('原文摘录。'), line: 3, before: '', after: '' };
  await editor.open({ ...target, excerpt: sample, returnToExcerpt: () => returns.push('first') });
  assert.equal(revealed.at(-1).from, sample.from);
  await editor.open({ ...target, excerpt: { ...sample, text: '原文已经改写' }, returnToExcerpt: () => returns.push('second') });
  assert.equal(reads, 1);
  assert.equal(revealed.at(-1), null);
  assert.match(controls.get('.ns-md-source-status span').textContent, /可能已改写/);
  controls.get('.ns-md-editor-close').click();
  assert.deepEqual(returns, ['second']);
});

test('reloading a conflict keeps a draft until the user confirms discarding it', async t => {
  let disk = '最初原文';
  let discard = false;
  let reportReload;
  const reloaded = new Promise(resolve => { reportReload = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async () => assert.fail('Reload must not write to disk'),
    confirmDiscard: async () => discard,
    notify: (_, type) => { if (type === 'info') reportReload(); },
  });
  await editor.open({ path: 'A.md', absolutePath: '/vault/A.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '本地草稿';
  input.input();
  disk = '外部修改';
  await editor.handleExternalChange('A.md');

  controls.get('[data-action="reload"]').click();
  await Promise.resolve();
  assert.equal(input.value, '本地草稿');
  assert.equal(editor.hasDraft(), true);

  discard = true;
  controls.get('[data-action="reload"]').click();
  await reloaded;
  assert.equal(input.value, disk);
  assert.equal(editor.hasDraft(), false);
});

test('a failed projection refresh reports a successful file write separately', async t => {
  let disk = '原文';
  const notices = [];
  let report;
  const refreshFailed = new Promise(resolve => { report = resolve; });
  const { editor, controls } = await createEditorFixture(t, {
    readFile: async () => disk,
    writeFile: async (_, content) => { disk = content; return { ok: true }; },
    confirmDiscard: async () => false,
    onSaved: async () => { throw Error('refresh failed'); },
    notify: (message, type) => {
      notices.push([message, type]);
      if (type !== 'success') report();
    },
  });
  await editor.open({ path: 'A.md', absolutePath: '/vault/A.md', title: 'A', editable: true });
  const input = controls.get('.ns-md-editor-textarea');
  input.value = '修改后';
  input.input();
  controls.get('.ns-md-editor-save').click();
  await refreshFailed;
  assert.equal(disk, '修改后');
  assert.equal(editor.hasDraft(), false);
  assert.deepEqual(notices.map(([, type]) => type), ['success', 'warning']);
  assert.match(notices[1][0], /原文已保存/);
});

test('desktop wiring opens Markdown sources in place while keeping spatial navigation available', async () => {
  const [main, styles] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'workspace-ui.css'), 'utf8'),
  ]);
  assert.match(main, /createMarkdownSourceEditor/);
  assert.match(main, /openMarkdownSourceEditor/);
  assert.match(main, /await editor\.handleExternalChange\(editorPath\)/);
  assert.match(main, /resourceReferencePreviewCache\.clear\(\)/);
  assert.match(main, /编辑 Markdown 原文/);
  assert.match(main, /进入 Markdown 空间/);
  assert.match(styles, /\.ns-md-editor/);
  assert.match(styles, /\.ns-md-editor-conflict/);
  assert.match(styles, /@media \(max-width: 720px\)[\s\S]*?\.ns-md-editor/);
});

test('external Vault notifications follow a tracked open note only to a uniquely verified path in the same mount', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const handler = main.match(/^  async function handleExternalVaultChange[\s\S]*?^  }/m)?.[0];
  assert.ok(handler);
  const { outputText } = ts.transpileModule(`${handler}\nreturn handleExternalVaultChange;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const bind = new Function('context', `with (context) { ${outputText} }`);
  const oldPath = '来源/同名.md', newPath = '归档/原文.md', rootPath = 'D:/Vault';
  for (const scenario of ['unique', 'ambiguous', 'different-mount']) {
    const initial = Object.freeze({ path: oldPath, absolutePath: `${rootPath}/${oldPath}` });
    let current = initial;
    const reads = [], moves = [];
    const identity = { root: rootPath, scope: 'original-vault', fileId: '7:19' };
    const index = { rootPath, notes: [
      { path: oldPath, fileId: '7:20' }, { path: newPath, fileId: identity.fileId },
    ] };
    if (scenario === 'ambiguous') index.notes.push({ path: '备份/原文.md', fileId: identity.fileId });
    const context = {
      markdownSourceFiles: new WeakMap([[initial, identity]]), mountedStorageScope: 'original-vault', fileSystemMountPath: rootPath,
      markdownSourceEditor: {
        activeTarget: () => current, hasDraft: () => true,
        relocateTarget(expected, next) {
          assert.equal(expected, initial);
          moves.push(next);
          current = Object.freeze(next);
          return true;
        },
        handleExternalChange: async path => { reads.push(path); },
      },
      markdownSourceIdentity: () => assert.fail('A dirty editor must keep its original identity'),
      normalizeVaultPath: value => value, joinVaultPath: (root, path) => `${root}/${path}`,
      refreshVaultIndex: async () => { if (scenario === 'different-mount') context.mountedStorageScope = 'other'; return index; },
      refreshComparedEvidence: async () => {}, vaultIndex: index, followMovedVaultProjections: () => new Set(),
      reloadOpenVaultProjections: async () => {},
    };
    await bind(context)(new Set([oldPath, '独立/其他.md']));
    assert.deepEqual(reads, scenario === 'different-mount' ? [] : [scenario === 'unique' ? newPath : oldPath]);
    assert.deepEqual(moves, scenario === 'unique' ? [{ path: newPath, absolutePath: `${rootPath}/${newPath}` }] : []);
    if (scenario === 'unique') assert.equal(context.markdownSourceFiles.get(current), identity);
  }
});

test('external Vault notifications coalesce while a scan is pending and leave a different mount alone', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const scheduler = main.match(/^  type VaultChangeBatch[\s\S]*?(?=^  async function handleExternalVaultChange)/m)?.[0];
  assert.ok(scheduler);
  const { outputText } = ts.transpileModule(`${scheduler}\nreturn queueExternalVaultChange;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const windows = [];
  const batches = [];
  let finish;
  const nextTurn = () => new Promise(resolve => setImmediate(resolve));
  const context = {
    fileSystemMountPath: 'D:/Vault', mountedStorageScope: 'vault-1', vaultIndex: { isObsidianVault: true },
    normalizeVaultPath: value => value.replace(/\\/g, '/'),
    setTimeout: resolve => { windows.push(resolve); }, VAULT_CHANGE_WINDOW_MS: 120,
    handleExternalVaultChange: paths => {
      batches.push([...paths]);
      return new Promise(resolve => { finish = resolve; });
    },
  };
  const queue = new Function('context', `with (context) { ${outputText} }`)(context);
  queue('资料\\第一篇.md');
  queue('资料/第一篇.md');
  queue('资料/第二篇.md');
  queue('.obsidian/索引.md');
  assert.equal(windows.length, 1);
  windows.shift()();
  await nextTurn();
  assert.deepEqual(batches, [['资料/第一篇.md', '资料/第二篇.md']]);
  queue('资料/第一篇.md');
  queue('资料/新图.png');
  assert.deepEqual(windows, []);
  finish();
  await nextTurn();
  assert.equal(windows.length, 1);
  windows.shift()();
  await nextTurn();
  assert.deepEqual(batches[1], ['资料/第一篇.md', '资料/新图.png']);
  finish();
  await nextTurn();
  queue('离开的资料库.md');
  Object.assign(context, { fileSystemMountPath: 'D:/Other', mountedStorageScope: 'vault-2' });
  queue('新的资料库.md');
  assert.equal(windows.length, 2);
  windows.shift()();
  windows.shift()();
  await nextTurn();
  assert.deepEqual(batches.slice(2), [['新的资料库.md']]);
  finish();
  await nextTurn();
});
