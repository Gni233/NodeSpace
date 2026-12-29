import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { nodeRadiusModuleUrl } from './helpers/node-radius-module.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadTextQuality() {
  const [source, zoomSource] = await Promise.all([
    readFile(path.join(root, 'src', 'pixi-text-quality.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'semantic-zoom.ts'), 'utf8'),
  ]);
  const zoomOutput = ts.transpileModule(zoomSource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const zoomUrl = `data:text/javascript;base64,${Buffer.from(zoomOutput).toString('base64')}`;
  const output = ts.transpileModule(source.replace("'./semantic-zoom'", `'${zoomUrl}'`), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('world-space labels use stable mipmapped linear sampling', async () => {
  const { WORLD_TEXT_SAMPLING } = await loadTextQuality();
  assert.equal(WORLD_TEXT_SAMPLING.autoGenerateMipmaps, true);
  assert.equal(WORLD_TEXT_SAMPLING.roundPixels, true);
  assert.deepEqual(WORLD_TEXT_SAMPLING.textureStyle, {
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
});

test('semantic paragraph detail stays absent at tiny zoom and fades in near reading scale', async () => {
  const { semanticBodyDetailAlpha, semanticBodyScale, semanticReferenceBodyDetailAlpha, semanticReferenceBodyScale } = await loadTextQuality();
  assert.equal(semanticBodyDetailAlpha(0.28), 0);
  assert.ok(semanticBodyDetailAlpha(0.39) > 0.45);
  assert.equal(semanticBodyDetailAlpha(0.48), 1);
  assert.equal(semanticBodyDetailAlpha(Number.NaN), 1);
  assert.equal(semanticBodyScale(0.3), 1.8);
  assert.equal(semanticBodyScale(0.5), 1.4);
  assert.equal(semanticBodyScale(0.7), 1);
  assert.equal(semanticBodyScale(Number.NaN), 1);
  assert.equal(semanticReferenceBodyDetailAlpha(0.2), 0);
  assert.ok(semanticReferenceBodyDetailAlpha(0.3) > 0.35);
  assert.equal(semanticReferenceBodyDetailAlpha(0.38), 1);
  assert.equal(semanticReferenceBodyDetailAlpha(Number.NaN), 1);
  assert.equal(semanticReferenceBodyScale(0.3), 2.2);
  assert.equal(semanticReferenceBodyScale(0.5), 1.4);
  assert.equal(semanticReferenceBodyScale(0.7), 1);
  assert.equal(semanticReferenceBodyScale(Number.NaN), 1);
});

test('semantic cards and world labels opt into the shared low-zoom policy', async () => {
  const [nodes, scene, edges, main] = await Promise.all([
    readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-semantic-scene.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-edges.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
  ]);
  assert.match(nodes, /const text = new Text\(\{[\s\S]*?\.\.\.WORLD_TEXT_SAMPLING/);
  assert.match(nodes, /isReferenceCard \? WORLD_TEXT_SAMPLING : \{\}/);
  assert.match(nodes, /semanticBodyScale\(zoom\)/);
  assert.match(nodes, /semanticReferenceBodyScale\(zoom\)/);
  assert.match(nodes, /fitCardExcerpt\(view\.excerpt, visibleCharacters\)/);
  assert.match(nodes, /semanticReferenceBodyDetailAlpha\(zoom\)[\s\S]*?: semanticBodyDetailAlpha\(zoom\)/);
  assert.match(nodes, /export function updateSemanticBodiesForViewport/);
  assert.match(nodes, /export function updateSemanticViewportDetails/);
  assert.doesNotMatch(nodes, /semanticCardTransitionFrame|semanticBodyAllowed/);
  assert.match(nodes, /_semanticBodyViewport/);
  assert.match(nodes, /state\.spaceReferencePreview \|\| state\.resourceReferencePreview \|\| card\.excerpt/);
  assert.match(scene, /resolution: LABEL_RESOLUTION,\s*\.\.\.WORLD_TEXT_SAMPLING/g);
  assert.match(edges, /new Text\(\{ text: captionText, style: labelStyle, \.\.\.WORLD_TEXT_SAMPLING \}\)/);
  assert.match(main, /semanticZoom: st\.activeMode === 'auto' \? pixi\.viewport\.scale\.x : undefined/);
});

test('compact plain text shares exact line widths only within the current draw', async () => {
  const source = await readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8');
  const start = source.indexOf('let compactTitleContext:');
  const end = source.indexOf('export function createNodeSprite', start);
  const { outputText } = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  const pending = [], queries = [];
  const context = { font: '', measureText(value) {
    queries.push([this.font, value]);
    return { width: 14, actualBoundingBoxLeft: 3, actualBoundingBoxRight: this.font === 'bold' ? 24 : 16 };
  } };
  const measure = new Function('document', 'queueMicrotask', 'fontStringFromTextStyle', 'CanvasTextMetrics',
    `${outputText}\nreturn measureCompactTitleLine;`)(
    { createElement: () => ({ getContext: () => context }) }, callback => pending.push(callback),
    style => style.font, { measureText: () => ({ width: 41 }) },
  );
  const regular = { font: 'regular' }, bold = { font: 'bold' };
  assert.equal(measure(regular)('AV'), 19);
  assert.equal(measure(bold)('AV'), 27);
  assert.equal(measure(regular)('AV'), 19);
  assert.deepEqual(queries, [['regular', 'AV'], ['bold', 'AV']]);
  assert.equal(pending.length, 1);
  pending.shift()();
  assert.equal(measure(regular)('AV'), 19);
  assert.equal(queries.length, 3);
  assert.equal(measure({ ...regular, letterSpacing: 2 })('AV'), 41);
  assert.equal(measure({ ...regular, dropShadow: { distance: 2 } })('AV'), 41);
  assert.equal(queries.length, 3);
});

test('viewport title compensation reuses text textures, respects label space, and resets for card headers', async () => {
  const { semanticZoomProfile } = await (async () => {
    const source = await readFile(path.join(root, 'src', 'semantic-zoom.ts'), 'utf8');
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
  })();
  const source = await readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8');
  const file = ts.createSourceFile('pixi-nodes.ts', source, ts.ScriptTarget.ES2022, true);
  const declaration = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'updateSemanticViewportDetails');
  const output = ts.transpileModule(declaration.getText(file).replace('export ', ''), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const { NODE_TITLE_VISIBLE_ALPHA } = await import(nodeRadiusModuleUrl);
  const update = new Function('semanticZoomProfile', 'updateSemanticBodyViewport', 'updateSpacePortalViewport', 'NODE_TITLE_VISIBLE_ALPHA',
    `${output}\nreturn updateSemanticViewportDetails;`)(semanticZoomProfile, () => false, () => false, NODE_TITLE_VISIBLE_ALPHA);
  let scaleWrites = 0;
  const label = { text: '窗边的光', style: { fontSize: 13 }, alpha: 1, visible: true,
    scale: { x: 1, set(value) { this.x = value; scaleWrites++; } } };
  const sprite = { label, _semanticTitleViewport: { baseAlpha: 1, nodeForm: true, maxScale: 1.5 } };
  assert.equal(update(sprite, 0.7), true);
  assert.equal(label.scale.x, 1.4);
  assert.equal(update(sprite, 0.701), false);
  assert.equal(scaleWrites, 1);
  assert.equal(label.style.fontSize, 13);
  assert.equal(label.text, '窗边的光');
  sprite._semanticTitleViewport.maxScale = 1.1;
  update(sprite, 0.6);
  assert.equal(label.scale.x, 1.1);
  sprite._semanticTitleViewport.nodeForm = false;
  update(sprite, 0.6);
  assert.equal(label.scale.x, 1);
  sprite._semanticTitleViewport.selected = true;
  sprite._semanticTitleViewport.nodeForm = true;
  update(sprite, 0.2);
  assert.equal(label.alpha, 1);
  assert.equal(label.visible, true);
  assert.equal(label.scale.x, 1.1);
  sprite._semanticTitleViewport.selected = false;
  update(sprite, 0.2);
  assert.equal(label.alpha, 0);
  assert.equal(label.visible, false);
  const title = sprite._semanticTitleViewport;
  title.priority = 'detail';
  update(sprite, .32);
  assert.equal(label.alpha, 0);
  title.priority = 'branch';
  update(sprite, .32);
  const branch = label.alpha;
  assert.ok(branch > 0 && label.visible);
  title.priority = 'neighbor';
  update(sprite, .32);
  assert.ok(label.alpha > branch);
  assert.equal(label.text, '窗边的光');
});
