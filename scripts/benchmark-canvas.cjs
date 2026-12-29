const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { tmpdir } = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');

const project = path.resolve(__dirname, '..');
const sizes = [96, 512, 1800];
const graphFile = count => String(count).padStart(4, '0') + '-Sample.json';

function launchFixture() {
  const args = process.argv.slice(2);
  const hardware = args.includes('--hardware');
  const build = args.find(value => value !== '--hardware') ?? path.join(project, 'dist');
  const entry = path.join(path.resolve(build), 'index.html');
  assert.ok(fs.existsSync(entry), 'Build the renderer before benchmarking the canvas');
  const root = path.resolve(fs.mkdtempSync(path.join(tmpdir(), 'nodespace-canvas-benchmark-')));
  const graphs = path.join(root, 'graphs');
  const profile = path.join(root, 'profile');
  try {
    for (const directory of [graphs, profile, path.join(root, 'documents')]) fs.mkdirSync(directory);
    fs.writeFileSync(path.join(graphs, '0000-Blank.json'), JSON.stringify({ nodes: [], edges: [], settings: { layoutMode: 'auto' } }));
    for (const count of sizes) {
      const nodes = Array.from({ length: count }, (_, index) => ({
        id: 'n' + index,
        label: 'Notebook ' + index,
        x: (index % 24 - 12) * 100,
        y: (Math.floor(index / 24) - 4) * 100,
        headingLevel: index % 19 === 0 ? 2 : index % 6 === 0 ? 3 : 5,
        tags: ['Work ' + Math.floor(index / 70)],
        note: index % 10 === 0 ? 'Context for this note and its relation to work.' : '',
      }));
      const edges = [];
      for (let index = 1; index < count; index++) {
        const target = 'n' + index;
        edges.push({ source: 'n' + Math.floor((index - 1) / 3), target, kind: 'hierarchy' });
        if (index >= 13) {
          edges.push({ source: 'n' + (index - 13), target, kind: 'link', ...(index % 7 === 0 ? { label: 'related' } : {}) });
        }
      }
      fs.writeFileSync(path.join(graphs, graphFile(count)), JSON.stringify({ nodes, edges, settings: { layoutMode: 'auto' } }));
    }
    fs.writeFileSync(path.join(profile, 'config.json'), JSON.stringify({ folderPath: graphs }));
    const child = spawnSync(require('electron'), [__filename], {
      env: {
        ...process.env,
        NODESPACE_CANVAS_FIXTURE: root,
        NODESPACE_CANVAS_ENTRY: entry,
        NODESPACE_CANVAS_HARDWARE: hardware ? '1' : '0',
      },
      stdio: 'inherit',
      windowsHide: true,
      timeout: 90_000,
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0);
  } finally {
    if (path.dirname(root) === path.resolve(tmpdir()) && path.basename(root).startsWith('nodespace-canvas-benchmark-')) {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}

function sampleFrames() {
  const intervals = [];
  let previous;
  function collect(time) {
    if (previous !== undefined) intervals.push(time - previous);
    previous = time;
    frame = requestAnimationFrame(collect);
  }
  let frame = requestAnimationFrame(collect);
  window.stopCanvasBenchmark = () => {
    cancelAnimationFrame(frame);
    intervals.sort((a, b) => a - b);
    return {
      frames: intervals.length,
      p50: Math.round(intervals[Math.floor(intervals.length * .5)]),
      p90: Math.round(intervals[Math.floor(intervals.length * .9)]),
      max: Math.round(intervals.at(-1)),
      over50: intervals.filter(interval => interval > 50).length,
    };
  };
}

function savedCamera(file) {
  const key = Object.keys(localStorage).find(item => item.startsWith('fg-space-viewports-v1'));
  return key ? JSON.parse(localStorage.getItem(key))[JSON.stringify([0, file])] ?? null : null;
}

async function runDesktop() {
  const electron = require('electron');
  const { app, BrowserWindow } = electron;
  const fixture = process.env.NODESPACE_CANVAS_FIXTURE;
  app.setPath('userData', path.join(fixture, 'profile'));
  app.setPath('documents', path.join(fixture, 'documents'));
  if (process.env.NODESPACE_CANVAS_HARDWARE !== '1') {
    app.commandLine.appendSwitch('use-angle', 'swiftshader');
    app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  }
  const hiddenWindows = { ...electron, BrowserWindow: class extends BrowserWindow {
    constructor(options) {
      super({ ...options, width: 1360, height: 900, show: false,
        webPreferences: { ...options.webPreferences, offscreen: true, backgroundThrottling: false } });
    }
  } };
  const entry = path.join(project, 'electron', 'main.cjs');
  const requireFromMain = createRequire(entry);
  const originalMain = fs.readFileSync(entry, 'utf8');
  const defaultEntry = "path.join(__dirname, '..', 'dist', 'index.html')";
  assert.ok(originalMain.includes(defaultEntry), 'Update the benchmark hook for the renderer entry point');
  const source = originalMain.replace(defaultEntry, JSON.stringify(process.env.NODESPACE_CANVAS_ENTRY));
  new Function('require', '__dirname', source)(name => name === 'electron' ? hiddenWindows : requireFromMain(name), path.dirname(entry));
  await app.whenReady();
  const window = BrowserWindow.getAllWindows()[0];
  const run = script => window.webContents.executeJavaScript(script);
  const wait = async (condition, label) => {
    for (let attempt = 0; attempt < 250; attempt++) {
      if (await run(condition)) return;
      await delay(36);
    }
    throw Error(label + ' did not become ready');
  };
  await window.webContents.debugger.attach('1.3');
  const send = (type, x, y, extra) => window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...extra });
  await wait('!!document.querySelector(".ns-home[open] canvas, .ns-home[open] button[data-space-id]")', 'Workbench');
  const renderer = await run('(() => { const canvas = document.querySelector("canvas"); '
    + 'const gl = canvas?.getContext("webgl2") ?? canvas?.getContext("webgl"); '
    + 'const info = gl?.getExtension("WEBGL_debug_renderer_info"); '
    + 'return gl && (info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); })()');
  assert.ok(renderer, 'The WebGL renderer could not be verified');
  console.log(JSON.stringify({ renderer, hardwareRequested: process.env.NODESPACE_CANVAS_HARDWARE === '1' }));
  for (const count of sizes) {
    const file = graphFile(count);
    const cover = 'document.querySelector(' + JSON.stringify('.ns-home[open] button[data-space-id="' + file + '"]') + ')';
    await wait('!!' + cover, file);
    const openStart = performance.now();
    await run(cover + '.click(); true');
    const countText = JSON.stringify(count + ' 节点');
    await wait('!document.querySelector(".ns-home[open], .ns-home.is-departing, .fg-workbench-handoff") && '
      + 'document.querySelector(".fg-status-line")?.textContent.startsWith(' + countText + ')', 'Canvas');
    const openMs = Math.round(performance.now() - openStart);
    const camera = () => run('(' + savedCamera.toString() + ')(' + JSON.stringify(file) + ')');
    const anchor = await run('(() => { const bounds = document.querySelector("canvas").getBoundingClientRect(); '
      + 'return {x:Math.round(bounds.left+12),y:Math.round(bounds.top+bounds.height*.88)}; })()');
    const { x, y } = anchor;
    await send('mouseWheel', x, y, { deltaY: -8, deltaX: 0 });
    await delay(450);
    let pan;
    let panCamera;
    // A newly activated offscreen surface can drop the first mouse press.
    for (let attempt = 0; attempt < 3; attempt++) {
      const initial = await camera();
      await run('(' + sampleFrames.toString() + ')(); true');
      await send('mouseMoved', x, y);
      await send('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
      for (let step = 1; step <= 36; step++) {
        await send('mouseMoved', x + step * 4, y - Math.round(step * 1.6), { button: 'left', buttons: 1 });
        await delay(12);
      }
      await send('mouseReleased', x + 144, y - 58, { button: 'left', clickCount: 1 });
      pan = await run('stopCanvasBenchmark()');
      // The debounced write follows viewport inertia, which lasts longer on
      // the lighter graphs. Capture motion frames above and verify separately.
      for (let check = 0; check < 25; check++) {
        await delay(100);
        panCamera = await camera();
        if (panCamera && initial && Math.hypot(initial.centerX - panCamera.centerX, initial.centerY - panCamera.centerY) > 10) break;
        panCamera = undefined;
      }
      if (panCamera) break;
      pan = undefined;
    }
    assert.ok(pan && pan.frames > 3 && panCamera, 'No measured pan reached the viewport');
    await run('(' + sampleFrames.toString() + ')(); true');
    for (let step = 0; step < 20; step++) {
      await send('mouseWheel', x + 140, y - 58, { deltaY: -37, deltaX: 0 });
      await delay(22);
    }
    await delay(280);
    const zoom = await run('stopCanvasBenchmark()');
    const zoomCamera = await camera();
    assert.ok(zoom.frames > 3 && zoomCamera?.scale > panCamera.scale, 'No measured zoom reached the viewport');
    console.log(JSON.stringify({ nodes: count, openMs, pan, zoom }));
    await run('document.querySelector(".fg-workbench-trigger").click(); true');
  }
  window.destroy();
  app.quit();
}

if (process.versions.electron) {
  runDesktop().catch(error => {
    console.error(error);
    require('electron').app.exit(1);
  });
} else {
  launchFixture();
}
