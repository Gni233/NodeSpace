import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { mediaImportModuleUrl, mediaAssetsModuleUrl } from './helpers/media-import-module.mjs';
const ts = createRequire(import.meta.url)('typescript');
const compile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const { pendingMediaReference, relinkPendingMedia } = await import(url(compile((await readFile(new URL('../src/media-relink.ts', import.meta.url), 'utf8')).replace("from './media-import'", "from '" + mediaImportModuleUrl + "'"))));
const { readBrowserMediaSources } = await import(mediaImportModuleUrl);
const { UndoManager } = await import(url(compile((await readFile(new URL('../src/undo-redo.ts', import.meta.url), 'utf8')).replace("'./toast'", "'" + url('export const showToast = () => {};') + "'"))));
const file = new File(['%PDF-1.7 example'], 'replacement.pdf', { type: 'application/pdf' });
function fixture(key = 'missingAttachment') {
  const node = { id: 'existing', label: 'My note', note: 'Keep me', backupReferences: { [key]: { type: 'pdf', reference: 'old-pointer' }, hyperlink: 'historical' } };
  const graph = { nodes: [node], edges: [{ source: 'existing', target: 'other' }], groups: [] };
  const undo = new UndoManager();
  let current = true;
  const options = { stillCurrent: () => current, beforeApply: () => undo.pushSnapshot(graph) };
  return { node, graph, undo, options, invalidate: () => { current = false; } };
}
test('successful replacement adopts same-type bytes in the existing node with one undo and redo', async () => {
  for (const key of ['media', 'missingAttachment']) {
    const { node, graph, undo, options } = fixture(key);
    const before = structuredClone(graph);
    const prepare = files => readBrowserMediaSources(files, async selected => {
      assert.equal(await selected.text(), await file.text());
      assert.deepEqual(graph, before);
      assert.equal(undo.canUndo(), false);
      return { value: 'nodespace-attachment:new-pdf', release: () => assert.fail('adopted media must not be released') };
    });
    assert.equal(await relinkPendingMedia(node, key, file, { ...options, prepare }), true);
    assert.equal(graph.nodes.length, 1);
    assert.equal(graph.nodes[0], node);
    assert.equal(node.label, 'My note');
    assert.equal(node.note, 'Keep me');
    assert.equal(node.mediaType, 'pdf');
    assert.equal(node.mediaUrl, 'nodespace-attachment:new-pdf');
    assert.deepEqual(node.backupReferences, { hyperlink: 'historical' });
    assert.equal(undo.undo(graph), true);
    assert.deepEqual(graph, before);
    assert.equal(undo.canUndo(), false);
    assert.equal(undo.redo(graph), true);
    assert.equal(graph.nodes[0].mediaUrl, 'nodespace-attachment:new-pdf');
  }
});
test('wrong file type and conflicting MIME reject before storage or history', async () => {
  const { node, graph, undo, options } = fixture();
  const before = structuredClone(graph);
  for (const invalid of [new File(['image'], 'image.png', { type: 'image/png' }), new File(['bad'], 'looks-like.pdf', { type: 'image/png' })]) {
    assert.equal(await relinkPendingMedia(node, 'missingAttachment', invalid, { ...options, prepare: () => assert.fail('must not store') }), false);
  }
  assert.deepEqual(graph, before);
  assert.equal(undo.canUndo(), false);
});
test('failed attachment storage retains the complete pending reference and creates no undo', async () => {
  const { node, graph, undo, options } = fixture();
  const before = structuredClone(graph);
  await assert.rejects(relinkPendingMedia(node, 'missingAttachment', file, {
    ...options, prepare: files => readBrowserMediaSources(files, async () => { throw new Error('disk full'); }),
  }), /disk full/);
  assert.deepEqual(graph, before);
  assert.equal(undo.canUndo(), false);
});
test('cancelled or stale destination releases prepared bytes but never changes the old node', async () => {
  const { node, graph, undo, options, invalidate } = fixture();
  const before = structuredClone(graph);
  let released = 0;
  const result = await relinkPendingMedia(node, 'missingAttachment', file, {
    ...options,
    prepare: files => readBrowserMediaSources(files, async () => {
      invalidate();
      return { value: 'nodespace-attachment:unused', release: () => released++ };
    }),
  });
  assert.equal(result, false);
  assert.equal(released, 1);
  assert.deepEqual(graph, before);
  assert.equal(undo.canUndo(), false);
});
test('active media and Vault/space pointers cannot be overwritten by historical media relink', () => {
  for (const extra of [{ mediaUrl: 'active' }, { resourceRef: {} }, { sourceRef: {} }, { spaceRef: {} }]) {
    const { node } = fixture();
    Object.assign(node, extra);
    assert.equal(pendingMediaReference(node, 'missingAttachment'), null);
  }
  for (const field of ['vault', 'space']) {
    const { node } = fixture();
    node.backupReferences[field] = { path: 'pending' };
    assert.equal(pendingMediaReference(node, 'missingAttachment'), null);
  }
});

