const { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, Tray } = require('electron');

if (!app.requestSingleInstanceLock()) app.exit(0);

const { randomUUID } = require('node:crypto');
const path = require('path');
const fs = require('fs');
const { isPathAllowed, isPathInside } = require('./path-guard.cjs');
const { MEDIA_EXTENSIONS, normalizeRelativePath } = require('./vault-service.cjs');
const { createVaultWorker } = require('./vault-worker.cjs');
const { createFilePoller } = require('./file-poller.cjs');
const { authorizedGraphRoot, createGraphFile } = require('./graph-create.cjs');
const { resolveGraphDirectory } = require('./graph-folder.cjs');
const { createDesktopWallpaper } = require('./desktop-wallpaper.cjs');

// ---- File watching: 检测外部工具（MCP Server 等）修改的文件 ----
let watchedWorkspace = null;
let directoryWatcher = null;
let watchRetry = null;
let filePoller = null;
let shuttingDown = false;
const recentWrites = new Map();
const pendingExternalChanges = new Map(); // fileName -> timeout

function rememberWrite(filePath, stat) {
  const key = process.platform === 'win32' ? path.resolve(filePath).toLowerCase() : path.resolve(filePath);
  const previous = recentWrites.get(key);
  if (previous) clearTimeout(previous.timer);
  const timer = setTimeout(() => recentWrites.delete(key), 300);
  timer?.unref?.();
  recentWrites.set(key, { stat, timer });
  if (watchedWorkspace && isPathInside(watchedWorkspace.workspaceRoot, filePath)) filePoller?.remember(filePath, stat);
}

function isWriteEcho(filePath) {
  const key = process.platform === 'win32' ? filePath.toLowerCase() : filePath;
  const recent = recentWrites.get(key);
  if (!recent) return false;
  try {
    const observed = fs.statSync(filePath);
    return observed.ino === recent.stat.ino && observed.size === recent.stat.size
      && observed.mtimeMs === recent.stat.mtimeMs && observed.ctimeMs === recent.stat.ctimeMs;
  } catch {
    return false;
  }
}

function onFileWatcherEvent(scope, filename, checkEcho = false) {
  if (shuttingDown || watchedWorkspace !== scope || !filename) return;
  const absolute = path.resolve(scope.workspaceRoot, filename);
  if (!isPathInside(scope.workspaceRoot, absolute)) return;
  const normalized = normalizeRelativePath(path.relative(scope.workspaceRoot, absolute));
  const extension = path.extname(normalized).toLowerCase();
  const isGraph = extension === '.json' && isPathInside(scope.graphRoot, absolute);
  const isVaultResource = extension === '.md' || MEDIA_EXTENSIONS.has(extension);
  if (!isGraph && !isVaultResource) return;
  if (checkEcho && isWriteEcho(absolute)) return;
  if (isVaultResource && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('vault-file-change', normalized, scope);
  }
  if (!isGraph) return;
  const graphName = normalized.replace(/\.json$/i, '');
  // 防抖：500ms 内的重复事件合并
  const existing = pendingExternalChanges.get(graphName);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    if (watchedWorkspace !== scope || pendingExternalChanges.get(graphName) !== timer) return;
    pendingExternalChanges.delete(graphName);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('file-external-change', graphName, scope);
    }
  }, 500);
  pendingExternalChanges.set(graphName, timer);
}

function watchWorkspace(scope) {
  if (shuttingDown || watchedWorkspace !== scope || directoryWatcher) return;
  const retry = () => {
    if (shuttingDown || watchedWorkspace !== scope || watchRetry) return;
    watchRetry = setTimeout(() => {
      if (watchedWorkspace !== scope) return;
      watchRetry = null;
      watchWorkspace(scope);
    }, 5000);
    watchRetry.unref?.();
  };
  try {
    const watcher = fs.watch(scope.workspaceRoot, { recursive: true }, (_eventType, filename) => {
      if (directoryWatcher === watcher) onFileWatcherEvent(scope, filename, true);
    });
    directoryWatcher = watcher;
    watcher.on('error', () => {
      if (directoryWatcher !== watcher) return;
      directoryWatcher = null;
      watcher.close();
      retry();
    });
  } catch {
    retry();
  }
}

