import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = (await readFile(new URL('../src/expanded-node-title.ts', import.meta.url), 'utf8')).replace(/^import .*;\r?\n/gm, '');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { placeExpandedNodeTitle } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const frame = { left: 12, top: 62, right: 572, bottom: 430 };
const label = { left: 122, top: 180, right: 214, bottom: 209 };
const node = { left: 152, top: 140, right: 184, bottom: 174 };
const sizes = [{ width: 365, height: 50 }, { width: 246, height: 66 }, { width: 212, height: 84 }];

test('a complete node title starts on the old first line when it fits', () => {
  const title = placeExpandedNodeTitle(label, node, frame, [], sizes, 126, 18);
  assert.equal(title.left + 7, label.left);
  assert.equal(title.top + 3, label.top);
  assert.equal(title.height, sizes[0].height);
});

test('the title can use a narrower wrap beside a nearby node and the inspector', () => {
  const obstacles = [
    { left: 376, top: 184, right: 420, bottom: 234 },
    { left: 440, top: 95, right: 570, bottom: 415 },
  ];
  const title = placeExpandedNodeTitle(label, node, frame, obstacles, sizes, 126, 18);
  assert.equal(title.left + 7, label.left);
  assert.equal(title.top + 3, label.top);
  assert.equal(title.width, 246);
  assert.ok(title.right < obstacles[0].left);
});

test('a blocked line can move above the node while retaining pane and height limits', () => {
  const viewport = { ...frame, right: 350 };
  const obstacle = { left: 11, top: 184, right: 349, bottom: 429 };
  const title = placeExpandedNodeTitle(label, node, viewport, [obstacle], [{ width: 218, height: 52 }], 126, 18);
  assert.ok(title.bottom < node.top);
  assert.ok(title.left >= viewport.left && title.right <= viewport.right);
  assert.equal(title.height, 52);
});

test('an unusually long title gets bounded space for scrolling in a narrow viewport', () => {
  const viewport = { left: 10, top: 70, right: 270, bottom: 244 };
  const title = placeExpandedNodeTitle(label, node, viewport, [], [{ width: 236, height: 430 }], 126, 18);
  assert.ok(title.height >= 30 && title.height <= 126);
  assert.ok(title.top >= viewport.top && title.bottom <= viewport.bottom && title.right <= viewport.right);
});