// Platform boundary: requests succeed before their enclosing transaction commits.
function memoryDatabase() {
  const files = new Map(), transactions = [];
  let opens = 0, blocked = false, failNext = false, holdCommit = false;
  const db = {
    objectStoreNames: { contains: () => true }, close() {},
    transaction(_name, mode) {
      const tx = { mode, error: null, abort() { queueMicrotask(() => tx.onabort?.()); }, objectStore() { return store; } };
      transactions.push(tx);
      const request = operation => {
        const req = { result: undefined, error: null };
        queueMicrotask(() => {
          if (failNext) { failNext = false; tx.error = new Error('Quota exceeded'); tx.onabort?.(); return; }
          operation(req); req.onsuccess?.();
          if (!holdCommit) queueMicrotask(() => tx.oncomplete?.());
        });
        return req;
      };
      const store = {
        put: (blob, key) => request(req => { files.set(key, blob); req.result = key; }),
        get: key => request(req => { req.result = files.get(key); }),
        delete: key => request(() => files.delete(key)),
      };
      return tx;
    },
  };
  const factory = { open() {
    opens++;
    const req = { result: db };
    queueMicrotask(() => blocked ? req.onblocked?.() : req.onsuccess?.());
    return req;
  } };
  return { factory, files, transactions, get opens() { return opens; }, set blocked(value) { blocked = value; }, set failNext(value) { failNext = value; }, set holdCommit(value) { holdCommit = value; }, db };
}


test('default production storage path waits for the transaction commit and remains readable after undo/redo', async () => {
  const memory = memoryDatabase();
  const previous = globalThis.indexedDB;
  globalThis.indexedDB = memory.factory;
  try {
    const { readBrowserAttachment } = await import(mediaAssetsModuleUrl);
    const { node, graph, undo, options } = fixture();
    const before = structuredClone(graph);
    memory.holdCommit = true;
    const saving = relinkPendingMedia(node, 'missingAttachment', file, options);
    await new Promise(setImmediate);
    assert.deepEqual(graph, before);
    assert.equal(undo.canUndo(), false);
    assert.equal(memory.transactions.length, 1);
    memory.holdCommit = false;
    memory.transactions[0].oncomplete();
    assert.equal(await saving, true);
    const reference = graph.nodes[0].mediaUrl;
    assert.match(reference, /^nodespace-attachment:/);
    assert.equal(await (await readBrowserAttachment(reference)).text(), await file.text());
    assert.equal(undo.undo(graph), true);
    assert.deepEqual(graph, before);
    assert.equal(undo.redo(graph), true);
    assert.equal(await (await readBrowserAttachment(graph.nodes[0].mediaUrl)).text(), await file.text());
  } finally {
    if (previous === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = previous;
  }
});
