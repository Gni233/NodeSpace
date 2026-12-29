import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import vaultService from '../electron/vault-service.cjs';
import vaultWorker from '../electron/vault-worker.cjs';

const { scanVault } = vaultService;
const { createVaultWorker } = vaultWorker;
const sizes = [340, 2500];
const rounds = 5;
const fixtureRoot = mkdtempSync(path.join(tmpdir(), 'nodespace-vault-benchmark-'));
const paragraph = 'The sample contains a paragraph of project notes and test data. '.repeat(5);

function createFixture(count) {
  const root = path.join(fixtureRoot, String(count));
  mkdirSync(path.join(root, '.obsidian'), { recursive: true });
  for (let start = 0; start < count; start += 100) {
    const folder = path.join(root, 'notes-' + start);
    mkdirSync(folder);
    for (let index = start; index < Math.min(start + 100, count); index++) {
      const sections = Array.from({ length: 12 }, (_, section) => {
        const link = section % 2 === 0 ? '[[Note ' + ((index + section + 1) % count) + '#Section 0]]\n\n' : '';
        return '## Section ' + section + '\n\n' + paragraph + '\n\n' + link;
      });
      writeFileSync(path.join(folder, 'Note ' + index + '.md'), '# Note ' + index + '\n\n' + sections.join(''));
    }
  }
  return root;
}

async function measure(scan, count) {
  const interval = 16;
  const start = performance.now();
  let previousTick = start;
  let maxDelay = 0;
  const heartbeat = setInterval(() => {
    const now = performance.now();
    maxDelay = Math.max(maxDelay, now - previousTick - interval);
    previousTick = now;
  }, interval);
  try {
    const index = await scan();
    const elapsed = performance.now() - start;
    await delay(interval * 2);
    assert.equal(index.stats.notes, count);
    return { index, elapsed, maxDelay };
  } finally {
    clearInterval(heartbeat);
  }
}

function summarize(samples) {
  const times = samples.map(sample => sample.elapsed).sort((a, b) => a - b);
  return {
    'p50 ms': Math.round(times[Math.floor(times.length / 2)]),
    'max ms': Math.round(times[times.length - 1]),
    'max timer delay ms': Math.round(Math.max(...samples.map(sample => sample.maxDelay))),
  };
}

try {
  for (const count of sizes) {
    const root = createFixture(count);
    const diskOnly = [];
    const refresh = [];
    const initial = await measure(() => scanVault(root), count);
    const worker = createVaultWorker();
    try {
      const cold = await measure(() => worker.scan(root), count);
      assert.deepEqual(cold.index, initial.index);
      for (let round = 0; round < rounds; round++) {
        appendFileSync(path.join(root, 'notes-0', 'Note 0.md'), '\n### Edit ' + round + '\n');
        const { index: baseline, ...before } = await measure(() => scanVault(root), count);
        const { index: cached, ...after } = await measure(() => worker.scan(root), count);
        assert.deepEqual(cached, baseline);
        diskOnly.push(before);
        refresh.push(after);
      }
      console.log(count + ' notes');
      console.table({
        'First synchronous scan': summarize([initial]),
        'First background scan': summarize([cold]),
        'Synchronous refresh': summarize(diskOnly),
        'Background refresh after changing one note': summarize(refresh),
      });
    } finally {
      await worker.close();
    }
  }
} finally {
  const resolved = path.resolve(fixtureRoot);
  if (path.dirname(resolved) === path.resolve(tmpdir()) && path.basename(resolved).startsWith('nodespace-vault-benchmark-')) {
    rmSync(resolved, { recursive: true, force: true });
  }
}
