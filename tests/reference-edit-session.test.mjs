import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { createReferenceEditSession } = await import(asModule(compile(await readFile(new URL('../src/reference-edit-session.ts', import.meta.url), 'utf8'))));
const { UndoManager } = await import(asModule(compile((await readFile(new URL('../src/undo-redo.ts', import.meta.url), 'utf8')).replace("'./toast'", "'" + asModule('export const showToast = () => {};') + "'"))));

const fixture = () => {
  const node = { id: 'one', label: 'Keep me', pointer: 'old' };
  const graph = { nodes: [node], edges: [], groups: [] };
  const undo = new UndoManager();
  let current = true, snapshots = 0;
  const session = createReferenceEditSession({
    isCurrent: () => current,
    beforeApply: () => { snapshots++; undo.pushSnapshot(graph); },
  });
  return { node, graph, undo, session, invalidate: () => { current = false; }, get snapshots() { return snapshots; } };
};

test('a stale existing lease blocks before preparation, no snapshot', async () => {
  const f = fixture();
  f.invalidate();
  assert.equal(await f.session.run(() => assert.fail('must not prepare')), 'stale');
  assert.equal(f.snapshots, 0);
  assert.equal(f.undo.canUndo(), false);
});

test('cancelled, missing and incompatible targets leave the old node and no empty undo', async () => {
  for (const status of ['cancelled', 'missing', 'incompatible']) {
    const f = fixture();
    const before = structuredClone(f.graph);
    assert.equal(await f.session.run(async () => ({ status })), status);
    assert.deepEqual(f.graph, before);
    assert.equal(f.snapshots, 0);
  }
});

test('prepared resource is discarded exactly once if the lease becomes stale asynchronously', async () => {
  const f = fixture();
  let release = 0, called = 0, resolve;
  const pending = f.session.run(() => new Promise(ok => { resolve = ok; }));
  f.invalidate();
  resolve({ status: 'ready', apply: () => called++, discard: async () => { release++; } });
  assert.equal(await pending, 'stale');
  assert.equal(release, 1);
  assert.equal(called, 0);
  assert.equal(f.snapshots, 0);
  assert.equal(f.node.pointer, 'old');
  assert.equal(await f.session.run(() => assert.fail('closed transaction')), 'closed');
});

test('successful adoption uses exactly one real UndoManager entry and never discards live resources', async () => {
  const f = fixture(), before = structuredClone(f.graph);
  let release = 0, resolve;
  const pending = f.session.run(() => new Promise(ok => { resolve = ok; }));
  assert.equal(await f.session.run(() => assert.fail('concurrent re-entry')), 'closed');
  assert.equal(f.snapshots, 0);
  assert.deepEqual(f.graph, before);
  resolve({ status: 'ready', apply: () => { f.node.pointer = 'new'; }, discard: () => release++ });
  assert.equal(await pending, 'committed');
  assert.equal(f.snapshots, 1);
  assert.equal(f.graph.nodes.length, 1);
  assert.equal(release, 0);
  assert.equal(f.undo.undo(f.graph), true);
  assert.deepEqual(f.graph, before);
  assert.equal(f.undo.canUndo(), false);
  assert.equal(f.undo.redo(f.graph), true);
  assert.equal(f.graph.nodes[0].pointer, 'new');
});

test('preparation error propagates without mutation or undo', async () => {
  const f = fixture();
  await assert.rejects(f.session.run(async () => { throw new Error('storage unavailable'); }), /storage unavailable/);
  assert.equal(f.node.pointer, 'old');
  assert.equal(f.snapshots, 0);
});

test('error before apply releases prepared resource; unexpected apply error preserves possibly adopted resource', async () => {
  let releases = 0;
  const beforeApplyError = createReferenceEditSession({ isCurrent: () => true, beforeApply: () => { throw new Error('snapshot failed'); } });
  await assert.rejects(beforeApplyError.run(() => ({ status: 'ready', apply: () => assert.fail('must not apply'), discard: () => releases++ })), /snapshot failed/);
  assert.equal(releases, 1);
  const f = fixture();
  await assert.rejects(f.session.run(() => ({
    status: 'ready',
    apply: () => { f.node.pointer = 'new'; throw new Error('unexpected apply fault'); },
    discard: () => releases++,
  })), /unexpected apply fault/);
  assert.equal(releases, 1);
  assert.equal(f.snapshots, 1);
  assert.equal(f.undo.undo(f.graph), true);
  assert.equal(f.graph.nodes[0].pointer, 'old');
});

test('a synchronous preparation validates and adopts in the same event turn', async () => {
  const f = fixture();
  const result = f.session.run(() => {
    queueMicrotask(f.invalidate);
    return { status: 'ready', apply: () => { f.node.pointer = 'new'; } };
  });
  assert.equal(f.node.pointer, 'new');
  assert.equal(await result, 'committed');
  assert.equal(f.snapshots, 1);
});

