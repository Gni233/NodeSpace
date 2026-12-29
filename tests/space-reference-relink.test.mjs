import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
const ts = createRequire(import.meta.url)('typescript');
const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const compile = async path => ts.transpileModule(await readFile(new URL('../src/' + path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const source = (await compile('space-reference-relink.ts')).replace(/(['"])\.\/space-composition\1/g, JSON.stringify(asModule(await compile('space-composition.ts'))));
const { pendingSpaceReference, spaceReferenceRelinkOptions, relinkSpaceReference, prepareSpaceReferenceEdit } = await import(asModule(source));
const target = { nodes: [
  { id: 'a', label: '同名', note: '第一份资料' },
  { id: 'b', label: '同名', note: '第二份资料' },
], edges: [], groups: [], settings: { spaceFragments: { f: { id: 'f', label: '片段', nodeIds: ['b'] } } } };
function ref(kind, extra = {}) { return { provider: 'nodespace', version: 1, graph: '原空间.json', kind, ...extra }; }
test('node carrier requires explicit selection of same kind and stable node ID; unrelated pending items survive', () => {
  const original = ref('node', { nodeId: 'old-id' });
  const node = { id: 'carrier', note: '我的说明', backupReferences: { space: original, media: { reference: 'old.pdf' } } };
  assert.deepEqual(pendingSpaceReference(node), original);
  const options = spaceReferenceRelinkOptions('新空间.json', target, 'node');
  assert.equal(options.length, 2);
  assert.deepEqual(options.map(option => [option.reference.nodeId, option.preview]), [['a', '第一份资料'], ['b', '第二份资料']]);
  assert.equal(relinkSpaceReference(node, ref('space'), target), false);
  assert.equal(relinkSpaceReference(node, ref('node', { nodeId: 'missing' }), target), false);
  assert.equal(node.spaceRef, undefined);
  assert.equal(relinkSpaceReference(node, options[1].reference, target), true);
  assert.equal(node.spaceRef.graph, '新空间.json');
  assert.equal(node.spaceRef.nodeId, 'b');
  assert.equal(node.note, '我的说明');
  assert.deepEqual(node.backupReferences, { media: { reference: 'old.pdf' } });
});
test('whole space and fragment offer only compatible targets; old fragment ID is never reused by guessing', () => {
  const node = { backupReferences: { space: ref('fragment', { fragmentId: 'old' }) } };
  const fragments = spaceReferenceRelinkOptions('新空间.json', target, 'fragment');
  assert.equal(fragments.length, 1);
  assert.equal(relinkSpaceReference(node, ref('fragment', { fragmentId: 'old' }), target), false);
  assert.equal(relinkSpaceReference(node, fragments[0].reference, target), true);
  assert.equal(node.spaceRef.fragmentId, 'f');
  const whole = { backupReferences: { space: ref('space') } };
  assert.equal(relinkSpaceReference(whole, spaceReferenceRelinkOptions('新空间.json', target, 'space')[0].reference, target), true);
  assert.equal(whole.spaceRef.kind, 'space');
});

test('space preparation revalidates the exact confirmed preview before taking an undo', async () => {
  const sessionModule = asModule(await compile('reference-edit-session.ts'));
  const { createReferenceEditSession } = await import(sessionModule);
  const node = { backupReferences: { space: ref('node', { nodeId: 'old' }) } };
  const before = structuredClone(node);
  const choice = spaceReferenceRelinkOptions('新空间.json', target, 'node')[0];
  const updated = structuredClone(target);
  updated.nodes[0].note = 'changed content';
  let snapshots = 0;
  const session = () => createReferenceEditSession({ isCurrent: () => true, beforeApply: () => { snapshots++; } });
  assert.equal(await session().run(() => prepareSpaceReferenceEdit(node, choice.reference, updated, choice)), 'missing');
  assert.equal(snapshots, 0);
  assert.deepEqual(node, before);
  assert.equal(await session().run(() => prepareSpaceReferenceEdit(node, choice.reference, target, choice)), 'committed');
  assert.equal(snapshots, 1);
  assert.equal(node.spaceRef.nodeId, choice.reference.nodeId);
});