function stopFileWatching() {
  watchedWorkspace = null;
  const watcher = directoryWatcher;
  directoryWatcher = null;
  watcher?.close();
  if (watchRetry) clearTimeout(watchRetry);
  watchRetry = null;
  for (const timer of pendingExternalChanges.values()) clearTimeout(timer);
  pendingExternalChanges.clear();
  filePoller?.stop();
  filePoller = null;
}

function pollWatchedWorkspace() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    filePoller?.poll().catch(error => console.warn('[nodespace] File polling:', error.message));
  }
}

function updateWatchedWorkspace(config) {
  if (shuttingDown) return;
  const configured = typeof config.folderPath === 'string' && config.folderPath ? path.resolve(config.folderPath) : null;
  if (configured && (!isAllowed(configured) || !fs.existsSync(configured))) {
    stopFileWatching();
    return;
  }
  const workspaceRoot = configured ?? BASE_DIR;
  let graphRoot = workspaceRoot;
  try { graphRoot = resolveGraphDirectory(workspaceRoot, config.graphFolderRelative).graphRootPath; }
  catch {}
  if (watchedWorkspace && path.relative(watchedWorkspace.workspaceRoot, workspaceRoot) === ''
    && path.relative(watchedWorkspace.graphRoot, graphRoot) === '') return;

  stopFileWatching();
  const scope = watchedWorkspace = { workspaceRoot, graphRoot };
  filePoller = createFilePoller({
    getRoots: () => [scope.workspaceRoot],
    onChange: filename => onFileWatcherEvent(scope, filename),
  });
  watchWorkspace(scope);
  pollWatchedWorkspace();
}

let pollingTimer = null;

// 注册允许的目录（渲染进程从 config 中恢复时调用）
ipcMain.handle('fs-add-allowed-dir', async (_, dirPath) => {
  if (dirPath && fs.existsSync(dirPath)) {
    const resolved = path.resolve(dirPath);
    allowedDirs.add(resolved);
    const config = readAppConfig();
    if (typeof config.folderPath === 'string' && config.folderPath && path.relative(resolved, path.resolve(config.folderPath)) === '') {
      updateWatchedWorkspace(config);
    }
    return { ok: true };
  }
  return { error: 'Directory not found' };
});

// Vite 开发服务器 URL
const developmentPort = Number(process.env.NODESPACE_VITE_PORT);
const DEV_URL = Number.isInteger(developmentPort) && developmentPort > 0 && developmentPort <= 65535
  ? `http://127.0.0.1:${developmentPort}` : 'http://localhost:5174';
const windowsIcon = () => path.join(__dirname, '..', app.isPackaged ? 'dist' : 'public', 'icon.ico');
let mainWindow = null;
let windowDrag = null;
let lastWindowDragSize = null;
let allowWindowClose = false;
let closeRequestPending = false;
let desktopWallTray = null;
let desktopWallReady = false;
let pendingDesktopWallRequest = null;
let pendingDesktopWallCapture = null;
let desktopWallAction = 0;
let desktopWallpaper = null;
let wallpaperQuitChecked = false;
let quitting = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 560,
    minHeight: 600,
    title: 'NodeSpace',
    icon: process.platform === 'win32' ? windowsIcon() : undefined,
    backgroundColor: '#1e1e22',
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // 只有未打包的开发入口才连接 Vite。
  if (!app.isPackaged && process.env.NODE_ENV === 'development') {
    mainWindow.loadURL(DEV_URL);
    if (process.env.NODESPACE_DESKTOP_LAUNCHER !== '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // 无边框窗口 + 主题适配（菜单由 renderer 自行管理）
  Menu.setApplicationMenu(null);

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window-maximize-change', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window-maximize-change', false));
  mainWindow.webContents.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) desktopWallReady = false;
  });
  mainWindow.on('close', (event) => {
    if (allowWindowClose) return;
    event.preventDefault();
    if (closeRequestPending) return;
    closeRequestPending = true;
    if (!desktopWallTray || desktopWallReady) mainWindow?.webContents.send('app-before-close');
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    windowDrag = null;
    lastWindowDragSize = null;
    allowWindowClose = false;
    closeRequestPending = false;
    desktopWallReady = false;
    pendingDesktopWallRequest = null;
    pendingDesktopWallCapture = null;
  });
}

