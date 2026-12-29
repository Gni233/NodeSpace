const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const runFile = promisify(execFile);
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function windowsWallpaper(request) {
  const script = fs.readFileSync(path.join(__dirname, 'desktop-wallpaper.ps1'), 'utf8');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    const { stdout } = await runFile(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-EncodedCommand', encoded], {
      windowsHide: true, timeout: 20000, maxBuffer: 128 * 1024, encoding: 'utf8',
      env: { ...process.env, NODESPACE_WALLPAPER_REQUEST: JSON.stringify(request) },
    });
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error('Windows 未能读取或切换桌面背景。恢复记录会保留，可稍后重试。', { cause: error });
  }
}

function isRunning(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

function createDesktopWallpaper(profile, native = windowsWallpaper) {
  const directory = path.join(profile, 'desktop-wall');
  const journal = path.join(directory, 'session.json');
  let queue = Promise.resolve();
  let pending = 0;
  const serialize = (operation) => {
    pending++;
    const next = queue.then(operation).finally(() => { pending--; });
    queue = next.catch(() => {});
    return next;
  };
  const framePath = id => path.join(directory, `wall-${id}.png`);
  const backupPath = state => path.join(directory, `original-${state.id}${state.extension}`);
  const remove = async file => {
    try { await fs.promises.unlink(file); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  };
  const exists = file => fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;
  const sameFile = (a, b) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

  async function readSession() {
    let raw;
    try { raw = await fs.promises.readFile(journal, 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const state = JSON.parse(raw);
    if (!state || !/^[\da-f-]{36}$/i.test(state.id) || !/^\.[a-z\d]{1,8}$/i.test(state.extension)
      || !Number.isSafeInteger(state.pid) || state.pid <= 0
      || typeof state.monitor !== 'string' || !state.monitor
      || typeof state.original !== 'string' || !path.isAbsolute(state.original)) {
      throw new Error('桌面恢复记录无法读取。');
    }
    return state;
  }

  async function restore() {
    const saved = await readSession();
    if (!saved || (saved.pid !== process.pid && isRunning(saved.pid))) return false;
    const frame = framePath(saved.id);
    const backup = backupPath(saved);
    const display = await native({ action: 'inspect', monitor: saved.monitor });
    if (!display.available) throw new Error('原显示器暂不可用。重新连接后可恢复桌面。');
    let restored = false;
    let keepBackup = false;
    if (display.picture && sameFile(display.file, frame)) {
      const original = exists(saved.original) ? saved.original : backup;
      if (!exists(original)) throw new Error('无法找到原来的桌面图片。');
      const result = await native({ action: 'replace', monitor: saved.monitor, expected: frame, file: original });
      if (!result.available) throw new Error('原显示器暂不可用。重新连接后可恢复桌面。');
      restored = result.changed;
      keepBackup = restored && original === backup;
    } else {
      // A retry can see the backup as the active wallpaper if the previous
      // restoration succeeded just before the process stopped.
      keepBackup = sameFile(display.file, backup);
    }
    if (!restored && sameFile(display.file, frame)) {
      const current = await native({ action: 'inspect', monitor: saved.monitor });
      if (!current.available || sameFile(current.file, frame)) {
        throw new Error('桌面背景正在变化，请稍后重试恢复。');
      }
      keepBackup = sameFile(current.file, backup);
    }
    await remove(journal);
    await remove(frame);
    if (!keepBackup) await remove(backup);
    return restored;
  }

  async function inspect() {
    const display = await native({ action: 'inspect' });
    if (display.displays !== 1 || !display.available) throw new Error('桌面墙面原型目前用于单屏。');
    if (!display.picture || !display.file || !path.isAbsolute(display.file) || !exists(display.file)) {
      throw new Error('当前桌面没有可恢复的静态图片。可以继续使用窗口内的墙面预览。');
    }
    if (!Number.isSafeInteger(display.width) || !Number.isSafeInteger(display.height)
      || display.width <= 0 || display.height <= 0 || display.width * display.height > 40_000_000) {
      throw new Error('当前显示器的画面尺寸超出原型支持范围。');
    }
    return display;
  }

  return {
    hasWork: () => pending > 0 || fs.existsSync(journal),
    inspect: () => serialize(inspect),
    restore: () => serialize(restore),
    apply: (png, target) => serialize(async () => {
      if (!png.subarray(0, pngSignature.length).equals(pngSignature)
        || png.length < 33 || png.length > 64 * 1024 * 1024
        || png.readUInt32BE(16) !== target.width || png.readUInt32BE(20) !== target.height) {
        throw new Error('桌面墙面没有生成有效的图片。');
      }
      // Keep the original wallpaper across repeated previews of the wall.
      if (await readSession()) {
        await restore();
        if (await readSession()) throw new Error('另一 NodeSpace 窗口正在使用桌面墙面。');
      }
      const display = await inspect();
      if (target.monitor !== display.monitor || target.width !== display.width || target.height !== display.height) {
        throw new Error('屏幕尺寸已变化，请重新选择设为桌面。');
      }
      const extension = path.extname(display.file);
      const saved = {
        id: randomUUID(), monitor: display.monitor, original: display.file, pid: process.pid,
        extension: /^\.[a-z\d]{1,8}$/i.test(extension) ? extension : '.jpg',
      };
      const frame = framePath(saved.id);
      const backup = backupPath(saved);
      let recorded = false;
      try {
        await fs.promises.mkdir(directory, { recursive: true });
        await fs.promises.copyFile(saved.original, backup, fs.constants.COPYFILE_EXCL);
        await fs.promises.writeFile(frame, png, { flag: 'wx', flush: true });
        await fs.promises.writeFile(journal, JSON.stringify(saved), { flag: 'wx', flush: true });
        recorded = true;
        const result = await native({
          action: 'replace', monitor: saved.monitor, expected: saved.original, file: frame,
          single: true, width: target.width, height: target.height,
        });
        if (!result.changed) throw new Error('应用期间桌面设置已变化，请重新选择设为桌面。');
      } catch (error) {
        if (recorded) {
          // The system call can have changed the wallpaper before reporting a failure.
          await restore().catch(() => {});
        } else {
          await Promise.allSettled([remove(frame), remove(backup)]);
        }
        throw error;
      }
    }),
  };
}

module.exports = { createDesktopWallpaper, windowsWallpaper };
