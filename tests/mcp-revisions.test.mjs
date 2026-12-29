import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, writeFile, unlink, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../mcp-server/server.js', import.meta.url));

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'nodespace-mcp-revisions-'));
  const child = spawn(process.execPath, [server, '--dir', dir], { stdio: ['pipe', 'pipe', 'pipe'] });
  const ended = once(child, 'exit');
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let serial = 0;
  lines.on('line', line => {
    const message = JSON.parse(line);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  });
  t.after(async () => {
    child.stdin.end();
    await ended;
    await rm(dir, { recursive: true, force: true });
  });
  function rpc(method, params) {
    const id = ++serial;
    return new Promise(resolve => {
      pending.set(id, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params })+'\n');
    });
  }
  const initialize = await rpc('initialize', {});
  assert.equal(initialize.result.protocolVersion, '2024-11-05');
  async function call(name, args) {
    const result = (await rpc('tools/call', {name, arguments: args})).result;
    const value = result.content[0].text;
    return result.isError ? { conflict: true, message: value } : JSON.parse(value);
  }
  const initial = JSON.stringify({
    nodes: [{ id: 'original', label: 'User note', note: 'before', createdOrder: 0 }],
    edges: [], groups: [], settings: {},
  });
  const path = join(dir, 'Review.json');
  await writeFile(path, initial);
  async function externalEdit(note) {
    const graph = JSON.parse(await readFile(path, 'utf8'));
    graph.nodes[0].note = note;
    const raw = JSON.stringify(graph);
    await writeFile(path, raw);
    return raw;
  }
  return { call, path, initial, externalEdit, dir,
    read: () => readFile(path, 'utf8'),
    add: label => call('create_node', { graph: 'Review', label }),
    undo: (graph = 'Review') => call('undo', { graph }),
    redo: (graph = 'Review') => call('redo', { graph }),
  };
}

test('normal undo/redo round trips exact revisions across graph-name aliases', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  assert.equal((await f.add('Agent A')).created.label, 'Agent A');
  const first = await f.read();
  assert.equal((await f.add('Agent B')).created.label, 'Agent B');
  const second = await f.read();
  assert.equal((await f.undo('Review.json')).ok, true);
  assert.equal(await f.read(), first);
  assert.equal((await f.undo()).ok, true);
  assert.equal(await f.read(), f.initial);
  assert.equal((await f.redo('Review.json')).ok, true);
  assert.equal(await f.read(), first);
  assert.equal((await f.redo()).ok, true);
  assert.equal(await f.read(), second);
});

test('undo rejects external edits without changing the file or consuming history', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  await f.add('Agent');
  const agentRevision = await f.read();
  const userRevision = await f.externalEdit('new wording');
  for (let i=0; i<2; i++) {
    const result = await f.undo();
    assert.equal(result.conflict, true);
    assert.match(result.message, /已变更/);
    assert.equal(await f.read(), userRevision);
  }
  await writeFile(f.path, agentRevision);
  assert.equal((await f.undo()).ok, true);
  assert.equal(await f.read(), f.initial);
});

test('redo rejects external edits and an externally deleted graph', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  await f.add('Agent');
  await f.undo();
  const userRevision = await f.externalEdit('new user edit after undo');
  assert.equal((await f.redo()).conflict, true);
  assert.equal(await f.read(), userRevision);
  await unlink(f.path);
  assert.equal((await f.redo()).conflict, true);
  await assert.rejects(f.read(), { code: 'ENOENT' });
});

test('an edit after an external edit cannot undo past the external revision', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  await f.add('Agent A');
  const userRevision = await f.externalEdit('keep my changes');
  await f.add('Agent B');
  assert.equal((await f.undo()).ok, true);
  assert.equal(await f.read(), userRevision);
  assert.match((await f.undo()).error, /没有可撤销/);
  assert.equal(await f.read(), userRevision);
});

test('history of another graph does not invalidate valid redo', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  await f.add('Agent');
  const first = await f.read();
  await f.undo();
  const created = await f.call('create_graph', { name: 'Other' });
  assert.equal(created.ok, true);
  await f.call('create_node', { graph: 'Other', label: 'different graph' });
  assert.equal((await f.redo()).ok, true);
  assert.equal(await f.read(), first);
});

test('rename/delete then recreate do not expose snapshots belonging to earlier files', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  await f.add('Agent');
  assert.equal((await f.call('rename_graph',{ oldName:'Review',newName:'Moved' })).ok,true);
  assert.equal((await f.call('create_graph',{name:'Review'})).ok,true);
  assert.match((await f.undo()).error,/没有可撤销/);
  await f.add('Agent B');
  assert.equal((await f.call('delete_graph',{name:'Review.json'})).ok,true);
  assert.equal((await f.call('create_graph',{name:'Review'})).ok,true);
  assert.match((await f.undo()).error,/没有可撤销/);
});

test('queued aliases in one MCP process serialize without losing node changes', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  const results = await Promise.all([
    f.call('create_node', { graph: 'Review', label: 'One' }),
    f.call('create_node', { graph: './Review.json', label: 'Two' }),
    f.call('create_node', { graph: 'Review.json', label: 'Three' }),
  ]);
  assert.deepEqual(results.map(r => r.created?.label), ['One', 'Two', 'Three']);
  assert.deepEqual(JSON.parse(await f.read()).nodes.map(n => n.label), ['User note', 'One', 'Two', 'Three']);
});
