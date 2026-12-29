import assert from 'node:assert/strict';
import fsSync from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = name => readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText).toString('base64');
const adapterUrl = moduleUrl(await source('file-adapter'));
const { ok, err, writeFileAgainstVersion } = await import(adapterUrl);
const {
  createElectronAdapter, createUnavailableDesktopGraphAdapter, desktopWorkspacePathMatches,
  desktopWorkspaceStorageScope, isCurrentDesktopWatchScope,
} = await import(moduleUrl((await source('fs-electron')).replace("'./file-adapter'", JSON.stringify(adapterUrl))));
const electronMain = await readFile(new URL('../electron/main.cjs', import.meta.url), 'utf8');

test('a registered desktop workspace keeps the same scope without its physical graph directory', () => {
  const root = 'D:\\Notes\\中文库\\';
  assert.equal(desktopWorkspaceStorageScope(root), 'electron:d:/notes/中文库');
  assert.equal(desktopWorkspaceStorageScope(root, './作品\\NodeSpace//'), 'electron:d:/notes/中文库/作品/nodespace');
  assert.equal(desktopWorkspaceStorageScope(root, '作品/NodeSpace'), desktopWorkspaceStorageScope('D:\\Notes\\中文库\\作品\\NodeSpace'));
  assert.equal(desktopWorkspaceStorageScope('\\\\SERVER\\Share\\Vault', 'Graphs'), 'electron://server/share/vault/graphs');
  assert.equal(desktopWorkspaceStorageScope('/mnt/Notes', 'Graphs'), 'electron:/mnt/Notes/Graphs');
  assert.equal(desktopWorkspaceStorageScope(root, '../Decoy'), desktopWorkspaceStorageScope(root));
  assert.equal(desktopWorkspaceStorageScope(root, 'D:/Decoy'), desktopWorkspaceStorageScope(root));
  assert.equal(desktopWorkspacePathMatches('d:/notes/中文库', root), true);
  assert.equal(desktopWorkspacePathMatches('/mnt/Notes', '/mnt/notes'), false);
  assert.equal(desktopWorkspacePathMatches(null, null), false);
});

test('an unavailable desktop workspace exposes no files and rejects writes on every adapter entry point', async () => {
  const message = '图文件夹暂不可用';
  const adapter = createUnavailableDesktopGraphAdapter(message);
  const graph = '同名图.json';
  assert.deepEqual(await adapter.listFiles(), ok([]));
  const results = await Promise.all([
    adapter.readFile(graph), adapter.statFile(graph), adapter.writeFile(graph, 'draft'),
    adapter.writeFileIfUnchanged(graph, 'draft', 'original'), adapter.createFile(graph, 'new'),
    adapter.deleteFile(graph), adapter.renameFile(graph, '新名称.json'), adapter.copyFile(graph),
    adapter.moveFile(graph, '归档'), adapter.createDirectory('归档'), adapter.suggestCopyName(graph),
  ]);
  assert.deepEqual(results, results.map(() => err(message)));
});

async function desktop(t, faults) {
  const directory = await mkdtemp(path.join(tmpdir(), 'nodespace-mutations-'));
  const handlers = new Map();
  const savedWindow = globalThis.window;
  t.after(async () => {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
    const resolved = path.resolve(directory);
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
    assert.ok(path.basename(resolved).startsWith('nodespace-mutations-'));
    await rm(resolved, { recursive: true, force: true });
  });
  const electron = {
    app: { getPath: () => directory, requestSingleInstanceLock: () => true, whenReady: () => ({ then() {} }), on() {} },
    ipcMain: { handle: (name, callback) => handlers.set(name, callback), on() {} },
  };
  const nativeFs = { ...fsSync, ...faults };
  vm.runInNewContext(electronMain, {
    require: name => name === 'electron' ? electron : name === 'fs' ? nativeFs
      : name.startsWith('./') ? require(`../electron/${name.slice(2)}`) : require(name),
    process,
    console,
    setTimeout() {},
  }, { filename: 'electron/main.cjs' });
  const api = {
    readFile: target => handlers.get('fs-read-file')(null, target),
    delete: (target, options) => handlers.get('fs-delete')(null, target, options),
    rename: (oldPath, newPath) => handlers.get('fs-rename')(null, oldPath, newPath),
    writeFile: (target, content, expectedContent) => handlers.get('fs-write-file')(null, target, content, expectedContent),
    createGraphFile: (root, fileName, content) => handlers.get('fs-create-graph')(null, root, fileName, content),
    stat: target => handlers.get('fs-stat')(null, target),
  };
  globalThis.window = { electronAPI: api };
  const root = path.join(directory, 'NodeSpace');
  return { root, api, adapter: createElectronAdapter(root) };
}

