import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/node-note-preview-geometry.ts', import.meta.url), 'utf8');
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { computeNodeNoteReadingRange } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);
const pane = { left: 0, right: 392, top: 52, bottom: 760 };

test('touch notes at the bottom of the pane open in the nearest clear range above the controls', () => {
  const inspector = { left: 251, right: 383, top: 638, bottom: 682 };
  const dock = { left: 62, right: 330, top: 690, bottom: 750 };
  const expected = { top: 52, bottom: 634 };
  assert.deepEqual(computeNodeNoteReadingRange(pane, 711, [dock, inspector]), expected);
  assert.deepEqual(computeNodeNoteReadingRange(pane, 100, [dock, inspector]), expected);
});

test('a clear range containing the anchor keeps the preview beside the node if it can fit', () => {
  const inspector = { left: 250, right: 380, top: 400, bottom: 450 };
  assert.deepEqual(computeNodeNoteReadingRange(pane, 600, [inspector]), { top: 454, bottom: 760 });
});

test('chooses the nearest clear range if controls squeeze the anchor between them', () => {
  const inspector = { left: 250, right: 380, top: 270, bottom: 370 };
  const dock = { left: 62, right: 330, top: 440, bottom: 500 };
  assert.deepEqual(computeNodeNoteReadingRange(pane, 382, [inspector, dock]), { top: 52, bottom: 266 });
  assert.deepEqual(computeNodeNoteReadingRange(pane, 424, [inspector, dock]), { top: 504, bottom: 760 });
});

test('clips controls to the current pane and requires enough room after the preview insets', () => {
  const viewport = { ...pane, top: 100, bottom: 300 };
  const adjacentPaneControl = { left: 392, right: 690, top: 100, bottom: 300 };
  const inspector = { left: 250, right: 380, top: 0, bottom: 200 };
  assert.deepEqual(computeNodeNoteReadingRange(viewport, 270, [inspector, adjacentPaneControl]), { top: 204, bottom: 300 });
  assert.equal(computeNodeNoteReadingRange({ ...viewport, bottom: 299 }, 270, [inspector, adjacentPaneControl]), null);
});
