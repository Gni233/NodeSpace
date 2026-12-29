import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/canvas-overview.ts', import.meta.url), 'utf8');
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { createOverviewProjection, isOverviewViewpointCurrent, overviewCameraMarks, overviewViewpointName,
  placeOverviewLandmarks, projectOverviewViewpoints, readOverviewViewpoints, resolveOverviewViewpoint,
  separateOverviewCompanionMark } = await import(
  `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`
);
const point = (x, y) => ({ x, y });
const node = (x, y) => ({ x, y, radius: 9, color: '#a8563e' });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('uses the same uniform projection for drawing and clicks on wide and tall same-size graphs', () => {
  const graphs = [[node(-2100, 20), node(2450, 220)], [node(580, -2360), node(510, 1890)]];
  for (const nodes of graphs) {
    const map = createOverviewProjection(nodes, [], 268, 138);
    for (const { x, y } of nodes) {
      const onMap = map.toMap(point(x, y));
      const destination = map.toWorld(onMap);
      assert.ok(onMap.x > 15 && onMap.x < 253 && onMap.y > 15 && onMap.y < 123);
      near(destination.x, x);
      near(destination.y, y);
    }
    const origin = map.toMap(point(0, 0)), unit = map.toMap(point(1, 1));
    near(unit.x - origin.x, unit.y - origin.y);
  }
});

test('fits visible curves and handles empty and single-node maps', () => {
  assert.equal(createOverviewProjection([], [], 290, 168), null);
  assert.equal(createOverviewProjection([node(NaN, 100)], [], 290, 168), null);
  assert.equal(createOverviewProjection([node(12, 70)], [], 0, 0), null);
  const singleton = createOverviewProjection([node(12, 70)], [], 290, 168);
  assert.deepEqual(singleton.toMap(point(12, 70)), point(145, 84));
  const control = point(-105, 260);
  const route = { kind: 'quadratic', start: point(0, 0), end: point(50, 0), control };
  const map = createOverviewProjection([node(0, 0), node(50, 0)], [route], 290, 168);
  const arc = map.toMap(control);
  assert.ok(arc.x > 15 && arc.x < 275 && arc.y > 15 && arc.y < 153);
});

test('camera rectangle clips to the map and leaves an indicator when off the graph', () => {
  const map = createOverviewProjection([node(-600, -400), node(550, 450)], [], 282, 174);
  const visible = overviewCameraMarks({ left: -2000, top: -810, right: 120, bottom: 100 }, map);
  near(visible.bounds.left, 1);
  near(visible.bounds.top, 1);
  near(visible.bounds.right, map.toMap(point(120, 100)).x);
  near(visible.bounds.bottom, map.toMap(point(120, 100)).y);
  const outside = overviewCameraMarks({ left: 7000, top: -6500, right: 8000, bottom: -6300 }, map);
  assert.deepEqual(outside, { point: point(276, 6) });
});

test('coincident pane views stay readable near the map border and at high zoom', () => {
  const map = createOverviewProjection([node(-2600, -2500), node(2550, 2500)], [], 282, 174);
  const full = overviewCameraMarks({ left: -10000, top: -10000, right: 10000, bottom: 10000 }, map);
  assert.deepEqual(separateOverviewCompanionMark(full, [full], map).bounds,
    { left: 4, top: 4, right: map.width - 4, bottom: map.height - 4 });

  const detail = overviewCameraMarks({ left: 25, top: 17, right: 33, bottom: 25 }, map);
  near(detail.bounds.right - detail.bounds.left, 6);
  near(detail.bounds.bottom - detail.bounds.top, 6);
  const beside = separateOverviewCompanionMark(detail, [detail], map).bounds;
  near((beside.left + beside.right) / 2, (detail.bounds.left + detail.bounds.right) / 2);
  near(beside.right - beside.left, 12);
  assert.equal(separateOverviewCompanionMark(detail, [full], map), detail);

  const end = overviewCameraMarks({ left: 7500, top: -10000, right: 8000, bottom: -9000 }, map);
  assert.deepEqual(end.point, point(276, 6));
  assert.deepEqual(separateOverviewCompanionMark(end, [end], map).point, point(276, 14));
});