function sendDesktopWallRequest() {
  if (!desktopWallReady || !pendingDesktopWallRequest || closeRequestPending) return;
  mainWindow?.webContents.send('desktop-wall-request', pendingDesktopWallRequest);
  pendingDesktopWallRequest = null;
}

function showDesktopWallWindow() {
  const window = mainWindow;
  if (!window) return;
  if (window.isMinimized()) window.restore();
  if (!window.isFullScreen()) {
    const content = window.getContentBounds();
    const right = content.x + content.width;
    // Leave room for the frameless window controls and their insets in screen DIPs.
    const controls = { left: right - 144, right: right - 8, top: content.y + 8, bottom: content.y + 56 };
    const controlsVisible = screen.getAllDisplays().some(({ workArea }) =>
      controls.left >= workArea.x && controls.right <= workArea.x + workArea.width
      && controls.top >= workArea.y && controls.bottom <= workArea.y + workArea.height);
    if (!controlsVisible) {
      const { workArea } = screen.getDisplayMatching(content);
      const normal = window.getNormalBounds();
      const [minWidth, minHeight] = window.getMinimumSize();
      const width = Math.max(minWidth, Math.min(normal.width, workArea.width));
      const height = Math.max(minHeight, Math.min(normal.height, workArea.height));
      // A work area smaller than the minimum window size can still show its upper-right corner.
      const x = Math.min(Math.max(normal.x, workArea.x), workArea.x + workArea.width - width);
      const y = Math.max(workArea.y, Math.min(normal.y, workArea.y + workArea.height - height));
      const maximized = window.isMaximized();
      if (maximized) window.unmaximize();
      window.setBounds({ x, y, width, height });
      if (maximized) window.maximize();
    }
  }
  window.show();
  window.focus();
}

function openDesktopWall(preview = false, target = null) {
  desktopWallAction++;
  if (!mainWindow) createWindow();
  showDesktopWallWindow();
  pendingDesktopWallCapture = target && { id: randomUUID(), target };
  const capture = pendingDesktopWallCapture && {
    id: pendingDesktopWallCapture.id, width: target.width, height: target.height,
  };
  pendingDesktopWallRequest = { preview, capture };
  sendDesktopWallRequest();
}

async function showDesktopWallpaperError(error) {
  const options = { type: 'warning', message: '桌面墙面', detail: error.message };
  if (mainWindow?.isVisible()) await dialog.showMessageBox(mainWindow, options);
  else await dialog.showMessageBox(options);
}

async function exportDesktopWall() {
  const action = ++desktopWallAction;
  try {
    const target = await desktopWallpaper.inspect();
    if (action === desktopWallAction && !quitting) openDesktopWall(true, target);
  } catch (error) {
    if (action === desktopWallAction && !quitting) await showDesktopWallpaperError(error);
  }
}

async function restoreDesktopWall() {
  desktopWallAction++;
  pendingDesktopWallRequest = null;
  pendingDesktopWallCapture = null;
  try { await desktopWallpaper.restore(); }
  catch (error) { await showDesktopWallpaperError(error); }
}

function createDesktopWallTray(argv = process.argv) {
  if (desktopWallTray || process.platform !== 'win32' || !argv.includes('--desktop-wall-preview')) return;
  try {
    desktopWallTray = new Tray(windowsIcon());
    desktopWallTray.setToolTip('NodeSpace');
    desktopWallTray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开主界面', click: () => openDesktopWall() },
      { label: '预览桌面墙面', click: () => openDesktopWall(true) },
      { label: '将当前墙面设为桌面', click: () => void exportDesktopWall() },
      { label: '恢复原桌面', click: () => void restoreDesktopWall() },
      { type: 'separator' },
      { label: '退出 NodeSpace', click: () => {
        if (mainWindow?.isMinimized()) mainWindow.restore();
        mainWindow?.show();
        app.quit();
      } },
    ]));
    desktopWallTray.on('click', () => openDesktopWall());
  } catch (error) {
    desktopWallTray?.destroy();
    desktopWallTray = null;
    console.warn('[nodespace] Desktop wall tray:', error.message);
  }
}

