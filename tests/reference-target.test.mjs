import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/reference-target.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { resolveReferenceTarget } = await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);

const node = (id, sourceRef) => ({ id, sourceRef });

test('block-only reference skips cards that have no heading', () => {
  const nodes = [node('first', { line: 1 }), node('right', { block: 'wanted', line: 8 })];
  for (const order of [nodes, [...nodes].reverse()]) {
    assert.equal(resolveReferenceTarget(order, { block: 'wanted' }).target.id, 'right');
  }
  assert.equal(resolveReferenceTarget(nodes, { block: 'missing', line: 1 }).status, 'missing');
});

test('full heading path beats earlier duplicate simple title independent of order', () => {
  const nodes = [
    node('a', { heading: '结论', headingPath: 'A#结论', line: 2 }),
    node('b', { heading: '结论', headingPath: 'B#结论', line: 8 }),
  ];
  for (const order of [nodes, [...nodes].reverse()]) {
    assert.equal(resolveReferenceTarget(order, { headingPath: 'B#结论', heading: '结论', line: 2 }).target.id, 'b');
    assert.equal(resolveReferenceTarget(order, { heading: '结论' }).status, 'ambiguous');
    assert.equal(resolveReferenceTarget(order, { headingPath: 'C#结论', heading: '结论' }).status, 'missing');
  }
});

test('heading ancestry uses a delimiter and line-only targets require unique matches', () => {
  const nodes = [
    node('wrong', { headingPath: 'AB#结论', line: 1 }),
    node('right', { headingPath: 'A#B#结论', line: 8 }),
    node('duplicate', { line: 1 }),
  ];
  assert.equal(resolveReferenceTarget(nodes, { heading: 'B#结论' }).target.id, 'right');
  assert.equal(resolveReferenceTarget(nodes, { line: 8 }).target.id, 'right');
  assert.equal(resolveReferenceTarget(nodes, { line: 1 }).status, 'ambiguous');
  assert.equal(resolveReferenceTarget(nodes, {}).status, 'missing');
});