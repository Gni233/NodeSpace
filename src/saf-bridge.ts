/**
 * SAF (Storage Access Framework) 原生桥接
 * 通过 Capacitor 插件 SafPlugin 调起 Android 原生目录选择器
 * 实现 Obsidian 式持久化目录读写
 */

import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { type FileAdapter, type FileEntry, type FileFingerprint, isRelativeFilePath, joinPath, ok, err, replacePathName, withGraphWriteLocks } from './file-adapter';

export interface SAFDirectory {
  path: string;
  name: string;
}

export interface SAFWorkspaceEntry {
  path: string;
  name: string;
  kind: 'file' | 'directory';
  size: number;
  mtime: number;
  uri?: string;
}

const plugin = () => (window as any).Capacitor?.Plugins?.SafPlugin;

export async function safPickDirectory(): Promise<SAFDirectory | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const result = await p.pickDirectory();
    return { path: result.path, name: result.name };
  } catch (e: any) {
    // 抛出错误让上层处理
    throw new Error(e?.message || 'SAF pickDirectory failed');
  }
}

export async function safRestoreDirectory(): Promise<SAFDirectory | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const result = await p.restoreDirectory();
    return { path: result.path, name: result.name };
  } catch {
    return null;
  }
}

export async function safListWorkspaceEntries(recursive = false): Promise<SAFWorkspaceEntry[]> {
  const { entries } = await plugin().listWorkspaceEntries({ recursive });
  return entries;
}

export async function safListFiles(directory = ''): Promise<FileEntry[]> {
  const p = plugin();
  if (!p) return [];
  try {
    const result = await p.listFiles({ directory });
    return (result.files || []) as FileEntry[];
  } catch (e: any) {
    throw new Error(e?.message || 'SAF listFiles failed');
  }
}

export async function safReadFile(fileName: string): Promise<string | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const result = await p.readFile({ fileName });
    return result.data as string;
  } catch (e: any) {
    if (e?.message === `File not found: ${fileName}`) return null;
    throw new Error(e?.message || 'SAF readFile failed');
  }
}

export async function safStatFile(fileName: string): Promise<FileFingerprint | undefined> {
  const p = plugin();
  if (!p?.statFile) return undefined;
  const { size, mtime } = await p.statFile({ fileName });
  if (typeof size !== 'number' || typeof mtime !== 'number') return undefined;
  return { size, mtime };
}

export async function safWriteFile(fileName: string, data: string): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  try {
    await p.writeFile({ fileName, data });
    return true;
  } catch (e: any) {
    throw new Error(e?.message || 'SAF writeFile failed');
  }
}

export async function safDeleteFile(fileName: string): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  try {
    await p.deleteFile({ fileName });
    return true;
  } catch (e: any) {
    throw new Error(e?.message || 'SAF deleteFile failed');
  }
}

export function safIsAvailable(): boolean {
  return !!plugin();
}

export async function safSaveBackup(fileName: string, data: string): Promise<boolean> {
  const p = plugin();
  if (!p) throw new Error('系统文件选择器不可用');

  const cacheName = `nodespace-backup-${crypto.randomUUID()}.json`;
  const cache = { directory: Directory.Cache, path: cacheName, encoding: Encoding.UTF8 };
  const chunkSize = 1024 * 1024;
  try {
    await Filesystem.writeFile({ ...cache, data: '' });
    for (let start = 0; start < data.length;) {
      let end = Math.min(start + chunkSize, data.length);
      const tail = data.charCodeAt(end - 1);
      // Keep surrogate pairs together when encoding each chunk as UTF-8.
      if (end < data.length && tail >= 0xd800 && tail <= 0xdbff) end--;
      await Filesystem.appendFile({ ...cache, data: data.slice(start, end) });
      start = end;
    }
    const result = await p.saveBackup({ fileName, cacheName });
    return result?.saved === true;
  } finally {
    await Filesystem.deleteFile(cache).catch(() => {});
  }
}

export async function safSaveGraphPrint(fileName: string, file: Blob, extension: 'png' | 'html'): Promise<boolean> {
  const p = plugin();
  if (!p) throw new Error('系统文件选择器不可用');
  const cacheName = `nodespace-print-${crypto.randomUUID()}.${extension}`;
  const cache = { directory: Directory.Cache, path: cacheName };
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result.split(',', 2)[1] : undefined;
      if (result === undefined) reject(new Error('无法读取图页文件'));
      else resolve(result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('无法读取图页文件'));
    reader.readAsDataURL(file);
  });
  try {
    await Filesystem.writeFile({ ...cache, data });
    const result = await p.saveGraphPrint({ fileName, cacheName });
    return result?.saved === true;
  } finally {
    await Filesystem.deleteFile(cache).catch(() => {});
  }
}

