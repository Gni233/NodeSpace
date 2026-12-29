import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const entry = new URL('../electron/main.cjs', import.meta.url);
const source = await readFile(entry, 'utf8');
const requireMain = createRequire(entry);
const mainDirectory = path.dirname(fileURLToPath(entry));

function closeEvent() {
  return { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
}

async function fixture({ desktopMode = true, isPackaged = false, environment = {} } = {}) {
  let window, tray;
  const messages = [];
  const displays = [{ workArea: { x: 0, y: 0, width: 1440, height: 860 } }];
  const screen = {
    getAllDisplays: () => displays,
    getDisplayMatching: () => displays[0],
  };
  let nativeRestoreCalls = 0;
  let nativeHasWork = false;
  const app = new EventEmitter();
  app.isPackaged = isPackaged;
  app.getPath = () => path.join(mainDirectory, 'unused-desktop-wall-test-path');
  app.requestSingleInstanceLock = () => true;
  app.whenReady = () => Promise.resolve();
  app.quit = () => {
    app.emit('before-quit');
    if (window && !window.closed) window.close();
    if (!window || window.closed) app.emit('will-quit', closeEvent());
  };
  const ipcMain = new EventEmitter();
  ipcMain.handle = () => {};
  class Window extends EventEmitter {
    visible = true;
    closed = false;
    minimized = false;
    maximized = false;
    bounds = { x: 60, y: 40, width: 1300, height: 760 };
    moves = [];
    constructor() {
      super();
      window = this;
      this.webContents = new EventEmitter();
      this.webContents.send = (...message) => messages.push(message);
      this.webContents.openDevTools = () => { this.devToolsOpened = true; };
    }
    isMinimized() { return this.minimized; }
    isDestroyed() { return this.closed; }
    isFullScreen() { return false; }
    isMaximized() { return this.maximized; }
    getContentBounds() { return this.bounds; }
    getNormalBounds() { return this.bounds; }
    getMinimumSize() { return [560, 600]; }
    setBounds(bounds) { this.moves.push('setBounds'); this.bounds = { ...bounds }; }
    restore() { this.moves.push('restore'); this.minimized = false; }
    unmaximize() { this.moves.push('unmaximize'); this.maximized = false; }
    maximize() { this.moves.push('maximize'); this.maximized = true; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    loadFile(file) { this.page = file; }
    loadURL(url) { this.page = url; }
    close() {
      const event = closeEvent();
      this.emit('close', event);
      if (event.defaultPrevented) return;
      this.closed = true;
      this.visible = false;
      this.emit('closed');
      app.emit('window-all-closed');
    }
  }
  class Tray extends EventEmitter {
    destroyed = false;
    constructor() { super(); tray = this; }
    setToolTip() {}
    setContextMenu(menu) { this.menu = menu; }
    destroy() { this.destroyed = true; }
  }
  const nativeWallpaper = {
    hasWork: () => nativeHasWork,
    async restore() { nativeRestoreCalls++; nativeHasWork = false; },
  };
  const modules = {
    electron: { app, BrowserWindow: Window, ipcMain, Tray, screen, Menu: { setApplicationMenu() {}, buildFromTemplate: entries => entries } },
    fs: {
      existsSync: () => false, mkdirSync() {}, readFileSync() { throw Error('No fixture config'); },
      watch: () => Object.assign(new EventEmitter(), { close() {} }),
    },
    './file-poller.cjs': { createFilePoller: () => ({ poll: async () => {}, stop() {} }) },
    './vault-worker.cjs': { createVaultWorker: () => ({ close: async () => {} }) },
    './desktop-wallpaper.cjs': { createDesktopWallpaper: () => nativeWallpaper },
  };
  vm.runInNewContext(source, {
    require: name => modules[name] ?? requireMain(name),
    process: { platform: 'win32', argv: desktopMode ? ['--desktop-wall-preview'] : [], env: environment },
    __dirname: mainDirectory,
    setInterval: () => 1,
    clearInterval() {},
    console,
  });
  await app.whenReady();
  assert.ok(window);
  const request = () => messages.filter(([name]) => name === 'desktop-wall-request').map(([, data]) => data.preview);
  const closeRequests = () => messages.filter(([name]) => name === 'app-before-close').length;
  return {
    window, get tray() { return tray; }, request, closeRequests, displays,
    ready: () => ipcMain.emit('desktop-wall-ready', { sender: window.webContents }),
    close: () => ipcMain.emit('window-close', { sender: window.webContents }),
    saved: () => ipcMain.emit('window-close-ready', { sender: window.webContents }),
    repeat: (argv = []) => app.emit('second-instance', {}, argv),
    enableWallpaper: () => { nativeHasWork = true; },
    restoreCalls: () => nativeRestoreCalls,
  };
}

test('packaged windows load the local page even when they inherit development variables', async () => {
  const environment = { NODE_ENV: 'development', NODESPACE_VITE_PORT: '5301' };
  const packaged = await fixture({ isPackaged: true, environment });
  assert.equal(packaged.window.page, path.join(mainDirectory, '..', 'dist', 'index.html'));
  assert.equal(packaged.window.devToolsOpened, undefined);

  const preview = await fixture({ environment });
  assert.equal(preview.window.page, 'http://127.0.0.1:5301');
  assert.equal(preview.window.devToolsOpened, true);
});

test('launching the same profile again reopens the hidden workbench', async () => {
  const f = await fixture();
  f.ready();
  f.close();
  f.saved();
  assert.equal(f.window.visible, false);
  f.repeat();
  assert.equal(f.window.visible, true);
  assert.deepEqual(f.request(), [false]);
});

test('launching desktop mode from an ordinary instance enables its tray and uses its current workbench', async () => {
  const f = await fixture({ desktopMode: false });
  f.ready();
  f.repeat();
  assert.equal(f.tray, undefined);
  assert.deepEqual(f.request(), []);
  f.repeat(['--desktop-wall-preview']);
  assert.ok(f.tray);
  assert.deepEqual(f.request(), [false]);
});

test('reopening from the tray during the close save keeps the window open and delivers the pending wall request', async () => {
  const f = await fixture();
  f.ready();
  f.close();
  assert.equal(f.closeRequests(), 1);
  f.tray.emit('click');
  assert.deepEqual(f.request(), []);
  f.saved();
  assert.equal(f.window.visible, true);
  assert.equal(f.window.closed, false);
  assert.deepEqual(f.request(), [false]);
});

test('normal close still goes to the tray and its next open shows the wall', async () => {
  const f = await fixture();
  f.ready();
  f.close();
  f.saved();
  assert.equal(f.window.visible, false);
  assert.equal(f.window.closed, false);
  assert.deepEqual(f.request(), []);
  f.tray.emit('click');
  assert.equal(f.window.visible, true);
  assert.deepEqual(f.request(), [false]);
});

test('the renderer restores reading focus only when the latest tray request reopens the wall', async () => {
  const ts = requireMain('typescript');
  const source = await readFile(new URL('../src/main.ts', import.meta.url), 'utf8');
  const renderer = ts.createSourceFile('main.ts', source, ts.ScriptTarget.ES2022, true);
  let request;
  const findRequest = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'onDesktopWallRequest') request = node.arguments[0];
    if (!request) ts.forEachChild(node, findRequest);
  };
  findRequest(renderer);
  assert.ok(request);
  const { outputText } = ts.transpileModule(`return ${request.getText(renderer)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const calls = [];
  const workbench = {
    element: { open: false },
    restoreReadingFocus() { calls.push('restore'); },
    setDesktopPreview(preview) { calls.push(preview); },
    desktopFrame() { return null; },
  };
  let opening;
  const showWorkbench = async () => { await opening; workbench.element.open = true; };
  const handler = new Function('workbenchHome', 'showWorkbench', 'workbenchCoverLoad',
    'let desktopWallRequest = 0;' + outputText)(workbench, showWorkbench, undefined);

  await handler({ preview: false });
  await handler({ preview: true });
  assert.deepEqual(calls, ['restore', false, true]);

  workbench.element.open = false;
  let finishOpening;
  opening = new Promise(resolve => { finishOpening = resolve; });
  const stale = handler({ preview: true });
  workbench.element.open = true;
  await handler({ preview: false });
  finishOpening();
  await stale;
  assert.deepEqual(calls, ['restore', false, true, false]);
});

test('a pending preview remains queued while the renderer is loading after the close save', async () => {
  const f = await fixture();
  f.ready();
  f.close();
  f.window.webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  f.tray.menu.find(item => item.label === '预览桌面墙面').click();
  f.saved();
  assert.equal(f.window.visible, true);
  assert.deepEqual(f.request(), []);
  f.ready();
  assert.deepEqual(f.request(), [true]);
});

test('tray exit drops a queued reopen and requests wallpaper restoration', async () => {
  const f = await fixture();
  f.ready();
  f.close();
  f.tray.emit('click');
  f.enableWallpaper();
  f.tray.menu.find(item => item.label === '退出 NodeSpace').click();
  f.saved();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.window.closed, true);
  assert.equal(f.tray.destroyed, true);
  assert.equal(f.restoreCalls(), 1);
  assert.deepEqual(f.request(), []);
});

test('reopening keeps a normal window on either secondary monitor until the monitor is removed', async () => {
  for (const [displayX, beforeX, afterX] of [[-1600, -1500, 0], [1440, 1540, 320]]) {
    const f = await fixture();
    f.displays.push({ workArea: { x: displayX, y: 0, width: 1600, height: 946 } });
    f.window.bounds = { x: beforeX, y: 80, width: 1120, height: 720 };
    f.ready();
    f.close();
    f.saved();
    f.tray.emit('click');
    assert.equal(f.window.bounds.x, beforeX);
    assert.deepEqual(f.window.moves, []);

    f.close();
    f.saved();
    f.displays.pop();
    f.tray.emit('click');
    assert.deepEqual(f.window.bounds, { x: afterX, y: 80, width: 1120, height: 720 });
    assert.equal(f.window.visible, true);
    assert.deepEqual(f.request(), [false, false]);
  }
});

test('a reduced work area restores a minimized window with its frameless controls reachable', async () => {
  const f = await fixture();
  f.displays[0] = { workArea: { x: 0, y: 0, width: 2160, height: 1150 } };
  f.window.bounds = { x: 600, y: 80, width: 1400, height: 940 };
  f.ready();
  f.close();
  f.saved();
  f.window.minimized = true;
  f.displays[0] = { workArea: { x: 0, y: 40, width: 1024, height: 720 } };
  f.tray.menu.find(item => item.label === '预览桌面墙面').click();
  assert.deepEqual(f.window.bounds, { x: 0, y: 40, width: 1024, height: 720 });
  assert.deepEqual(f.window.moves, ['restore', 'setBounds']);
  assert.deepEqual(f.request(), [true]);
});

test('reopening preserves maximization when normal bounds must move to the surviving display', async () => {
  const f = await fixture();
  f.window.bounds = { x: 1600, y: 80, width: 960, height: 650 };
  f.window.maximized = true;
  f.ready();
  f.close();
  f.saved();
  f.tray.emit('click');
  assert.equal(f.window.isMaximized(), true);
  assert.deepEqual(f.window.bounds, { x: 480, y: 80, width: 960, height: 650 });
  assert.deepEqual(f.window.moves, ['unmaximize', 'setBounds', 'maximize']);
});