test('native source writes compare the original after staging the replacement', async t => {
  let sourcePath;
  let outsideChange = false;
  const { root, api, adapter } = await desktop(t, {
    writeFileSync(target, data, encoding) {
      fsSync.writeFileSync(target, data, encoding);
      if (outsideChange && typeof target === 'number') fsSync.writeFileSync(sourcePath, '# 外部修改\r\n');
    },
  });
  sourcePath = path.join(root, '原文.md');
  await writeFile(sourcePath, '# 原文\r\n');
  assert.equal((await api.writeFile(sourcePath, '# 已保存\r\n', '# 原文\r\n')).ok, true);
  assert.equal(await readFile(sourcePath, 'utf8'), '# 已保存\r\n');

  outsideChange = true;
  const conflict = await api.writeFile(sourcePath, '# 草稿\r\n', '# 已保存\r\n');
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.content, '# 外部修改\r\n');
  assert.equal(await readFile(sourcePath, 'utf8'), '# 外部修改\r\n');
  assert.deepEqual(await readdir(root), ['原文.md']);
  assert.deepEqual(await adapter.writeFileIfUnchanged('原文.md', '# 恢复草稿\r\n', '# 已保存\r\n'),
    ok({ conflict: '# 外部修改\r\n' }));
  assert.equal(await readFile(sourcePath, 'utf8'), '# 外部修改\r\n');

  outsideChange = false;
  assert.deepEqual(await adapter.writeFileIfUnchanged('原文.md', '# 确认恢复\r\n', '# 外部修改\r\n'), ok(true));
  assert.equal(await readFile(sourcePath, 'utf8'), '# 确认恢复\r\n');
  const missing = path.join(root, '不存在.md');
  assert.match((await api.writeFile(missing, '# 草稿', '# 原文')).error, /ENOENT/);
  assert.deepEqual(await readdir(root), ['原文.md']);
  assert.equal((await api.writeFile(path.join(root, 'graph.json'), '{}')).ok, true);
  assert.equal(await readFile(path.join(root, 'graph.json'), 'utf8'), '{}');
});

test('desktop events match the mounted workspace and graph folder while allowing the legacy unscoped callback', () => {
  const scope = { workspaceRoot: 'D:\\Vault', graphRoot: 'D:\\Vault\\图' };
  assert.equal(isCurrentDesktopWatchScope(scope, 'd:/vault/', 'D:/Vault/图'), true);
  assert.equal(isCurrentDesktopWatchScope(scope, 'D:/Vault-two'), false);
  assert.equal(isCurrentDesktopWatchScope(scope, 'D:/Vault', 'D:/Vault/其它图'), false);
  assert.equal(isCurrentDesktopWatchScope(scope, 'D:/Vault'), true);
  assert.equal(isCurrentDesktopWatchScope(scope, null), false);
  assert.equal(isCurrentDesktopWatchScope({ workspaceRoot: '/Vault', graphRoot: '/Vault' }, '/vault'), false);
  assert.equal(isCurrentDesktopWatchScope(undefined, null), true);
});

