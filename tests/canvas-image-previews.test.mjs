import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  stdin: {
    contents: "export { createCanvasImagePreviews, placeCanvasImage } from './src/canvas-image-previews'; export { imagePreviewDimensions, imagePreviewSource, readImageFileRevision } from './src/image-preview-cache';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  loader: { '.css': 'empty' }, bundle: true, platform: 'node', format: 'esm', write: false,
});
const { createCanvasImagePreviews, placeCanvasImage, imagePreviewDimensions, imagePreviewSource, readImageFileRevision } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

test('photo previews keep landscape and portrait proportions and honor native file names', () => {
  assert.deepEqual(imagePreviewDimensions(1600, 900, 173, 136), { width: 173, height: 97 });
  assert.deepEqual(imagePreviewDimensions(900, 1600, 173, 136), { width: 77, height: 136 });
  assert.deepEqual(imagePreviewSource('C:\\Notes\\雨 #05%.png'), {
    kind: 'local', path: 'c:/Notes/雨 #05%.png', value: 'file:///c:/Notes/%E9%9B%A8%20%2305%25.png',
  });
  assert.equal(imagePreviewSource('nodespace-attachment:local').kind, 'stored');
  assert.equal(imagePreviewSource('https://app.test/_capacitor_content_/image', 'https://app.test').kind, 'local');
  assert.equal(imagePreviewSource('https://example.test/_capacitor_content_/image', 'https://app.test').kind, 'remote');
  assert.equal(imagePreviewSource('data:text/html;base64,AA=='), undefined);
});

test('a different file revision changes only the local image request query', async () => {
  const file = imagePreviewSource('C:\\Notes\\雨 #05%.jpg');
  const stat = async path => {
    assert.equal(path, 'c:/Notes/雨 #05%.jpg');
    return { size: 26000, mtime: 1000, ctime: 1100 };
  };
  const before = await readImageFileRevision(file, stat);
  assert.deepEqual(await readImageFileRevision(file, stat), before);
  const after = await readImageFileRevision(file, async path => ({ ...await stat(path), ctime: 1200 }));
  assert.notEqual(before.url, after.url);
  assert.equal(new URL(after.url).pathname, new URL(file.value).pathname);
  assert.equal(new URL(after.url).searchParams.get('ns-preview'), after.version);
  assert.deepEqual(await readImageFileRevision(file, async () => ({ error: 'unavailable' })), { url: file.value, version: undefined });
  assert.equal(await readImageFileRevision(file, async () => null), null);
});

test('image placement avoids neighboring titles, and automatic previews leave strokes clear', () => {
  const frame = { left: 0, right: 500, top: 30, bottom: 360 };
  const node = { left: 220, right: 270, top: 130, bottom: 180 };
  const below = { left: 194, top: 194, right: 278, bottom: 220 };
  const right = { left: 280, top: 100, right: 400, bottom: 310 };
  const strokes = [[{ x: 0, y: 155 }, { x: 260, y: 155 }]];
  assert.deepEqual(placeCanvasImage(node, 100, 68, frame, [], [], false), { left: 195, top: 190, right: 295, bottom: 258 });
  assert.deepEqual(placeCanvasImage(node, 100, 68, frame, [below, right], strokes, false), { left: 110, top: 52, right: 210, bottom: 120 });
  const above = { left: 100, top: 34, right: 297, bottom: 115 };
  assert.equal(placeCanvasImage(node, 100, 68, frame, [below, right, above], strokes, false), undefined);
  const selected = placeCanvasImage(node, 100, 68, frame, [below, right, above], strokes, true);
  assert.equal(selected.right, 210);
});

