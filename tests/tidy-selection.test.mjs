import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/layouts/tidy-selection.ts', import.meta.url), 'utf8');
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { arrangeTidyBranches, tidySelection } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);

const body = { left: -8, right: 8, top: -8, bottom: 8 };
const caption = { left: -64, right: 64, top: 10, bottom: 26 };
const node = (id, x, y, movable = true) => ({ id, x, y, movable, footprints: [body, caption] });
const moved = (nodes, positions) => nodes.map(item => ({ ...item, ...positions.get(item.id) }));

test('resolves overlapping captions while respecting pinned, outside and already clear nodes', () => {
  const nodes = [node('fixed', 0, 0, false), node('outside', 0, 55, false), node('question', 56, 0),
    node('separate', 240, 0)];
  const result = tidySelection(nodes, 8, 145);
  assert.deepEqual([...result.positions.keys()], ['question']);
  const target = result.positions.get('question');
  assert.ok(target.y < 0, 'the nearer open side above the fixed node wins over an occupied side');
  assert.ok(Math.hypot(target.x - 56, target.y) < 50);
  assert.equal(result.remaining, 0);
  assert.equal(tidySelection(moved(nodes, result.positions), 8, 145).positions.size, 0);
  assert.deepEqual(tidySelection(nodes.slice().reverse(), 8, 145), result);
});

test('prefers moving the unanchored node in a collision with an exterior connection', () => {
  const nodes = [node('loose', 0, 0), { ...node('connected', 0, 0), anchors: [{ x: 200, y: 0 }] }];
  const { positions, remaining } = tidySelection(nodes, 6, 90);
  assert.deepEqual([...positions.keys()], ['loose']);
  assert.equal(remaining, 0);
});

test('remains local, respects the grid and leaves a blocked area for the user to resolve', () => {
  const nodes = [node('fixed', 0, 0, false), node('close', 7, 3)];
  assert.deepEqual(tidySelection(nodes, 10, 5), { positions: new Map(), remaining: 1 });
  const result = tidySelection(nodes, 10, 100, 15);
  assert.equal(result.remaining, 0);
  const position = result.positions.get('close');
  assert.equal(Math.abs(position.x % 15), 0);
  assert.equal(Math.abs(position.y % 15), 0);
});

test('a branch arrangement fans real neighbors around one stationary center', () => {
  const nodes = [node('center', 0, 0, false), node('east-a', 36, -12), node('east-b', 32, 32), node('outside', -148, 10, false)];
  const selected = new Set(['center', 'east-a', 'east-b']);
  const edges = [{ source: 'center', target: 'east-a' }, { source: 'east-b', target: 'center' },
    { source: 'east-b', target: 'outside' }, { source: 'center', target: 'east-a' }];
  const branches = arrangeTidyBranches(nodes, selected, edges, 8, 140);
  assert.equal(branches.centerId, 'center');
  assert.equal(arrangeTidyBranches(nodes, selected, [edges[0], edges[3]], 8, 140), null, 'parallel lines do not count as separate branches');
  const result = tidySelection(branches.nodes, 8, 140);
  assert.ok(result.positions.size > 0);
  assert.equal(result.positions.has('center'), false);
  assert.equal(result.positions.has('outside'), false);
  assert.deepEqual(tidySelection(arrangeTidyBranches([...nodes].reverse(), selected, [...edges].reverse(), 8, 140).nodes, 8, 140), result);
  for (const [id, planned] of result.positions) {
    const original = nodes.find(node => node.id === id);
    assert.ok(Math.hypot(planned.x - original.x, planned.y - original.y) <= 140);
  }
});
