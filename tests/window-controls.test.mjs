import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const read = name => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('the desktop buttons distinguish a click from a drag and stay in sync with the window', async () => {
  const source = (await read('window-controls.ts')).replace(/^import .*;\r?\n/gm, '').replace('export function', 'function');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const makeElement = tag => ({
    tag, children: [], style: {}, attributes: {}, classList: { add() {}, toggle() {} },
    append(child) { this.children.push(child); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, callback) { this[type] = callback; },
    setPointerCapture() {},
  });
  const document = { createElement: makeElement, activeElement: null };
  const createControls = new Function('document', 'Z_WINDOW_CONTROLS', `${code}\nreturn createWindowControls;`)(document, 180);
  const calls = [];
  const dragPhases = [];
  let maximizeChanged;
  const controls = createControls({
    minimizeWindow: () => calls.push('minimize'), maximizeWindow: () => calls.push('toggle'),
    closeWindow: () => calls.push('close'), isMaximized: async () => false,
    onMaximizeChange: callback => { maximizeChanged = callback; },
    dragWindow: phase => dragPhases.push(phase),
  });
  assert.equal(controls.className, 'fg-window-controls');
  const [minimize, maximize, close] = controls.children;
  const keepsFocus = (control, selector, button = 0) => {
    document.activeElement = { matches: options => options.split(', ').includes(selector) };
    let prevented = false;
    control.mousedown({ button, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(keepsFocus(minimize, '.fg-inline-node-title'), true);
  assert.equal(keepsFocus(maximize, '.fg-inline-node-title'), true);
  assert.equal(keepsFocus(close, '.fg-inline-node-title'), false);
  for (const button of [minimize, maximize, close]) {
    assert.equal(keepsFocus(button, '.ns-md-editor [contenteditable="true"]'), true);
    assert.equal(keepsFocus(button, '.ns-md-editor .ns-md-editor-textarea'), true);
    assert.equal(keepsFocus(button, '.ns-md-editor [contenteditable="true"]', 2), false);
    assert.equal(keepsFocus(button, '.fg-inspector-name-input'), false);
  }
  for (const button of [minimize, maximize, close]) {
    assert.match(button.innerHTML, /viewBox="0 0 16 16"/);
    button.click({ detail: 0 });
  }
  assert.deepEqual(calls, ['minimize', 'toggle', 'close']);
  maximizeChanged(true);
  await Promise.resolve();
  assert.equal(maximize.attributes['aria-label'], '还原窗口');
  maximizeChanged(false);
  assert.equal(maximize.attributes['aria-label'], '最大化');
  const pointer = { pointerId: 1, button: 0, isPrimary: true, screenX: 790, screenY: 27 };
  close.pointerdown(pointer);
  close.pointermove({ ...pointer, screenX: 793 });
  assert.deepEqual(dragPhases, ['start']);
  close.pointermove({ ...pointer, screenY: 37 });
  close.pointerup({ ...pointer, screenY: 37 });
  let prevented = false;
  close.click({ detail: 1, preventDefault() { prevented = true; } });
  assert.deepEqual(dragPhases, ['start', 'move', 'end']);
  assert.equal(prevented, true);
  assert.deepEqual(calls, ['minimize', 'toggle', 'close']);
  close.pointerdown(pointer);
  close.pointerup(pointer);
  close.click({ detail: 1 });
  assert.equal(calls.length, 4);

  for (const button of [minimize, maximize, close]) {
    dragPhases.length = 0;
    button.pointerdown(pointer);
    button.pointerup({ ...pointer, screenX: 802, screenY: 36 });
    button.click({ detail: 1, preventDefault() {} });
    assert.deepEqual(dragPhases, ['start', 'move', 'end']);
    assert.equal(calls.length, 4);
  }

  dragPhases.length = 0;
  close.pointerdown(pointer);
  close.pointermove({ ...pointer, screenY: 38 });
  close.pointerup({ ...pointer, screenX: 815, screenY: 48 });
  assert.deepEqual(dragPhases, ['start', 'move', 'move', 'end']);
  close.click({ detail: 0 });
  assert.equal(calls.at(-1), 'close');
  assert.equal(calls.length, 5);

  dragPhases.length = 0;
  maximize.pointerdown(pointer);
  maximize.pointercancel({ ...pointer, screenX: 815, screenY: 48 });
  maximize.lostpointercapture(pointer);
  assert.deepEqual(dragPhases, ['start', 'end']);
  assert.equal(calls.length, 5);

  dragPhases.length = 0;
  maximize.pointerdown(pointer);
  maximize.pointerup({ ...pointer, screenX: 794, screenY: 30 });
  maximize.click({ detail: 1 });
  assert.deepEqual(dragPhases, ['start', 'end']);
  assert.equal(calls.at(-1), 'toggle');
});

test('the same desktop button group mounts into the workbench modal and returns to the canvas', async () => {
  const [main, home, styles] = await Promise.all([read('main.ts'), read('workbench-home.ts'), read('workspace-ui.css')]);
  assert.match(main, /appShell\.append\(windowControls\)/);
  assert.match(home, /element\.prepend\(windowControls\);\s*element\.showModal\(\)/);
  assert.match(home, /controlsHost\.append\(windowControls\)/);
  assert.match(styles, /\.fg-window-controls \{[^}]*-webkit-app-region: no-drag;/);
  assert.doesNotMatch(styles, /\.fg-window-titlebar/);
});

test('dragging window buttons keeps the pointer anchor and the requested normal size', async () => {
  const source = await readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');
  const start = source.indexOf("ipcMain.on('window-drag',");
  const end = source.indexOf("ipcMain.on('window-close-ready',", start);
  assert.ok(start > 0 && end > start);
  const moves = [];
  let cursor = { x: 900, y: 28 };
  let maximized = true;
  let normal = { x: 50, y: 10, width: 800, height: 600 };
  const mainWindow = {
    webContents: {}, isFullScreen: () => false,
    getBounds: () => maximized ? { x: 0, y: 0, width: 1000, height: 720 } : normal,
    getNormalBounds: () => normal,
    isMaximized: () => maximized, unmaximize() { maximized = false; },
    setBounds(bounds) {
      moves.push(bounds);
      // Model the fractional display's round trip from requested to reported size.
      normal = { ...bounds, width: bounds.width + 2, height: bounds.height + 1 };
    },
  };
  let handle;
  new Function('ipcMain', 'screen', 'mainWindow', `let windowDrag, lastWindowDragSize; ${source.slice(start, end)}`)(
    { on: (_channel, listener) => { handle = listener; } }, { getCursorScreenPoint: () => cursor }, mainWindow,
  );
  const sender = { sender: mainWindow.webContents };
  handle(sender, 'start');
  cursor = { x: 950, y: 63 };
  handle(sender, 'move');
  assert.equal(maximized, false);
  assert.deepEqual(moves[0], { x: 250, y: 35, width: 800, height: 600 });
  cursor = { x: 960, y: 70 };
  handle(sender, 'move');
  assert.deepEqual(moves[1], { x: 260, y: 42, width: 800, height: 600 });
  handle(sender, 'end');
  handle(sender, 'move');
  assert.equal(moves.length, 2);

  handle(sender, 'start');
  cursor = { x: 965, y: 72 };
  handle(sender, 'move');
  assert.deepEqual(moves[2], { x: 265, y: 44, width: 800, height: 600 });
  handle(sender, 'end');

  normal = { ...normal, width: 960, height: 640 };
  handle(sender, 'start');
  cursor = { x: 970, y: 74 };
  handle(sender, 'move');
  assert.deepEqual(moves[3], { x: 270, y: 46, width: 960, height: 640 });
});