test('desktop recovery distinguishes a vanished comparison file from a denied write', async t => {
  let file, removeWhileStaging = true, denyComparison = false;
  const { root, adapter } = await desktop(t, {
    writeFileSync(target, content, encoding) {
      fsSync.writeFileSync(target, content, encoding);
      if (removeWhileStaging && typeof target === 'number') {
        removeWhileStaging = false;
        fsSync.unlinkSync(file);
      }
    },
    readFileSync(target, ...args) {
      if (denyComparison && typeof target === 'string' && path.resolve(target) === file) {
        throw Object.assign(new Error('Graph is locked'), { code: 'EACCES' });
      }
      return fsSync.readFileSync(target, ...args);
    },
  });
  file = path.join(root, 'graph.json');
  const original = '{"nodes":[{"id":"original"}]}';
  const draft = '{"nodes":[{"id":"draft"}]}';
  const replacement = '{"nodes":[{"id":"external"}]}';
  await writeFile(file, original);
  const save = expected => writeFileAgainstVersion(adapter, 'graph.json', draft, expected, () => true);
  assert.deepEqual(await save(original), ok({ conflict: null }));
  assert.deepEqual(await readdir(root), []);

  await writeFile(file, replacement);
  assert.deepEqual(await save(null), ok({ conflict: replacement }));
  assert.equal(await readFile(file, 'utf8'), replacement);
  denyComparison = true;
  assert.deepEqual(await save(replacement), err('Graph is locked'));
  assert.equal(await readFile(file, 'utf8'), replacement);
  denyComparison = false;
  assert.deepEqual(await save(replacement), ok(true));
  assert.equal(await readFile(file, 'utf8'), draft);
  await rm(file);
  assert.deepEqual(await save(null), ok(true));
  assert.equal(await readFile(file, 'utf8'), draft);
  assert.deepEqual(await readdir(root), ['graph.json']);
});

test('desktop delete treats only missing files as already deleted and reports failure through the adapter', async t => {
  const { root, api, adapter } = await desktop(t, {
    rmSync(target, options) {
      if (path.basename(target) === 'locked.json') throw Object.assign(new Error('File is locked'), { code: 'EACCES' });
      return fsSync.rmSync(target, options);
    },
  });
  await writeFile(path.join(root, 'locked.json'), 'keep');
  await writeFile(path.join(root, 'open.json'), 'remove');
  assert.deepEqual(await adapter.deleteFile('missing.json'), ok(true));
  assert.deepEqual(await adapter.deleteFile('open.json'), ok(true));
  assert.deepEqual(await adapter.deleteFile('locked.json'), err('File is locked'));
  assert.deepEqual(await adapter.deleteFile('../outside.json'), err('Access denied'));
  assert.deepEqual(await readdir(root), ['locked.json']);

  api.delete = async () => { throw new Error('IPC closed'); };
  assert.deepEqual(await adapter.deleteFile('locked.json'), err('IPC closed'));
  assert.equal(await readFile(path.join(root, 'locked.json'), 'utf8'), 'keep');
});

test('desktop rename refuses an occupied name and rolls back if the old name cannot be removed', async t => {
  let locked = true;
  const { root, adapter } = await desktop(t, {
    unlinkSync(target) {
      if (locked && path.basename(target) === 'Original.json') throw Object.assign(new Error('File is locked'), { code: 'EACCES' });
      return fsSync.unlinkSync(target);
    },
  });
  const nested = path.join(root, '图');
  await mkdir(nested);
  await writeFile(path.join(nested, 'Original.json'), 'original');
  await writeFile(path.join(nested, 'Occupied.json'), 'keep');

  assert.deepEqual(await adapter.renameFile('图/Original.json', 'Occupied'), err('Destination already exists'));
  if (fsSync.existsSync(path.join(nested, 'original.json'))) {
    assert.deepEqual(await adapter.renameFile('图/Original.json', 'original'), err('Destination already exists'));
  }
  assert.equal(await readFile(path.join(nested, 'Occupied.json'), 'utf8'), 'keep');
  assert.deepEqual(await adapter.renameFile('图/Original.json', 'Renamed'), err('File is locked'));
  assert.deepEqual((await readdir(nested)).sort(), ['Occupied.json', 'Original.json']);
  assert.equal(await readFile(path.join(nested, 'Original.json'), 'utf8'), 'original');

  locked = false;
  assert.deepEqual(await adapter.renameFile('图/Original.json', 'Renamed'), ok(true));
  assert.deepEqual((await readdir(nested)).sort(), ['Occupied.json', 'Renamed.json']);
  assert.equal(await readFile(path.join(nested, 'Renamed.json'), 'utf8'), 'original');
});

