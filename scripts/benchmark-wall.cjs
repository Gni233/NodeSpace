const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');

const project = path.resolve(__dirname, '..');
const noteCount = 2500;
const noteName = index => 'Note ' + String(index).padStart(4, '0');

function launchFixture() {
  const entry = path.join(path.resolve(process.argv[2] ?? path.join(project, 'dist')), 'index.html');
  assert.ok(fs.existsSync(entry), 'Build the renderer before benchmarking the wall');
  const directory = path.resolve(fs.mkdtempSync(path.join(tmpdir(), 'nodespace-wall-benchmark-')));
  const vault = path.join(directory, 'Big Vault');
  const profile = path.join(directory, 'profile');
  const notes = path.join(vault, 'Notes');
  try {
    for (const folder of [path.join(vault, '.obsidian'), path.join(vault, 'NodeSpace'), notes, profile, path.join(directory, 'documents')]) {
      fs.mkdirSync(folder, { recursive: true });
    }
    for (let index = 0; index < noteCount; index++) {
      const links = Array.from({ length: 6 }, (_, offset) => '[[' + noteName((index + 7 + offset) % noteCount) + ']]').join('\n');
      fs.writeFileSync(path.join(notes, noteName(index) + '.md'), '# ' + noteName(index) + '\n\n' + links + '\n\n## Details\n\nExample text.\n');
    }
    fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify({ folderPath: vault, graphFolderRelative: 'NodeSpace' }));
    const child = spawnSync(require('electron'), [__filename], {
      env: {
        ...process.env,
        NODESPACE_WALL_FIXTURE: directory,
        NODESPACE_WALL_ENTRY: entry,
      },
      stdio: 'inherit',
      timeout: 60_000,
      windowsHide: true,
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0);
  } finally {
    if (path.dirname(directory) === path.resolve(tmpdir()) && path.basename(directory).startsWith('nodespace-wall-benchmark-')) {
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}

async function measureWall(count, lastId) {
  const panel = document.querySelector('.ns-home');
  const viewport = panel.querySelector('.ns-gallery-viewport');
  const track = panel.querySelector('.ns-gallery-track');
  const byId = id => track.querySelector('button[data-space-id="' + CSS.escape(id) + '"]');
  const nextPaint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const enter = id => {
    const button = byId(id);
    if (!button) throw Error('Missing card ' + id);
    button.click();
    void viewport.scrollWidth; // Include layout after each navigation.
  };
  const back = () => {
    track.querySelector('button[data-entry-kind=back]').click();
    void viewport.scrollWidth;
  };
  const waitForCover = async element => {
    for (let i = 0; i < 180; i++) {
      if (element?.querySelector('.ns-home-cover-map')) return;
      await nextPaint();
    }
    throw Error('Cover did not arrive');
  };
  const visibleNotes = () => {
    const viewportBounds = viewport.getBoundingClientRect();
    const visible = [];
    for (const column of track.querySelectorAll('.ns-gallery-column')) {
      const bounds = column.getBoundingClientRect();
      if (bounds.left >= viewportBounds.right) break;
      if (bounds.right > viewportBounds.left) visible.push(...column.querySelectorAll('button[data-entry-kind=resource]'));
    }
    return visible;
  };
  enter('vault-space:');
  await nextPaint();
  const firstStart = performance.now();
  let lastTick = firstStart;
  let maxCoverLag = 0;
  const frameTimer = setInterval(() => {
    const now = performance.now();
    maxCoverLag = Math.max(maxCoverLag, now - lastTick - 16);
    lastTick = now;
  }, 16);
  let first;
  let firstCoverMs;
  let visibleCovers;
  let visibleCoversMs;
  try {
    enter('vault-space:Notes');
    first = performance.now() - firstStart;
    visibleCovers = visibleNotes();
    if (!visibleCovers.length) throw Error('No notes in the initial viewport');
    const loaded = visibleCovers.map(card => waitForCover(card));
    await Promise.race(loaded);
    firstCoverMs = performance.now() - firstStart;
    await Promise.all(loaded);
    visibleCoversMs = performance.now() - firstStart;
  } finally {
    clearInterval(frameTimer);
  }
  const buttons = track.querySelectorAll('button').length;
  const elements = track.querySelectorAll('*').length;
  if (buttons !== count + 1) throw Error('Unexpected card count ' + buttons);
  viewport.scrollLeft = viewport.scrollWidth - viewport.clientWidth;
  const last = byId(lastId);
  await waitForCover(last);
  last.focus({ preventScroll: true });
  if (last !== document.activeElement) throw Error('Last card cannot receive focus');
  const scrollEnd = viewport.scrollLeft;
  const times = [];
  for (let round = 0; round < 20; round++) {
    const start = performance.now();
    back();
    enter('vault-space:Notes');
    times.push(performance.now() - start);
    await nextPaint();
  }
  if (scrollEnd <= 0 || scrollEnd !== viewport.scrollLeft) throw Error('Lost scroll position');
  times.sort((a, b) => a - b);
  return {
    notes: count, buttons, elements, firstMs: Math.round(first),
    firstCoverMs: Math.round(firstCoverMs), visibleCovers: visibleCovers.length,
    visibleCoversMs: Math.round(visibleCoversMs), maxCoverLagMs: Math.round(maxCoverLag),
    roundTripP50Ms: Number(((times[9] + times[10]) / 2).toFixed(1)),
    roundTripMaxMs: Number(times[19].toFixed(1)),
  };
}

async function runDesktop() {
  const electron = require('electron');
  const { app, BrowserWindow } = electron;
  const fixture = process.env.NODESPACE_WALL_FIXTURE;
  app.setPath('userData', path.join(fixture, 'profile'));
  app.setPath('documents', path.join(fixture, 'documents'));
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  const hiddenWindows = { ...electron, BrowserWindow: class extends BrowserWindow {
    constructor(options) {
      super({ ...options, width: 1360, height: 900, show: false,
        webPreferences: { ...options.webPreferences, offscreen: true, backgroundThrottling: false } });
    }
  } };
  const entry = path.join(project, 'electron', 'main.cjs');
  const requireFromMain = createRequire(entry);
  // Run the real main process and preload with isolated paths and offscreen windows.
  const appSource = fs.readFileSync(entry, 'utf8');
  const defaultEntry = "path.join(__dirname, '..', 'dist', 'index.html')";
  assert.ok(appSource.includes(defaultEntry), 'Update the benchmark hook for the renderer entry point');
  const source = appSource.replace(defaultEntry, JSON.stringify(process.env.NODESPACE_WALL_ENTRY));
  new Function('require', '__dirname', source)(name => name === 'electron' ? hiddenWindows : requireFromMain(name), path.dirname(entry));
  await app.whenReady();
  const window = BrowserWindow.getAllWindows()[0];
  const run = script => window.webContents.executeJavaScript(script);
  for (let tries = 0; tries < 200; tries++) {
    if (await run('!!document.querySelector(".ns-home[open] button[data-entry-kind=library]")')) {
      const result = await run('(' + measureWall.toString() + ')(' + noteCount + ',' + JSON.stringify('vault:Notes/' + noteName(noteCount - 1) + '.md') + ')');
      console.table(result);
      window.destroy();
      app.quit();
      return;
    }
    await delay(50);
  }
  throw Error('Workbench startup timed out');
}

if (process.versions.electron) {
  runDesktop().catch(error => {
    console.error(error);
    require('electron').app.exit(1);
  });
} else {
  launchFixture();
}