function previewFixture(t, load) {
  function element() {
    let parent;
    const children = [];
    const style = new Map();
    style.setProperty = style.set.bind(style);
    return {
      children, dataset: {}, style, hidden: false,
      get firstElementChild() { return children[0]; },
      append(child) { child.connect(this); children.push(child); },
      connect(host) { parent = host; },
      remove() { parent.children.splice(parent.children.indexOf(this), 1); },
      replaceChildren(...items) { children.splice(0, children.length, ...items); },
      toggleAttribute() {}, setAttribute() {},
    };
  }
  const callbacks = new Map();
  let frame = 0;
  const previousDocument = globalThis.document;
  const previousRequestFrame = globalThis.requestAnimationFrame;
  const previousCancelFrame = globalThis.cancelAnimationFrame;
  globalThis.document = { createElement: element };
  globalThis.requestAnimationFrame = callback => { callbacks.set(++frame, callback); return frame; };
  globalThis.cancelAnimationFrame = id => callbacks.delete(id);
  const host = element();
  const preview = createCanvasImagePreviews(host, load);
  t.after(() => {
    preview.sync();
    globalThis.document = previousDocument;
    globalThis.requestAnimationFrame = previousRequestFrame;
    globalThis.cancelAnimationFrame = previousCancelFrame;
  });
  return {
    root: host.firstElementChild,
    draw(scene) {
      if (scene) preview.sync(scene);
      const pending = [...callbacks.values()];
      callbacks.clear();
      pending.forEach(callback => callback());
    },
  };
}

const narrowFrame = { left: 0, right: 364, top: 40, bottom: 680 };
const narrowTarget = { left: 168, right: 196, top: 315, bottom: 352 };
const narrowObstacles = [
  { left: 165, right: 199, top: 260, bottom: 290 },
  { left: 165, right: 199, top: 380, bottom: 425 },
  { left: 90, right: 116, top: 220, bottom: 500 },
  { left: 275, right: 295, top: 220, bottom: 500 },
];

test('a selected photo loads once and finds a place using its actual proportions', async t => {
  const source = imagePreviewSource('C:\\Notes\\长卷.png');
  let finish;
  const loading = new Promise(resolve => { finish = resolve; });
  const loaded = [], opened = [];
  const fixture = previewFixture(t, async (scope, requested, version) => {
    loaded.push({ scope, requested, version });
    return loading;
  });
  const target = { id: 'scan', source, version: '1', box: narrowTarget, title: '长卷', open: () => opened.push('scan') };
  const scene = { scope: 'vault', targets: [target], frame: narrowFrame, selected: true, obstacles: narrowObstacles, strokes: [] };
  assert.equal(placeCanvasImage(narrowTarget, 112, 40, narrowFrame, narrowObstacles, [], true), undefined);
  const actual = placeCanvasImage(narrowTarget, 54, 112, narrowFrame, narrowObstacles, [], true);
  assert.ok(actual);

  fixture.draw(scene);
  const [button] = fixture.root.children;
  assert.equal(button.hidden, true);
  fixture.draw(scene);
  assert.deepEqual(loaded, [{ scope: 'vault', requested: source, version: '1' }]);

  finish({ width: 220, height: 5200, source: source.value });
  await new Promise(resolve => setImmediate(resolve));
  fixture.draw();
  assert.equal(button.hidden, false);
  assert.equal(button.firstElementChild.src, source.value);
  assert.equal(button.style.get('left'), `${Math.round(actual.left)}px`);
  assert.equal(button.style.get('width'), '54px');
  assert.equal(button.style.get('height'), '112px');
  button.onclick();
  assert.deepEqual(opened, ['scan']);

  fixture.draw({ ...scene, obstacles: [narrowFrame] });
  assert.equal(button.hidden, true);
  fixture.draw(scene);
  assert.equal(fixture.root.firstElementChild, button);
  assert.equal(button.hidden, false);
  assert.equal(loaded.length, 1);
});

test('automatic photos use only available preview slots up to the existing limit', t => {
  const fixture = previewFixture(t, async () => null);
  const source = imagePreviewSource('C:\\Notes\\长卷.png');
  const targets = [0, 1, 2].map(index => ({ id: String(index), source, title: String(index), box: narrowTarget, open() {} }));
  const scene = { scope: 'vault', targets, frame: narrowFrame, selected: false, obstacles: narrowObstacles, strokes: [] };
  fixture.draw(scene);
  assert.equal(fixture.root.children.length, 0);
  fixture.draw({ ...scene, obstacles: [] });
  assert.equal(fixture.root.children.length, 2);
});