// Allowed base directory for file system operations
const BASE_DIR = path.resolve(app.getPath('documents'), 'NodeSpace');
// 用户通过对话框选择的额外目录也在允许列表中
const allowedDirs = new Set([BASE_DIR]);
// Ensure the directory exists
if (!fs.existsSync(BASE_DIR)) fs.mkdirSync(BASE_DIR, { recursive: true });

function isAllowed(filePath) {
  return isPathAllowed(allowedDirs, filePath);
}

// A file chosen for import grants read access to that exact file, never its folder.
const selectedReadableFiles = new Set();
function readableFileKey(filePath) {
  const resolved = fs.realpathSync(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

// IPC：文件系统操作（完全脱离浏览器沙箱）
ipcMain.handle('fs-read-file', async (_, filePath) => {
  try {
    if (!isAllowed(filePath) && !selectedReadableFiles.has(readableFileKey(filePath))) return { error: 'Access denied' };
    return await fs.promises.readFile(filePath, 'utf-8');
  }
  catch (e) { return { error: e.message }; }
});

ipcMain.handle('fs-write-file', async (_, filePath, content, expectedContent) => {
  let stagedPath;
  try {
    if (!isAllowed(filePath)) return { error: 'Access denied' };
    if (expectedContent !== undefined && typeof expectedContent !== 'string') return { error: 'Invalid expected file contents' };
    const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
    const fd = fs.openSync(tempPath, 'wx');
    stagedPath = tempPath;
    try { fs.writeFileSync(fd, content, 'utf-8'); }
    finally { fs.closeSync(fd); }

    if (expectedContent !== undefined) {
      let diskContent;
      try { diskContent = fs.readFileSync(filePath, 'utf-8'); }
      catch (error) {
        if (error.code === 'ENOENT') return { error: error.message, missing: true };
        throw error;
      }
      if (diskContent !== expectedContent) return { conflict: true, content: diskContent };
    }

    fs.renameSync(tempPath, filePath);
    stagedPath = undefined;
    // Match only the exact version we wrote. Changes to other files still reach the renderer.
    try { rememberWrite(filePath, fs.statSync(filePath)); } catch {}
    return { ok: true };
  }
  catch (e) {
    return { error: e.message };
  } finally {
    if (stagedPath) {
      try { fs.unlinkSync(stagedPath); } catch {}
    }
  }
});

ipcMain.handle('fs-create-graph', (_, mountPath, fileName, content) => {
  try {
    const root = authorizedGraphRoot(allowedDirs, mountPath, readAppConfig());
    if (!root) return { error: 'Access denied outside the graph directory' };
    const outcome = createGraphFile([root], mountPath, fileName, content);
    if (outcome === 'created') {
      const filePath = path.join(mountPath, fileName);
      try { rememberWrite(filePath, fs.statSync(filePath)); } catch {}
    }
    return { outcome };
  } catch (error) {
    return { error: error.message };
  }
});

ipcMain.handle('fs-read-dir', async (_, dirPath) => {
  try {
    if (!isAllowed(dirPath)) return { error: 'Access denied' };
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries.map(e => ({ name: e.name, kind: e.isDirectory() ? 'directory' : 'file' }));
  } catch (e) { return { error: e.message }; }
});

ipcMain.handle('fs-mkdir', async (_, dirPath) => {
  try {
    if (!isAllowed(dirPath)) return { error: 'Access denied' };
    fs.mkdirSync(dirPath, { recursive: true }); return { ok: true };
  }
  catch (e) { return { error: e.message }; }
});

ipcMain.handle('fs-delete', async (_, targetPath, options) => {
  try {
    if (!isAllowed(targetPath)) return { error: 'Access denied' };
    if (options?.recursive === false) fs.unlinkSync(targetPath);
    else fs.rmSync(targetPath, { recursive: true });
    return { ok: true };
  }
  catch (error) {
    return error.code === 'ENOENT' ? { ok: true } : { error: error.message };
  }
});

function renameFileWithoutReplacement(oldPath, newPath) {
  const source = fs.lstatSync(oldPath, { bigint: true });
  if (path.resolve(oldPath) === path.resolve(newPath)) return;
  if (!source.isFile()) throw new Error('Only regular files can be renamed');

  const identity = filePath => fs.lstatSync(filePath, { bigint: true, throwIfNoEntry: false });
  const sameEntry = (stat, expected) => Boolean(stat && expected && stat.dev === expected.dev && stat.ino === expected.ino);
  const sameVersion = (stat, expected) => sameEntry(stat, expected) && stat.size === expected.size
    && stat.mtimeNs === expected.mtimeNs && stat.ctimeNs === expected.ctimeNs;

  let copy;
  try {
    // Publishing with a hard link fails atomically if the new name already exists.
    fs.linkSync(oldPath, newPath);
  } catch (error) {
    if (!['EXDEV', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM'].includes(error.code)) throw error;
    const contents = fs.readFileSync(oldPath);
    if (!sameVersion(identity(oldPath), source)) throw new Error('文件在移动期间已变化');
    try {
      fs.copyFileSync(oldPath, newPath, fs.constants.COPYFILE_EXCL);
    } catch (copyError) {
      if (copyError.code !== 'EEXIST' && identity(newPath)) {
        throw new Error(`${copyError.message}（目标路径仍有文件，请检查）`);
      }
      throw copyError;
    }
    copy = { contents, target: null };
  }

  const matches = (filePath, stat, expected) => copy
    ? sameVersion(stat, expected) && fs.readFileSync(filePath).equals(copy.contents) && sameVersion(identity(filePath), expected)
    : sameEntry(stat, expected);
  try {
    if (copy) copy.target = identity(newPath);
    if (!matches(newPath, identity(newPath), copy ? copy.target : source) || !matches(oldPath, identity(oldPath), source)) {
      throw new Error('文件在移动期间已变化');
    }
    fs.unlinkSync(oldPath);
  } catch (error) {
    // Roll back only while the original and the destination still match what we transferred.
    try {
      const target = identity(newPath);
      if (target) {
        if (!matches(newPath, target, copy ? copy.target : source) || !matches(oldPath, identity(oldPath), source)) {
          throw new Error('文件已变化，保留目标文件');
        }
        fs.unlinkSync(newPath);
      }
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') throw new Error(`${error.message}（无法撤销目标文件：${cleanupError.message}）`);
    }
    throw error;
  }
}

ipcMain.handle('fs-rename', async (_, oldPath, newPath) => {
  try {
    if (!isAllowed(oldPath) || !isAllowed(newPath)) return { error: 'Access denied' };
    renameFileWithoutReplacement(oldPath, newPath);
    return { ok: true };
  }
  catch (error) {
    return { error: error.code === 'EEXIST' ? 'Destination already exists' : error.message };
  }
});

ipcMain.handle('fs-copy', async (_, src, dst) => {
  try {
    if (!isAllowed(src) || !isAllowed(dst)) return { error: 'Access denied' };
    fs.copyFileSync(src, dst); return { ok: true };
  }
  catch (e) { return { error: e.message }; }
});

ipcMain.handle('fs-exists', async (_, p) => isAllowed(p) && fs.existsSync(p));
ipcMain.handle('fs-stat', async (_, p) => {
  if (typeof p !== 'string' || !path.isAbsolute(p)) return { error: 'Access denied' };
  const candidateRoots = [...allowedDirs].filter(root => isPathInside(root, p));
  if (!candidateRoots.length) return { error: 'Access denied' };
  try {
    const [file, ...roots] = await Promise.all([
      fs.promises.realpath(p),
      ...candidateRoots.map(root => fs.promises.realpath(root).catch(() => null)),
    ]);
    if (!roots.some(root => root && isPathInside(root, file))) return { error: 'Access denied' };
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() && !stat.isDirectory()) return { error: 'Unsupported file type' };
    return { size: stat.size, mtime: stat.mtimeMs, ctime: stat.ctimeMs, isDir: stat.isDirectory() };
  }
  catch (error) {
    return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? null : { error: 'Unable to inspect file' };
  }
});

const vaultWorker = createVaultWorker();
ipcMain.handle('vault-scan', async (_, rootPath, graphFolderRelative) => {
  try {
    if (!isAllowed(rootPath)) return { error: 'Access denied' };
    return await vaultWorker.scan(rootPath, graphFolderRelative);
  } catch (e) { return { error: e.message }; }
});

ipcMain.handle('vault-open-in-obsidian', async (_, rootPath, relativePath, heading) => {
  try {
    const root = path.resolve(rootPath);
    const target = path.resolve(root, relativePath);
    if (!isAllowed(root) || !isPathAllowed(new Set([root]), target) || !fs.existsSync(target)) {
      return { error: 'Access denied' };
    }
    const location = heading ? `${target}#${heading}` : target;
    const uri = `obsidian://open?path=${encodeURIComponent(location)}`;
    try {
      await shell.openExternal(uri);
      return { ok: true };
    } catch {
      const error = await shell.openPath(target);
      return error ? { error } : { ok: true, fallback: true };
    }
  } catch (e) { return { error: e.message }; }
});

ipcMain.handle('dialog-open-folder', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  if (r.canceled) return null;
  const resolved = path.resolve(r.filePaths[0]);
  allowedDirs.add(resolved);
  return r.filePaths[0];
});

ipcMain.handle('dialog-open-file', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'] });
  if (r.canceled || !r.filePaths?.[0]) return null;
  const filePath = r.filePaths[0];
  if (!fs.statSync(filePath).isFile()) return null;
  selectedReadableFiles.add(readableFileKey(filePath));
  return filePath;
});

ipcMain.handle('dialog-save-file', async (_, defaultName) => {
  const r = await dialog.showSaveDialog(mainWindow, { defaultPath: defaultName });
  return r.canceled ? null : r.filePath;
});

// 主题适配：渲染进程通知主进程更新窗口颜色
ipcMain.handle('set-titlebar-color', async (_, bgColor) => {
  if (mainWindow) {
    mainWindow.setBackgroundColor(bgColor);
  }
});

// 窗口控制
ipcMain.on('open-external', (_, url) => {
  try {
    const protocol = new URL(url).protocol;
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') shell.openExternal(url);
  } catch {}
});
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});
ipcMain.on('window-close', () => mainWindow?.close());
ipcMain.on('window-drag', ({ sender }, phase) => {
  const target = mainWindow;
  if (!target || sender !== target.webContents) return;
  if (phase === 'end') {
    if (windowDrag?.moving) {
      lastWindowDragSize = { requested: windowDrag.size, measured: target.getNormalBounds() };
    }
    windowDrag = null;
    return;
  }
  if (target.isFullScreen()) return;
  if (phase === 'start') {
    const cursor = screen.getCursorScreenPoint();
    const bounds = target.getBounds();
    const normal = target.getNormalBounds();
    const measured = lastWindowDragSize?.measured;
    // At fractional Windows scaling a position update can round the reported
    // size. Reuse the requested size until an external resize changes it.
    const size = measured?.width === normal.width && measured?.height === normal.height
      ? lastWindowDragSize.requested
      : { width: normal.width, height: normal.height };
    const offsetX = cursor.x - bounds.x;
    windowDrag = {
      target, size, offsetX, offsetY: cursor.y - bounds.y,
      rightInset: Math.max(0, bounds.width - offsetX), moving: false,
    };
  } else if (phase === 'move' && windowDrag?.target === target) {
    if (target.isMaximized()) {
      // The draggable controls are fixed to the right edge at every window width.
      windowDrag.offsetX = Math.max(0, windowDrag.size.width - windowDrag.rightInset);
      target.unmaximize();
    }
    const cursor = screen.getCursorScreenPoint();
    target.setBounds({
      ...windowDrag.size,
      x: cursor.x - windowDrag.offsetX,
      y: cursor.y - windowDrag.offsetY,
    });
    windowDrag.moving = true;
  }
});
ipcMain.on('window-close-ready', () => {
  if (!mainWindow) return;
  closeRequestPending = false;
  if (desktopWallTray && !quitting) {
    if (pendingDesktopWallRequest) {
      sendDesktopWallRequest();
      return;
    }
    pendingDesktopWallCapture = null;
    mainWindow.hide();
    return;
  }
  allowWindowClose = true;
  mainWindow.close();
});
ipcMain.on('window-close-cancel', () => {
  closeRequestPending = false;
  quitting = false;
  sendDesktopWallRequest();
});
ipcMain.on('desktop-wall-ready', ({ sender }) => {
  if (sender !== mainWindow?.webContents) return;
  desktopWallReady = true;
  if (!desktopWallTray) return;
  if (closeRequestPending) sender.send('app-before-close');
  else sendDesktopWallRequest();
});
ipcMain.handle('desktop-wall-frame', async ({ sender }, id, image) => {
  const capture = pendingDesktopWallCapture;
  if (quitting || closeRequestPending || !desktopWallTray || sender !== mainWindow?.webContents
    || !capture || capture.id !== id || !(image instanceof ArrayBuffer)) {
    return { error: '桌面墙面请求已结束。' };
  }
  pendingDesktopWallCapture = null;
  const window = mainWindow;
  const action = desktopWallAction;
  try {
    await desktopWallpaper.apply(Buffer.from(image), capture.target);
    if (!quitting && window === mainWindow && action === desktopWallAction) window.close();
    return { ok: true };
  } catch (error) {
    return { error: error.message };
  }
});
ipcMain.handle('window-is-maximized', () => mainWindow?.isMaximized() ?? false);