test('production reference guard shares the view lease across reference kinds and rejects changed pointer or workspace', async () => {
  const { captureViewLease } = await import(asModule(compile(await readFile(new URL('../src/pane-lease.ts', import.meta.url), 'utf8'))));
  const main = ts.createSourceFile('main.ts', await readFile(new URL('../src/main.ts', import.meta.url), 'utf8'), ts.ScriptTarget.ES2022, true);
  let declaration;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(main) === 'captureReferenceEditGuard') declaration = node.initializer;
    if (!declaration) ts.forEachChild(node, visit);
  };
  visit(main);
  assert.ok(declaration);
  const factory = new Function('context', 'with (context) { const fn = ' + compile(declaration.getText(main)).trim().replace(/;$/, '') + '; return fn; }');
  function guardFixture() {
    const node = { id: 'one', pointer: { identity: 'old' } };
    const graph = { nodes: [node] }, pane = {}, view = {};
    const context = {
      focusedPane: pane, _runtimeGraph: graph, _g: view, mountedStorageScope: 'one', mountWritesPaused: false,
      workspaceMutations: { switching: false }, captureViewLease, canMutateCanvasPane: () => true,
      current: { pane, adapter: {}, runtime: {}, graph, load: Symbol(), scopedGraph: view, mode: 'auto', layers: {}, focused: true },
      readPaneViewIdentity() { return context.current; },
    };
    const capture = factory(context);
    const guard = capture(node, () => node.pointer);
    assert.equal(guard(), true);
    return { node, graph, context, guard };
  }
  for (const mutate of [
    f => { f.context.current = { ...f.context.current, mode: 'free' }; },
    f => { f.context.current = { ...f.context.current, scopedGraph: {} }; },
    f => { f.context.current = { ...f.context.current, load: Symbol() }; },
    f => { f.context.current = { ...f.context.current, adapter: {} }; },
    f => { f.context.current = null; },
    f => { f.context.mountedStorageScope = 'two'; },
    f => { f.context.workspaceMutations.switching = true; },
    f => { f.context.mountWritesPaused = true; },
    f => { f.node.pointer.identity = 'changed'; },
    f => { f.graph.nodes.splice(0); },
  ]) {
    const f = guardFixture();
    mutate(f);
    assert.equal(f.guard(), false);
  }
  const f = guardFixture();
  f.context.current = { ...f.context.current, focused: false };
  assert.equal(f.guard(), true);
});

test('committed change queues its save synchronously before a workspace-drain microtask', async () => {
  let dirty = false, drainedDirty = false, current = true;
  const sequence = [];
  const session = createReferenceEditSession({
    isCurrent: () => current,
    beforeApply: () => sequence.push('undo'),
    afterApply: () => { dirty = true; sequence.push('schedule-save'); },
  });
  const outcome = session.run(() => {
    queueMicrotask(() => {
      current = false;
      drainedDirty = dirty;
      sequence.push('switch-drain');
    });
    return { status: 'ready', apply: () => sequence.push('apply') };
  });
  assert.deepEqual(sequence, ['undo', 'apply', 'schedule-save']);
  assert.equal(await outcome, 'committed');
  assert.equal(drainedDirty, true);
  assert.deepEqual(sequence, ['undo', 'apply', 'schedule-save', 'switch-drain']);
});

test('cancelled, rejected, stale or failed preparation never schedules a committed save', async () => {
  let saves = 0;
  for (const status of ['cancelled', 'missing', 'incompatible']) {
    const session = createReferenceEditSession({ isCurrent: () => true, beforeApply: () => assert.fail('empty Undo'), afterApply: () => saves++ });
    assert.equal(await session.run(() => ({ status })), status);
  }
  let current = true;
  const stale = createReferenceEditSession({ isCurrent: () => current, beforeApply: () => assert.fail('stale Undo'), afterApply: () => saves++ });
  assert.equal(await stale.run(async () => { current = false; return { status: 'ready', apply: () => assert.fail('stale apply') }; }), 'stale');
  const failed = createReferenceEditSession({ isCurrent: () => true, beforeApply: () => assert.fail('failed Undo'), afterApply: () => saves++ });
  await assert.rejects(failed.run(() => { throw new Error('storage failure'); }), /storage failure/);
  assert.equal(saves, 0);
});

test('a save scheduling error after adoption never deletes the adopted attachment or pretends rollback', async () => {
  const f = fixture();
  let releases = 0;
  const session = createReferenceEditSession({
    isCurrent: () => true,
    beforeApply: () => f.undo.pushSnapshot(f.graph),
    afterApply: () => { throw new Error('schedule fault'); },
  });
  await assert.rejects(session.run(() => ({ status: 'ready', apply: () => { f.node.pointer = 'new'; }, discard: () => releases++ })), /schedule fault/);
  assert.equal(f.node.pointer, 'new');
  assert.equal(releases, 0);
  assert.equal(f.undo.undo(f.graph), true);
  assert.equal(f.graph.nodes[0].pointer, 'old');
});
