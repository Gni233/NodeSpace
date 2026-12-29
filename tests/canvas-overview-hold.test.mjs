import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/canvas-overview-hold.ts', import.meta.url), 'utf8');
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { bindOverviewHold } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);

class Surface extends EventTarget {
  captured = null;
  closest() { return null; }
  setPointerCapture(id) { this.captured = id; }
  hasPointerCapture(id) { return this.captured === id; }
  releasePointerCapture() { this.captured = null; }
}

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const keys = ['window', 'document', 'HTMLElement'];
  const prior = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const host = new EventTarget(), document = new EventTarget(), map = new Surface(), focused = new Surface();
  document.activeElement = focused;
  for (const [index, value] of [host, document, Surface].entries()) {
    Object.defineProperty(globalThis, keys[index], { configurable: true, value });
  }
  t.after(() => keys.forEach((key, index) => {
    if (prior[index]) Object.defineProperty(globalThis, key, prior[index]);
    else delete globalThis[key];
  }));
  const updates = [];
  const hold = bindOverviewHold(map, {
    preview(point, focus, dragging) { updates.push({ point, focus, dragging }); return true; },
    finish(restoreFocus) { updates.push({ restoreFocus }); },
  });
  const send = (target, type, properties = {}) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
    detail: 1, button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: 30, clientY: 40, ...properties,
  }));
  return { updates, hold, send, map, host, focused };
}

test('mouse hold previews, scrubs, restores prior focus and suppresses the resulting click', t => {
  const { updates, send, map, host, focused } = setup(t);
  send(map, 'pointerdown');
  t.mock.timers.tick(100);
  assert.deepEqual(updates, []);
  t.mock.timers.tick(300);
  assert.equal(map.captured, 1);
  send(host, 'pointermove', { clientX: 76, clientY: 32 });
  send(host, 'pointerup');
  assert.deepEqual(updates, [{ point: { x: 30, y: 40 }, focus: focused, dragging: false },
    { point: { x: 76, y: 32 }, focus: focused, dragging: true }, { restoreFocus: true }]);
  assert.equal(map.captured, null);
  assert.equal(send(map, 'click'), false);
  assert.equal(send(map, 'click', { detail: 0 }), true);
});

test('a quick tap enters the ordinary click path, and a drag cancels the pending hold', t => {
  const { updates, send, map, host } = setup(t);
  send(map, 'pointerdown');
  send(host, 'pointerup');
  assert.equal(send(map, 'click'), true);
  send(map, 'pointerdown');
  send(host, 'pointermove', { clientX: 55 });
  t.mock.timers.tick(500);
  send(host, 'pointerup');
  assert.equal(send(map, 'click'), false);
  send(map, 'pointerdown', { pointerType: 'touch' });
  t.mock.timers.tick(500);
  assert.equal(send(map, 'click'), true);
  assert.deepEqual(updates, []);
});

test('cancelling an armed preview via escape or focus loss still suppresses the release click', t => {
  const { updates, hold, send, map, host } = setup(t);
  send(map, 'pointerdown');
  t.mock.timers.tick(500);
  assert.equal(hold.cancel(true), true);
  send(host, 'pointerup');
  assert.deepEqual(updates.at(-1), { restoreFocus: true });
  assert.equal(send(map, 'click'), false);
  send(map, 'pointerdown');
  t.mock.timers.tick(500);
  send(host, 'blur');
  assert.deepEqual(updates.at(-1), { restoreFocus: false });
  assert.equal(send(map, 'click'), false);
});
