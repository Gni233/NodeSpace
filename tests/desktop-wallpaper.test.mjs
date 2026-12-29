import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import wallpaper from '../electron/desktop-wallpaper.cjs';

const { createDesktopWallpaper } = wallpaper;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Ypz8AAAAASUVORK5CYII=', 'base64');

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'nodespace-wallpaper-test-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
    assert.ok(path.basename(root).startsWith('nodespace-wallpaper-test-'));
    await rm(root, { recursive: true, force: true });
  });
  const original = path.join(root, 'original.png');
  const directory = path.join(root, 'desktop-wall');
  const journal = path.join(directory, 'session.json');
  await writeFile(original, png);
  const display = { available: true, picture: true, displays: 1, monitor: 'fixture-display', width: 1, height: 1, file: original };
  const writes = [];
  const control = { failAfterWrite: false, beforeReplace: null };
  const native = async request => {
    if (request.action === 'inspect') return { ...display };
    control.beforeReplace?.(request);
    if (!display.available) return { available: false, changed: false };
    if (request.single && (display.displays !== 1 || display.width !== request.width || display.height !== request.height)) {
      return { available: false, changed: false };
    }
    if (request.expected !== display.file) return { available: true, changed: false };
    // At the point of system mutation, the original and the recovery record
    // must already be available on disk.
    await readFile(journal);
    await readFile(request.file);
    display.file = request.file;
    writes.push(request.file);
    if (control.failAfterWrite) {
      control.failAfterWrite = false;
      throw new Error('Windows changed the file before reporting an error');
    }
    return { available: true, changed: true };
  };
  return { original, display, directory, journal, writes, control, open: () => createDesktopWallpaper(root, native) };
}

test('desktop changes can be restored after a restart and preserve independent wallpaper changes', async t => {
  const f = await fixture(t);
  await f.open().apply(png, { ...f.display });
  const applied = f.display.file;
  assert.notEqual(applied, f.original);
  assert.deepEqual(await readFile(applied), png);
  assert.equal(await f.open().restore(), true);
  assert.equal(f.display.file, f.original);
  assert.deepEqual(await readdir(f.directory), []);

  await f.open().apply(png, { ...f.display });
  f.display.file = path.join(f.directory, 'outside-change.png');
  await writeFile(f.display.file, png);
  const writesBefore = f.writes.length;
  assert.equal(await f.open().restore(), false);
  assert.equal(f.writes.length, writesBefore);
  assert.deepEqual(await readdir(f.directory), ['outside-change.png']);
});

test('a display change between capture and apply leaves the original wallpaper in place', async t => {
  for (const change of [
    display => { display.displays = 2; },
    display => { display.width = 2; },
  ]) {
    const f = await fixture(t);
    const controller = f.open();
    f.display.displays = 2;
    await assert.rejects(controller.inspect(), /单屏/);
    f.display.displays = 1;
    const target = await controller.inspect();
    f.control.beforeReplace = () => change(f.display);

    await assert.rejects(controller.apply(png, target), /桌面设置已变化/);
    assert.equal(f.display.file, f.original);
    assert.deepEqual(f.writes, []);
    assert.equal(controller.hasWork(), false);
    assert.deepEqual(await readdir(f.directory), []);
  }
});

test('a missing display defers restoration and a missing original uses its backup', async t => {
  const f = await fixture(t);
  const controller = f.open();
  await controller.apply(png, { ...f.display });
  f.display.available = false;
  await assert.rejects(controller.restore(), /原显示器暂不可用/);
  assert.equal(controller.hasWork(), true);
  f.display.available = true;
  await unlink(f.original);
  assert.equal(await controller.restore(), true);
  assert.deepEqual(await readFile(f.display.file), png);
  assert.deepEqual(await readdir(f.directory), [path.basename(f.display.file)]);
});

test('desktop wallpaper rolls back after an ambiguous write failure and rejects dynamic setups', async t => {
  const f = await fixture(t);
  const controller = f.open();
  f.display.picture = false;
  await assert.rejects(controller.apply(png, { ...f.display }), /静态图片/);
  assert.equal(f.writes.length, 0);
  f.display.picture = true;
  f.control.failAfterWrite = true;
  await assert.rejects(controller.apply(png, { ...f.display }), /before reporting an error/);
  assert.equal(f.display.file, f.original);
  assert.equal(controller.hasWork(), false);
});

test('restoration preserves a backup selected by Windows before its compare-and-replace finishes', async t => {
  const f = await fixture(t);
  await f.open().apply(png, { ...f.display });
  await unlink(f.original);
  const writesBefore = f.writes.length;

  f.control.beforeReplace = request => { f.display.file = request.file; };
  const restoring = f.open();
  assert.equal(await restoring.restore(), false);
  assert.equal(f.writes.length, writesBefore);
  assert.equal(restoring.hasWork(), false);
  assert.match(path.basename(f.display.file), /^original-/);
  assert.deepEqual(await readFile(f.display.file), png);
  assert.deepEqual(await readdir(f.directory), [path.basename(f.display.file)]);
});

test('restoration leaves a newly chosen system wallpaper alone when its compare-and-replace loses', async t => {
  const f = await fixture(t);
  await f.open().apply(png, { ...f.display });
  const userPicture = path.join(f.directory, 'user-picture.png');
  await writeFile(userPicture, png);
  const writesBefore = f.writes.length;

  f.control.beforeReplace = () => { f.display.file = userPicture; };
  assert.equal(await f.open().restore(), false);
  assert.equal(f.display.file, userPicture);
  assert.equal(f.writes.length, writesBefore);
  assert.deepEqual(await readFile(f.original), png);
  assert.deepEqual(await readdir(f.directory), ['user-picture.png']);
});

test('reopening after an ambiguous backup restoration clears the old journal and keeps the active image', async t => {
  const f = await fixture(t);
  await f.open().apply(png, { ...f.display });
  await unlink(f.original);
  f.control.failAfterWrite = true;
  await assert.rejects(f.open().restore(), /before reporting an error/);
  const activeBackup = f.display.file;
  const writesBefore = f.writes.length;
  assert.match(path.basename(activeBackup), /^original-/);

  const reopened = f.open();
  assert.equal(await reopened.restore(), false);
  assert.equal(reopened.hasWork(), false);
  assert.equal(f.display.file, activeBackup);
  assert.equal(f.writes.length, writesBefore);
  assert.deepEqual(await readFile(activeBackup), png);
  assert.deepEqual(await readdir(f.directory), [path.basename(activeBackup)]);
});
