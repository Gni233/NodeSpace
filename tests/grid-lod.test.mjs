import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadGridLod() {
  const source = await readFile(path.join(root, 'src', 'grid-lod.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

const grid = await loadGridLod();

test('grid LOD disappears at 0.4 and every tier fades monotonically while zooming out', () => {
  assert.deepEqual(grid.getGridLodLevels(0.39), []);
  assert.deepEqual(grid.getGridLodLevels(0.4), []);
  assert.deepEqual(grid.getGridLodLevels(0.5).map(level => level.skip), [5]);
  assert.deepEqual(grid.getGridLodLevels(0.7).map(level => level.skip), [5, 2]);
  assert.deepEqual(grid.getGridLodLevels(0.8).map(level => level.skip), [5, 2, 1]);

  const zooms = [0.4, 0.45, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
  for (const skip of [5, 2, 1]) {
    const alphas = zooms.map(zoom => grid.getGridLodLevels(zoom).find(level => level.skip === skip)?.alpha ?? 0);
    for (let index = 1; index < alphas.length; index++) {
      assert.ok(alphas[index] >= alphas[index - 1], `skip ${skip} at zoom ${zooms[index]}`);
    }
  }
});

test('every grid density remains anchored to the immutable world origin', () => {
  for (const skip of [1, 2, 5]) {
    const spacing = 30 * skip;
    for (const min of [-913, -31, -1, 0, 17, 899]) {
      const start = grid.alignedGridStart(min, 30, skip);
      assert.equal(Math.abs(start % spacing), 0);
      assert.ok(start <= min - spacing);
    }
  }
});

test('monotonic grid tiers stay within a small point budget at desktop size', () => {
  for (const zoom of [0.17, 0.4, 0.7, 1, 2]) {
    assert.ok(grid.estimateGridPointCount(1200, 800, 30, zoom) < 4000, `zoom ${zoom}`);
  }
});

test('grid primitives never shrink into the sub-pixel shimmer range', () => {
  for (const zoom of [0.16, 0.25, 0.4, 0.7, 1, 2]) {
    const dotWorldRadius = grid.gridWorldSize(1.5, zoom, 0.85);
    const lineWorldWidth = grid.gridWorldSize(0.5, zoom, 0.55);
    assert.ok(dotWorldRadius * zoom >= 0.85 - 1e-9);
    assert.ok(lineWorldWidth * zoom >= 0.55 - 1e-9);
  }
  assert.equal(grid.gridWorldSize(1.5, 2, 0.85), 1.5);
});

test('hidden grids skip node scans and graphics work but reveal again with their original spacing', async () => {
  const tally = { allocations: 0, clears: 0, nodeReads: 0 };
  class Graphics {
    constructor() { tally.allocations++; this.dots = []; }
    clear() { tally.clears++; this.dots = []; }
    circle(x, y) { this.dots.push([x, y]); return this; }
    fill() { return this; }
    moveTo() { return this; }
    lineTo() { return this; }
    stroke() { return this; }
    removeFromParent() { this.parent.removeChildAt(this.parent.children.indexOf(this)); }
    destroy() {}
  }
  class Text {
    anchor = { set() {} };
    position = { set() {} };
    destroy() {}
  }
  const layer = {
    children: [],
    addChild(child) { this.children.push(child); child.parent = this; },
    removeChildAt(index) { this.children.splice(index, 1); },
  };
  const getVisibleBounds = (width, height, { x, y, k }) => ({
    minX: -x / k, minY: -y / k, maxX: (width - x) / k, maxY: (height - y) / k,
  });
  const source = (await readFile(path.join(root, 'src', 'pixi-grid.ts'), 'utf8'))
    .replace(/^import .*\r?\n/gm, '').replaceAll('export function ', 'function ');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const dependencies = { Graphics, Text, getVisibleBounds, ...grid };
  const updateGrid = new Function(...Object.keys(dependencies), `${compiled}\n return updateGrid;`)(...Object.values(dependencies));
  const nodes = [{ get x() { tally.nodeReads++; return 0; }, y: 0 }];
  const update = (k, x, opts = {}) => updateGrid(layer, 640, 480, {
    gridVis: true, gridMode: 'dot', axisVis: false, axisTicks: true, gridSp: 30, gridWidth: 0.5,
    nodes, transform: { x, y: 200, k }, ...opts,
  });

  for (const x of [25, 43, 80, 145, 340]) {
    update(.24, x);
    update(.59, x, { gridVis: false });
  }
  assert.deepEqual(tally, { allocations: 0, clears: 0, nodeReads: 0 });

  update(.59, 300);
  const visible = layer.children[0].dots;
  assert.ok(visible.length > 5);
  assert.ok(layer.children.some(child => child instanceof Text));
  const painted = { ...tally };
  update(.24, 300);
  update(.24, 367);
  assert.equal(layer.children.length, 0, 'leave neither graphics nor old tick labels in the overview');
  assert.deepEqual(tally, painted);

  update(.24, 367, { axisVis: true });
  assert.deepEqual(layer.children[0].dots, [[0, 0]]);
  assert.equal(tally.nodeReads, painted.nodeReads, 'an origin marker does not need node influence');
  update(.59, 300);
  assert.deepEqual(layer.children[0].dots, visible);
});
