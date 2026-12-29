import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = await readFile(new URL('../src/workbench-cover-cache.ts', import.meta.url), 'utf8');
const asModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64');
const links = asModule(await readFile(new URL('../src/obsidian-links.ts', import.meta.url), 'utf8'));
const { extractObsidianLinks } = await import(links);
const { coverFingerprint, coverFileVersion, createWorkbenchCoverCache, vaultCoverInventoryVersion, vaultMarkdownCoverVersion } =
  await import(asModule(source.replace("'./obsidian-links'", JSON.stringify(links))));

const key = { scope: 'vault-a', id: '图.json', version: 'mtime:5', theme: 'dark' };
const cover = { points: [{ id: 'point', x: .2, y: .7, level: 1 }], links: [], nodeCount: 1, edgeCount: 0 };

test('unavailable provider timestamps and sizes require a content fingerprint', () => {
  assert.equal(coverFileVersion(null), undefined);
  assert.equal(coverFileVersion({ size: -1, mtime: 1 }), undefined);
  assert.equal(coverFileVersion({ size: 64, mtime: 0 }), undefined);
  assert.equal(coverFileVersion({ size: 0, mtime: 1 }), '0:1:');
  assert.notEqual(coverFileVersion({ size: 64, mtime: 1 }), coverFileVersion({ size: 64, mtime: 2 }));
});

test('mobile Vault cover versions track link targets across inventory refreshes', () => {
  const document = { path: 'Notes/A.md', kind: 'markdown', mtime: 1 };
  const other = { path: 'B.md', kind: 'markdown', mtime: 1 };
  const index = notes => ({ notes, graphs: [], attachments: [] });
  const first = vaultCoverInventoryVersion(index([document, other]));
  assert.equal(vaultCoverInventoryVersion(index([{ ...other, mtime: 2 }, document])), first);
  assert.notEqual(vaultCoverInventoryVersion(index([document])), first);
  assert.notEqual(vaultCoverInventoryVersion(index([document, { ...other, path: 'Moved/B.md' }])), first);
});

test('desktop Vault cover keys remain compatible and change when incoming links or targets move', () => {
  const note = (name, markdown = '', aliases = []) => ({
    path: name + '.md', name: name.split('/').pop() + '.md', kind: 'markdown', size: 1, mtime: 1,
    aliases, links: extractObsidianLinks(markdown),
  });
  const subject = note('组/笔记', '[[别称]]\n[[#段落]]');
  const source = note('来源', '[[组/笔记#段落]]');
  const target = note('目标', '', ['别称']);
  const unrelated = note('随笔');
  const index = notes => ({ notes, graphs: [], attachments: [] });
  const first = vaultMarkdownCoverVersion(index([subject, source, target, unrelated]), subject);
  const previousFormat = [
    ['to', 'resolved', '目标.md', '目标'],
    ['to', 'resolved', '组/笔记.md', '笔记'],
    ['from', '组/笔记.md', 2, '段落', undefined, undefined],
    ['from', '来源.md', 1, '段落', undefined, undefined],
  ].map(parts => JSON.stringify(parts)).sort().join('\n');
  assert.equal(first, '1:1:' + coverFingerprint(previousFormat));
  assert.equal(vaultMarkdownCoverVersion(index([target, source, subject, note('随笔', '# 无关改动')]), subject), first);
  assert.notEqual(vaultMarkdownCoverVersion(index([subject, note('来源'), target, unrelated]), subject), first);
  assert.notEqual(vaultMarkdownCoverVersion(index([subject, source, note('新目标', '', ['别称']), target]), subject), first);
});

test('a projected nested heading invalidates its old cover without changing ordinary note keys', () => {
  const subject = { path: '研究.md', name: '研究.md', kind: 'markdown', size: 1, mtime: 1 };
  const source = { path: '索引.md', name: '索引.md', kind: 'markdown', size: 1, mtime: 1,
    links: extractObsidianLinks('[[研究#校订#复核（温度，低）]]') };
  const unrelated = { ...subject, path: '随笔.md', name: '随笔.md' };
  const scan = () => ({ notes: [subject, source, unrelated], graphs: [], attachments: [] });
  const old = JSON.stringify(['from', source.path, 1, '校订#复核（温度，低）', undefined, undefined]);
  const corrected = vaultMarkdownCoverVersion(scan(), subject);
  assert.notEqual(corrected, '1:1:' + coverFingerprint(old));
  assert.equal(corrected, vaultMarkdownCoverVersion(scan(), subject));
  assert.equal(vaultMarkdownCoverVersion(scan(), unrelated), '1:1:' + coverFingerprint(''));
});

function indexedStore() {
  const values = new Map();
  const database = {
    close() {},
    transaction() {
      let pending = 0;
      const tx = { objectStore: () => store };
      const request = operation => {
        const result = {};
        pending++;
        queueMicrotask(() => {
          result.result = operation();
          result.onsuccess?.();
          if (--pending === 0) queueMicrotask(() => tx.oncomplete?.());
        });
        return result;
      };
      const store = {
        get: name => request(() => structuredClone(values.get(name))),
        put: record => request(() => values.set(record.key, structuredClone(record))),
        delete: name => request(() => values.delete(name)),
        index: () => ({ getAllKeys: () => request(() => [...values.values()]
          .sort((left, right) => left.savedAt - right.savedAt).map(record => record.key)) }),
      };
      return tx;
    },
  };
  const factory = { open() {
    const request = { result: database };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  } };
  return { factory, values };
}

test('the exact cover is available immediately and persists independently across new cache instances', async () => {
  const { factory, values } = indexedStore();
  const first = createWorkbenchCoverCache({ factory: () => factory });
  assert.equal(first.set(key, cover), undefined);
  assert.equal(values.size, 0);
  assert.deepEqual(await first.get(key), cover);
  await first.flush();
  const reopened = createWorkbenchCoverCache({ factory: () => factory });
  assert.deepEqual(await reopened.get(key), cover);
  for (const change of [{ scope: 'vault-b' }, { id: 'other.json' }, { version: 'mtime:6' }, { theme: 'paper' }]) {
    assert.equal(await reopened.get({ ...key, ...change }), undefined);
  }
});

test('persisted previews are pruned to the configured capacity across separate batches', async () => {
  const { factory, values } = indexedStore();
  const options = { maxEntries: 2, factory: () => factory };
  const cache = createWorkbenchCoverCache(options);
  cache.set({ ...key, version: 1 }, 'one');
  cache.set({ ...key, version: 2 }, 'two');
  await cache.flush();
  cache.set({ ...key, version: 3 }, 'three');
  await cache.flush();
  assert.equal(values.size, 2);
  const reopened = createWorkbenchCoverCache(options);
  assert.equal(await reopened.get({ ...key, version: 1 }), undefined);
  assert.equal(await reopened.get({ ...key, version: 2 }), 'two');
  assert.equal(await reopened.get({ ...key, version: 3 }), 'three');
});

test('unavailable IndexedDB still provides a bounded least-recently-used memory cache', async () => {
  const cache = createWorkbenchCoverCache({ maxEntries: 2, factory: () => { throw new Error('unavailable'); } });
  const first = { ...key, version: 1 }, second = { ...key, version: 2 }, third = { ...key, version: 3 };
  cache.set(first, 'one');
  cache.set(second, 'two');
  assert.equal(await cache.get(first), 'one');
  cache.set(third, 'three');
  await cache.flush();
  assert.equal(await cache.get(second), undefined);
  assert.equal(await cache.get(first), 'one');
  assert.equal(await cache.get(third), 'three');
});
