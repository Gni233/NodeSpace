import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { buildSync } = createRequire(import.meta.url)('esbuild');
const { outputFiles } = buildSync({
  stdin: {
    contents: "export * from './src/edge-clearance'; export { hitTestEdge } from './src/geometry/hit';",
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  platform: 'node', bundle: true, format: 'esm', write: false,
});
const { createEdgeClearance, samplePaintedEdge, hitTestEdge } =
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const line = (x1, y1, x2, y2) => ({ kind: 'line', start: { x: x1, y: y1 }, end: { x: x2, y: y2 } });
const title = (nodeId, left, top, right, bottom) => ({ kind: 'title', nodeId, left, top, right, bottom });
const route = line(-240, 0, 240, 0);
const obstacle = title('unrelated', -40, -9, 40, 9);
const plan = (obstacles, routes) => createEdgeClearance(obstacles, new Map(routes.map((route, index) => [index, { route }])));

test('an isolated title gets a short bend with a matching hit path and the original endpoints', () => {
  const shape = plan([obstacle], [route])(0, route, 'a', 'b');
  assert.equal(shape.mode, 'bend');
  const midpoint = samplePaintedEdge(route, shape, .5);
  assert.ok(Math.abs(midpoint.point.y) >= 12 && Math.abs(midpoint.point.y) <= 23);
  assert.deepEqual(samplePaintedEdge(route, shape, 0).point, route.start);
  assert.deepEqual(samplePaintedEdge(route, shape, 1).point, route.end);
  assert.deepEqual(samplePaintedEdge(route, shape, .1).point, { x: -192, y: 0 });
  assert.equal(midpoint.opacity, 1);
  const edges = [{ source: 'a', target: 'b' }];
  const painted = { renderedRoute: () => shape.points };
  assert.equal(hitTestEdge(midpoint.point.x, midpoint.point.y, edges, [], 0, painted), 0);
  assert.equal(hitTestEdge(0, 0, edges, [], 0, painted), null);
});

test('a crossing or closely parallel stroke keeps the original geometry and quiets it under the letters', () => {
  for (const nearby of [line(-100, -180, 100, 180), line(-240, 2, 240, 2)]) {
    const result = plan([obstacle], [route, nearby])(0, route, 'a', 'b');
    assert.equal(result.mode, 'fade');
    const sample = samplePaintedEdge(route, result, .5);
    assert.deepEqual(sample.point, { x: 0, y: 0 });
    assert.equal(sample.opacity, .24);
    assert.equal(samplePaintedEdge(route, result, .15).opacity, 1);
    assert.equal(samplePaintedEdge(route, result, .85).opacity, 1);
  }
});

test('a near-end title can fade alongside a separate bend without moving the end', () => {
  const endTitle = title('b', 195, -6, 229, 7);
  const result = plan([obstacle, endTitle], [route])(0, route, 'a', 'b');
  assert.equal(result.mode, 'bend');
  assert.ok(Math.abs(samplePaintedEdge(route, result, .5).point.y) > 12);
  assert.equal(samplePaintedEdge(route, result, .94).opacity, .24);
  assert.deepEqual(samplePaintedEdge(route, result, 1).point, route.end);
  const endOnly = plan([endTitle], [route])(0, route, 'a', 'b');
  assert.equal(endOnly.mode, 'fade');
  assert.deepEqual(samplePaintedEdge(route, endOnly, .5).point, { x: 0, y: 0 });
});

test('wide and close title clusters preserve the original route, and clear routes keep native geometry', () => {
  const wideTitle = title('many words', -92, -10, 93, 12);
  const cluster = [obstacle, title('next title', 45, -10, 80, 12)];
  for (const obstacles of [[wideTitle], cluster]) {
    assert.equal(plan(obstacles, [route])(0, route, 'a', 'b').mode, 'fade');
  }
  const miss = line(-200, 48, 200, 48);
  assert.equal(plan([obstacle], [miss])(0, miss, 'a', 'b'), undefined);
});
