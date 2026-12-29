import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createRequire } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/reading-routes.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const { createReadingRouteMemory, routeCamera, routeStopIndex } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

const stop = (nodeId, label = nodeId) => ({ nodeId, label });

test('routes are isolated by workspace and move with their graph while keeping independent orders', () => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, data) => entries.set(key, data) };
  let scope = 'first';
  const memory = createReadingRouteMemory(storage, () => scope);
  memory.save('图.json', { id: 'a', title: '验证', stops: [stop('question'), stop('source'), stop('result')] });
  memory.save('图.json', { id: 'b', title: '复核', stops: [stop('result'), stop('source')] });
  const [first, second] = memory.list('图.json');
  assert.deepEqual(first.stops.map(item => item.nodeId), ['question', 'source', 'result']);
  assert.deepEqual(second.stops.map(item => item.nodeId), ['result', 'source']);
  first.stops.reverse();
  assert.equal(memory.list('图.json')[0].stops[0].nodeId, 'question');
  assert.equal(memory.save('图.json', first), true);
  scope = 'second';
  assert.deepEqual(memory.list('图.json'), []);
  scope = 'first';
  assert.equal(memory.move('图.json', '文件夹/改名.json'), true);
  assert.deepEqual(memory.list('图.json'), []);
  assert.deepEqual(memory.list('文件夹/改名.json'), [first, second]);
  assert.equal(memory.remove('文件夹/改名.json', first.id), true);
  assert.deepEqual(memory.list('文件夹/改名.json'), [second]);
  assert.equal(memory.remove('文件夹/改名.json'), true);
  assert.deepEqual(memory.list('文件夹/改名.json'), []);
});

test('stops skip absent nodes and saved views follow a node when its position changes', () => {
  const route = { id: 'a', title: '观察', stops: [stop('first'), stop('removed'), stop('last')] };
  const exists = id => id !== 'removed';
  assert.equal(routeStopIndex(route, 0, 1, exists), 2);
  assert.equal(routeStopIndex(route, 2, -1, exists), 0);
  assert.equal(routeStopIndex(route, 2, 1, exists), -1);
  const view = { offsetX: 29, offsetY: -20, scale: 1.23 };
  assert.deepEqual(routeCamera({ x: 100, y: 240 }, view, 1), { x: 129, y: 220, scale: 1.23 });
  assert.deepEqual(routeCamera({ x: 270, y: -28 }, view, 4), { x: 299, y: -48, scale: 1.23 });
  assert.deepEqual(routeCamera({ x: 270, y: -28 }, { ...view, scale: -1 }, 4), { x: 270, y: -28, scale: 1.8 });
});