export function createSAFAdapter(graphDirectory: string | null = '', rootGraphs: readonly string[] = []): FileAdapter {
  const legacyPaths = new Map<string, string>();
  let legacyPathsInitialized = false;
  const graphPath = (fileName: string) => {
    if (graphDirectory === null) throw new Error('Unable to identify the selected directory');
    if (!isRelativeFilePath(fileName)) throw new Error('Invalid relative path');
    return joinPath(graphDirectory, fileName);
  };
  const existingPath = (fileName: string) => legacyPaths.get(fileName) ?? graphPath(fileName);
  const list = async (): Promise<FileEntry[]> => {
    if (graphDirectory === null) throw new Error('Unable to identify the selected directory');
    const files = await safListFiles(graphDirectory);
    if (!rootGraphs.length) return files;
    const roots = new Set((await safListFiles()).map(file => file.name));
    if (!legacyPathsInitialized) {
      const key = (name: string) => name.normalize('NFC').toLowerCase();
      const names = new Set(files.map(file => key(file.name)));
      for (const path of rootGraphs) {
        if (!roots.has(path)) continue;
        let name = path;
        for (let i = 1; names.has(key(name)); i++) {
          name = path.replace(/\.json$/i, i === 1 ? '（旧版）.json' : `（旧版 ${i}）.json`);
        }
        names.add(key(name));
        legacyPaths.set(name, path);
      }
      legacyPathsInitialized = true;
    }
    // Keep the mapping fixed while a graph may be open. An external same-name file is picked up on remount.
    const visible = files.filter(file => !legacyPaths.has(file.name));
    for (const [name, path] of legacyPaths) {
      if (roots.has(path)) visible.push({ name, kind: 'file', children: [] });
    }
    return visible;
  };
  const dedup = async (baseName: string): Promise<string> => {
    const r = await list();
    const parts = baseName.split('/');
    const leaf = parts.pop()!;
    let entries = r;
    for (const part of parts) entries = entries.find(entry => entry.kind === 'directory' && entry.name === part)?.children ?? [];
    let n = 2;
    let name: string;
    do {
      name = leaf.replace(/\.json$/i, '') + ' ' + n + '.json';
      n++;
    } while (entries.some(file => file.name === name));
    return joinPath(parts.join('/'), name);
  };

  const relocate = async (oldPath: string, newPath: string) => {
    if (!isRelativeFilePath(oldPath) || !isRelativeFilePath(newPath)) return err('Invalid file path');
    return withGraphWriteLocks([oldPath, newPath], async () => {
      if (!safIsAvailable()) return err('SAF not available');
      const source = existingPath(oldPath);
      const raw = await safReadFile(source);
      if (raw === null) return err('Source not found');
      if (oldPath === newPath) return ok(true);
      const target = graphPath(newPath);
      if (legacyPaths.has(newPath) || await safReadFile(target) !== null) return err('Destination already exists');
      if (!await safWriteFile(target, raw)) return err('Move write failed');
      // SAF providers do not offer an atomic compare-and-delete. Verify both copies
      // before attempting deletion; never remove the new copy after an uncertain outcome.
      if (await safReadFile(source) !== raw || await safReadFile(target) !== raw) {
        return err('File changed during move; destination copy retained');
      }
      try {
        if (!await safDeleteFile(source)) return err('Source deletion failed; destination copy retained');
      } catch {
        return err('Source deletion failed; destination copy retained');
      }
      legacyPaths.delete(oldPath);
      return ok(true);
    });
  };

  return {
    async listFiles() {
      if (!safIsAvailable()) return ok([]);
      try { return ok(await list()); }
      catch (e: any) { return err(e.message); }
    },
    async readFile(fileName) {
      if (!safIsAvailable()) return ok(null);
      try { return ok(await safReadFile(existingPath(fileName))); }
      catch (e: any) { return err(e.message); }
    },
    async statFile(fileName) {
      try { return ok(await safStatFile(existingPath(fileName)) ?? null); }
      catch (e: any) { return err(e.message); }
    },
    async writeFile(fileName, data) {
      if (!safIsAvailable()) return err('SAF not available');
      try { return ok(await safWriteFile(existingPath(fileName), data)); }
      catch (e: any) { return err(e.message); }
    },
    async deleteFile(fileName) {
      if (!safIsAvailable()) return err('SAF not available');
      try {
        if (!await safDeleteFile(existingPath(fileName))) return err('SAF delete failed');
        legacyPaths.delete(fileName);
        return ok(true);
      }
      catch (e: any) { return err(e.message); }
    },
    async renameFile(oldPath, newName) {
      try { return await relocate(oldPath, replacePathName(oldPath, newName)); }
      catch (e: any) { return err(e.message); }
    },
    async copyFile(path) {
      try {
        const raw = await safReadFile(existingPath(path));
        if (raw === null) return err('Source not found');
        const newPath = await dedup(path);
        await safWriteFile(graphPath(newPath), raw);
        return ok(true);
      } catch (e: any) { return err(e.message); }
    },
    async moveFile(srcPath, dstDir) {
      try { return await relocate(srcPath, joinPath(dstDir, srcPath.split('/').pop()!)); }
      catch (e: any) { return err(e.message); }
    },
    async createDirectory(dirPath) {
      if (graphDirectory === '') return ok(true);
      try {
        await plugin().createDirectory({ directory: graphPath(dirPath) });
        return ok(true);
      } catch (e: any) { return err(e.message); }
    },
    async suggestCopyName(baseName) {
      try { return ok(await dedup(baseName)); }
      catch (e: any) { return err(e.message); }
    },
  };
}