test('desktop move preserves existing files and reports removal and rollback failures', async t => {
  let failSourceRemoval = false;
  let failDestinationCleanup = false;
  let sourceFile, targetFile;
  const { root, adapter } = await desktop(t, {
    unlinkSync(target) {
      const resolved = path.resolve(target);
      if (resolved === sourceFile && failSourceRemoval) throw new Error('源文件正在使用');
      if (resolved === targetFile && failDestinationCleanup) throw new Error('目标副本正在使用');
      return fsSync.unlinkSync(target);
    },
  });
  const sourceFolder = path.join(root, '源');
  const targetFolder = path.join(root, '目标');
  sourceFile = path.join(sourceFolder, '同名.json');
  targetFile = path.join(targetFolder, '同名.json');
  await mkdir(sourceFolder);
  await mkdir(targetFolder);
  const original = '{"nodes":[{"id":"first"}]}\r\n';
  await writeFile(sourceFile, original);
  await writeFile(targetFile, '{"nodes":[{"id":"second"}]}');

  assert.deepEqual(await adapter.moveFile('源/同名.json', '目标'), err('Destination already exists'));
  assert.equal(await readFile(sourceFile, 'utf8'), original);
  assert.equal(await readFile(targetFile, 'utf8'), '{"nodes":[{"id":"second"}]}');
  assert.deepEqual(await adapter.moveFile('源/同名.json', '源'), ok(true));
  assert.equal(await readFile(sourceFile, 'utf8'), original);

  fsSync.unlinkSync(targetFile);
  failSourceRemoval = true;
  assert.deepEqual(await adapter.moveFile('源/同名.json', '目标'), err('源文件正在使用'));
  assert.equal(await readFile(sourceFile, 'utf8'), original);
  assert.deepEqual(await readdir(targetFolder), []);

  failDestinationCleanup = true;
  const incomplete = await adapter.moveFile('源/同名.json', '目标');
  assert.equal(incomplete.ok, false);
  assert.match(incomplete.error, /源文件正在使用.*目标副本正在使用/);
  assert.equal(await readFile(sourceFile, 'utf8'), original);
  assert.equal(await readFile(targetFile, 'utf8'), original);

  failSourceRemoval = failDestinationCleanup = false;
  fsSync.unlinkSync(targetFile);
  assert.deepEqual(await adapter.moveFile('源/同名.json', '目标'), ok(true));
  assert.deepEqual(await readdir(sourceFolder), []);
  assert.equal(await readFile(targetFile, 'utf8'), original);
});

