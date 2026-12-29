import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const code = ts.transpileModule(await readFile(new URL('../src/edge-caption.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { edgeCaptionText, closestEdgeCaptionProgress, placeEdgeCaption, createEdgeCaptionLayout } =
  await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const hitCode = ts.transpileModule(await readFile(new URL('../src/rendered-relation-hit.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { hitRenderedRelation } = await import(`data:text/javascript;base64,${Buffer.from(hitCode).toString('base64')}`);

test('canvas captions keep a short first line and preserve whole Unicode glyphs', () => {
  assert.equal(edgeCaptionText('  引起  '), '引起');
  assert.equal(edgeCaptionText('相互影响\r\n下一段依据'), '相互影响…');
  assert.equal(edgeCaptionText('🧭'.repeat(38)), '🧭'.repeat(36) + '…');
  assert.equal(edgeCaptionText('  \n '), '');
});

test('the printed caption and the point chosen on a curve have separate stable anchors', () => {
  const samples = [
    { x: 70, y: 100, progress: .25 }, { x: 110, y: 84, progress: .5 }, { x: 150, y: 102, progress: .75 },
  ];
  const area = { left: 0, right: 220, top: 0, bottom: 170 };
  assert.equal(closestEdgeCaptionProgress(samples), .5);
  assert.equal(closestEdgeCaptionProgress(samples, { x: 148, y: 103 }), .75);
  assert.deepEqual(placeEdgeCaption(samples, .5, area, 80, 30, { x: 114, bottom: 75 }),
    { left: 74, top: 45, leader: samples[1] });
  assert.deepEqual(placeEdgeCaption(samples, .75, area, 80, 30),
    { left: 110, top: 64, leader: samples[2] });
});

test('when panning clips the preferred point, the editor follows a visible segment or holds the unfinished text in view', () => {
  const samples = [
    { x: -32, y: 33, progress: .5 }, { x: 36, y: 28, progress: .625 }, { x: 102, y: 50, progress: .75 },
  ];
  const placement = placeEdgeCaption(samples, .5, { left: 0, top: 0, right: 180, bottom: 150 }, 124, 66);
  assert.deepEqual(placement, { left: 7, top: 7, leader: samples[1] });
  assert.deepEqual(placeEdgeCaption(samples, .5, { left: 200, top: 0, right: 380, bottom: 150 }, 124, 66),
    { left: 228, top: 25, leader: undefined });
});

test('captions stay at the midpoint with room, then separate from titles, other captions, and the crossing stroke', () => {
  const sample = progress => ({ point: { x: -150 + 300 * progress, y: 0 }, tangent: { x: 300, y: 0 } });
  const horizontal = [sample(0).point, sample(1).point];
  const vertical = [{ x: 0, y: -140 }, { x: 0, y: 140 }];
  const single = createEdgeCaptionLayout([], [[0, horizontal]]);
  assert.equal(single.place(0, 44, 16, 300, sample, false).progress, .5);

  const layout = createEdgeCaptionLayout([{ left: -66, top: -27, right: -6, bottom: 27 }],
    [[0, horizontal], [1, vertical], [2, horizontal]]);
  const first = layout.place(0, 44, 16, 300, sample, false);
  assert.ok(first.displaced && first.point.x > 22 && first.bounds.left > 0);
  const second = layout.place(2, 44, 16, 300, sample, false);
  assert.ok(second && (first.bounds.bottom < second.bounds.top || first.bounds.right < second.bounds.left
    || second.bounds.right < first.bounds.left || second.bounds.bottom < first.bounds.top));
});

test('a low-zoom selected caption keeps its screen gap anchored to the painted route', () => {
  const sample = progress => ({ point: { x: 300 * progress, y: 0 }, tangent: { x: 300, y: 0 } });
  const route = [sample(0).point, sample(1).point];
  const zoom = .18;
  const placement = createEdgeCaptionLayout([], [[0, route]])
    .place(0, 225, 72, 300, sample, true, { minimumGap: 3 / zoom });
  assert.deepEqual(placement.point, sample(.5).point);
  assert.ok(Math.abs((placement.point.y - placement.bounds.bottom) * zoom - 3) < 1e-9);
  assert.equal(placement.displaced, false);
});

test('a clipped selected caption can move inside the viewport while its guide stays on the visible line', () => {
  const sample = progress => ({ point: { x: 300 * progress, y: 12 }, tangent: { x: 300, y: 0 } });
  const route = [sample(0).point, sample(1).point];
  const layout = createEdgeCaptionLayout([], [[0, route]]);
  const frame = { left: 0, right: 300, top: 16, bottom: 200 };
  const initial = layout.place(0, 80, 46, 300, sample, true, { minimumGap: 12 });
  const placeInView = pointFrame => layout.place(0, 80, 46, 300, sample, true,
    { minimumGap: 12, frame, pointFrame, reserveSpace: false });

  assert.equal(initial.bounds.bottom, 0);
  const inside = placeInView({ ...frame, top: 0 });
  assert.deepEqual(inside.point, initial.point);
  assert.equal(inside.bounds.top, 24);
  assert.equal(placeInView({ ...frame, top: 13 }), undefined);

  const title = { left: 0, right: 300, top: 20, bottom: 39 };
  const besideTitle = createEdgeCaptionLayout([title], [[0, route]])
    .place(0, 80, 46, 300, sample, true, { avoidStrokes: true, minimumGap: 12, frame, pointFrame: { ...frame, top: 0 } });
  assert.ok(besideTitle.bounds.top > title.bottom);
});

test('a fully crowded edge still has an editor anchor when selected', () => {
  const sample = progress => ({ point: { x: -70 + 140 * progress, y: 0 }, tangent: { x: 140, y: 0 } });
  const crowded = createEdgeCaptionLayout([{ left: -180, top: -60, right: 180, bottom: 65 }], []);
  assert.equal(crowded.place(0, 52, 16, 140, sample, false), undefined);
  assert.equal(crowded.place(0, 52, 16, 140, sample, true).progress, .5);

  const samples = [{ x: 55, y: 92, progress: .375 }, { x: 80, y: 81, progress: .5 }];
  const area = { left: 0, top: 0, right: 220, bottom: 170 };
  assert.deepEqual(placeEdgeCaption(samples, .375, area, 70, 24, { x: 62, bottom: 117, progress: .375 }),
    { left: 27, top: 93, leader: samples[0] });
});

test('the nearest stroke wins over caption padding and a touch tie opens only one endpoint pair', () => {
  const lane = (value, sourceId, targetId, y, caption, folded) => ({ value, sourceId, targetId, caption, folded,
    points: () => [{ x: 0, y }, { x: 200, y }] });
  const outward = lane('out', 'a', 'b', 12);
  const inward = lane('in', 'b', 'a', 0, { left: 75, top: 14, right: 125, bottom: 23 });
  const folded = lane('folded', 'a', 'b', 30, undefined, true);
  const unrelated = lane('other', 'a', 'c', 13);
  const hit = (x, y, touch, scale = 1, edges = [outward, inward, folded]) =>
    hitRenderedRelation(x, y, edges, { scale, touch, lineExpand: 6 });
  const stroke = hit(100, 12, true);
  assert.equal(stroke.item, outward, 'caption padding does not intercept a painted stroke');
  assert.equal(stroke.distance, 0);
  const label = hit(100, 16, true);
  assert.equal(label.item, inward);
  assert.equal(label.kind, 'caption');
  assert.equal(label.distance, 0);
  assert.equal(hit(48, 6, true, .5).kind, 'pair');
  assert.equal(hit(48, 3, false).item, inward);
  assert.equal(hit(48, 3, false).distance, 3);
  assert.equal(hit(48, 30, true).item, folded);
  assert.equal(hit(48, 12.5, true, 1, [outward, unrelated]).kind, 'stroke');
  assert.equal(hit(48, 100, true), undefined);
});

test('strict placements can take a little more room to keep text off an adjacent stroke', () => {
  const sample = t => ({ point: { x: t * 200, y: 0 }, tangent: { x: 1, y: 0 } });
  const routes = [0, -13, 13].map((y, index) => [index, [{ x: 0, y }, { x: 200, y }]]);
  const layout = createEdgeCaptionLayout([], routes);
  const placed = layout.place(0, 65, 17, 200, sample, false, { avoidStrokes: true, frame: { left: 0, right: 200, top: -60, bottom: 60 } });
  assert.ok(placed && placed.displaced && (placed.bounds.bottom <= -15 || placed.bounds.top >= 15));
  assert.equal(placed.point.y, 0);
});