test('named landmarks avoid clustered nodes and reserve space for higher-priority structures', () => {
  const nodes = [node(-100, -90), node(100, 90), ...Array.from({ length: 18 }, (_, i) => node(28 + (i % 6) * 5, i % 3 + 4))];
  const map = createOverviewProjection(nodes, [], 290, 174);
  const nearCenter = { id: 'main', name: '实验记录', x: 20, y: 0, priority: 7 };
  const crowded = { id: 'other', name: '观察', x: 22, y: 0, priority: 1 };
  const boxes = placeOverviewLandmarks([crowded, nearCenter], nodes, map, name => name.length * 11);
  const significant = boxes.find(box => box.landmark === nearCenter);
  assert.equal(boxes[0], significant);
  assert.ok(significant.right < map.toMap(nearCenter).x, 'The first dense side is skipped');
  for (const a of boxes) {
    assert.ok(a.left >= 3 && a.top >= 3 && a.right <= map.width - 3 && a.bottom <= map.height - 3);
    for (const b of boxes) if (b !== a) {
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    }
  }
});

test('named viewpoints preserve exact cameras and skip corrupt entries from older graph files', () => {
  const sample = { id: 'field', name: '  现场\n 笔记 ', centerX: -203.125, centerY: 142.25, scale: 4.6 };
  assert.deepEqual(readOverviewViewpoints([sample, { ...sample, centerX: 120 }, { ...sample, id: 'broken', scale: 0 },
    { ...sample, id: 'bad', centerY: Infinity }, { ...sample, id: 'no-name', name: '  ' }, null]),
    [{ ...sample, name: '现场 笔记' }]);
  assert.deepEqual(readOverviewViewpoints(undefined), []);
  assert.equal(overviewViewpointName('🌿'.repeat(49)), '🌿'.repeat(48));
  const bounds = { left: sample.centerX - 175, right: sample.centerX + 175, top: sample.centerY - 100, bottom: sample.centerY + 100 };
  assert.equal(isOverviewViewpointCurrent(sample, bounds, sample.scale), true);
  assert.equal(isOverviewViewpointCurrent(sample, bounds, 2.8), false);
});

test('observations at the same center retain their own scales and the map leaves room around saved pins', () => {
  const nodes = [node(-700, 0), node(700, 0), node(0, 0)];
  const map = createOverviewProjection(nodes, [], 290, 174);
  const view = { id: 'first', name: '采样对照', centerX: 0, centerY: 0, scale: 1 };
  const viewpoints = [view, { ...view, id: 'detail', name: '采样细读', scale: 3 }, { ...view, id: 'far', centerX: 3000 }];
  const pins = projectOverviewViewpoints(viewpoints, map);
  assert.deepEqual(pins.map(pin => [pin.view.id, pin.x, pin.y, pin.view.scale]), [
    ['first', 145, 87, 1], ['detail', 145, 87, 3], ['far', 282, 87, 1],
  ]);
  const boxes = placeOverviewLandmarks([{ id: 'structure', name: '结构', x: 0, y: 0, priority: 1 }], nodes,
    map, name => name.length * 11, pins);
  assert.equal(boxes.length, 1);
  const { left, top, right, bottom } = boxes[0];
  assert.ok(right < pins[0].x - 8 || left > pins[0].x + 8 || bottom < pins[0].y - 8 || top > pins[0].y + 8);
});

test('a followed viewpoint tracks its node in world space with its original offset and zoom', () => {
  const fixed = { id: 'sampler', name: '近景', centerX: 100, centerY: -120, scale: 2.75 };
  const view = { ...fixed, anchor: { nodeId: 'root', offsetX: 60, offsetY: -20 } };
  const [loaded] = readOverviewViewpoints([view]);
  assert.deepEqual(loaded, view);
  const moved = resolveOverviewViewpoint(loaded, point(-100, 200));
  assert.deepEqual(moved, { ...view, centerX: -40, centerY: 180 });
  assert.deepEqual(resolveOverviewViewpoint(loaded, undefined), view);
  assert.deepEqual(resolveOverviewViewpoint(loaded, point(NaN, 50)), view);
  assert.deepEqual(resolveOverviewViewpoint(fixed, point(-100, 200)), fixed);
  assert.deepEqual(readOverviewViewpoints([{ ...view, anchor: { ...view.anchor, offsetY: Infinity } }]), [fixed]);
});