// 应用配置持久化（写入 userData 目录，不依赖 localStorage）
function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}
function readAppConfig() {
  try { return JSON.parse(fs.readFileSync(getConfigPath(), 'utf-8')) || {}; }
  catch { return {}; }
}
ipcMain.handle('config-read', readAppConfig);
ipcMain.handle('config-write', (_, updates) => {
  try {
    const cp = getConfigPath();
    const current = readAppConfig();
    Object.assign(current, updates);
    fs.writeFileSync(cp, JSON.stringify(current, null, 2), 'utf-8');
    updateWatchedWorkspace(current);
    return { ok: true };
  } catch (e) { return { error: e.message }; }
});

function restoreConfiguredFolderAccess() {
  try {
    const config = JSON.parse(fs.readFileSync(getConfigPath(), 'utf-8'));
    if (typeof config.folderPath !== 'string' || !config.folderPath) return;
    const resolved = path.resolve(config.folderPath);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return;
    allowedDirs.add(resolved);
  } catch {}
}

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    desktopWallpaper = createDesktopWallpaper(app.getPath('userData'));
    if (desktopWallpaper.hasWork()) void restoreDesktopWall();
  }
  createDesktopWallTray();
  restoreConfiguredFolderAccess();
  createWindow();
  updateWatchedWorkspace(readAppConfig());
  pollingTimer = setInterval(pollWatchedWorkspace, 5000);
  pollingTimer.unref?.();
});
app.on('second-instance', (_event, argv) => {
  if (quitting || !mainWindow) return;
  createDesktopWallTray(argv);
  if (desktopWallTray) openDesktopWall();
  else showDesktopWallWindow();
});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', event => {
  if (desktopWallpaper?.hasWork() && !wallpaperQuitChecked) {
    event.preventDefault();
    wallpaperQuitChecked = true;
    void restoreDesktopWall().finally(() => app.quit());
    return;
  }
  desktopWallTray?.destroy();
  desktopWallTray = null;
  shuttingDown = true;
  void vaultWorker.close();
  if (pollingTimer) clearInterval(pollingTimer);
  stopFileWatching();
  for (const { timer } of recentWrites.values()) clearTimeout(timer);
  recentWrites.clear();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