test('desktop cross-device move copies without replacement and preserves a changed source', async t => {
  let changedAfterCopy = false;
  let sourceFile, targetFile;
  const { root, adapter } = await desktop(t, {
    linkSync() { throw Object.assign(new Error('Cross-device link'), { code: 'EXDEV' }); },
    copyFileSync(from, to, mode) {
      assert.equal(mode, fsSync.constants.COPYFILE_EXCL);
      fsSync.copyFileSync(from, to, mode);
      if (changedAfterCopy) fsSync.writeFileSync(sourceFile, '{"nodes":[2]}');
    },
  });
  const sourceFolder = path.join(root, 'Source');
  const targetFolder = path.join(root, 'Destination');
  sourceFile = path.join(sourceFolder, 'Graph.json');
  targetFile = path.join(targetFolder, 'Graph.json');
  await mkdir(sourceFolder);
  await mkdir(targetFolder);
  await writeFile(sourceFile, '{"nodes":[1]}');
  await writeFile(targetFile, 'Existing destination');

  assert.deepEqual(await adapter.moveFile('Source/Graph.json', 'Destination'), err('Destination already exists'));
  assert.equal(await readFile(targetFile, 'utf8'), 'Existing destination');
  assert.equal(await readFile(sourceFile, 'utf8'), '{"nodes":[1]}');

  fsSync.unlinkSync(targetFile);
  changedAfterCopy = true;
  const conflict = await adapter.moveFile('Source/Graph.json', 'Destination');
  assert.equal(conflict.ok, false);
  assert.match(conflict.error, /文件在移动期间已变化.*保留目标文件/);
  assert.equal(await readFile(sourceFile, 'utf8'), '{"nodes":[2]}');
  assert.equal(await readFile(targetFile, 'utf8'), '{"nodes":[1]}');

  fsSync.unlinkSync(targetFile);
  changedAfterCopy = false;
  assert.deepEqual(await adapter.moveFile('Source/Graph.json', 'Destination'), ok(true));
  assert.deepEqual(await readdir(sourceFolder), []);
  assert.equal(await readFile(targetFile, 'utf8'), '{"nodes":[2]}');
});

test('deleting a graph cannot recursively remove a directory at that path', async t => {
  const { root, adapter } = await desktop(t);
  const replacement = path.join(root, 'workspace.json');
  await mkdir(replacement);
  await writeFile(path.join(replacement, 'keep.md'), 'keep');
  assert.equal((await adapter.deleteFile('workspace.json', { recursive: false })).ok, false);
  assert.equal(await readFile(path.join(replacement, 'keep.md'), 'utf8'), 'keep');
  await writeFile(path.join(root, 'graph.json'), '{}');
  assert.deepEqual(await adapter.deleteFile('graph.json', { recursive: false }), ok(true));
});

test('desktop file fingerprints use metadata and reject paths outside the allowed root', async t => {
  const { root, api, adapter } = await desktop(t, {
    promises: { ...fsSync.promises, readFile() { assert.fail('Fingerprint checks must not read content'); } },
  });
  const graph = path.join(root, 'graph.json');
  const markdown = path.join(root, '源.md');
  await writeFile(graph, '{}');
  await writeFile(markdown, '# 原文');

  const before = await adapter.statFile('graph.json');
  assert.equal(before.ok, true);
  assert.equal(before.value.size, 2);
  assert.ok(Number.isFinite(before.value.ctime));
  assert.deepEqual(Object.keys(before.value).sort(), ['ctime', 'mtime', 'size']);
  const later = new Date(before.value.mtime + 10_000);
  await utimes(graph, later, later);
  const after = await adapter.statFile('graph.json');
  assert.equal(after.value.size, before.value.size);
  assert.notEqual(after.value.mtime, before.value.mtime);
  assert.equal((await api.stat(markdown)).size, Buffer.byteLength('# 原文'));
  assert.deepEqual(await adapter.statFile('missing.json'), ok(null));
  assert.equal(await api.stat(path.join(root, 'missing.md')), null);

  const neighboring = path.join(root, '..', 'neighboring');
  await mkdir(neighboring);
  await writeFile(path.join(neighboring, 'private.md'), '# 私有内容');
  await symlink(neighboring, path.join(root, 'link'), 'junction');
  assert.deepEqual(await adapter.statFile('../neighboring/private.md'), err('Invalid file path'));
  assert.equal((await api.stat(path.join(neighboring, 'private.md'))).error, 'Access denied');
  assert.equal((await api.stat(path.join(root, 'link', 'private.md'))).error, 'Access denied');
});
