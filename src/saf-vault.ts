import { Capacitor } from '@capacitor/core';
import { joinPath } from './file-adapter';
import { safListWorkspaceEntries, safReadFile, type SAFDirectory, type SAFWorkspaceEntry } from './saf-bridge';
import type { VaultIndex, VaultResource } from './vault';

export interface SAFVaultMount {
  directory: SAFDirectory;
  graphDirectory: 'NodeSpace' | 'Graph233';
  legacyRootGraphs: string[];
}

const MEDIA_EXTENSIONS = new Map<string, VaultResource['kind']>([
  ...['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].map(ext => [ext, 'image'] as const),
  ...['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a'].map(ext => [ext, 'audio'] as const),
  ...['mp4', 'webm', 'mov', 'avi', 'mkv'].map(ext => [ext, 'video'] as const),
  ['pdf', 'pdf'],
]);

export async function detectSAFVault(directory: SAFDirectory): Promise<SAFVaultMount | null> {
  const entries = await safListWorkspaceEntries();
  const hasDirectory = (name: string) => entries.some(entry => entry.kind === 'directory' && entry.name === name);
  if (!hasDirectory('.obsidian')) return null;

  // Retain graphs saved at the Vault root by earlier Android versions.
  const legacyRootGraphs: string[] = [];
  for (const entry of entries) {
    if (entry.kind !== 'file' || !/\.json$/i.test(entry.name)) continue;
    const text = await safReadFile(entry.path).catch(() => null);
    if (text === null) continue;
    try {
      const graph = JSON.parse(text);
      if (Array.isArray(graph?.nodes) && Array.isArray(graph?.edges)) legacyRootGraphs.push(entry.path);
    } catch { /* Other JSON documents do not belong to NodeSpace. */ }
  }
  return { directory, graphDirectory: hasDirectory('Graph233') ? 'Graph233' : 'NodeSpace', legacyRootGraphs: legacyRootGraphs.sort() };
}

function isPublicPath(entry: SAFWorkspaceEntry) {
  const segments = entry.path.split('/');
  if (entry.kind === 'file') segments.pop();
  return segments.every(segment => !segment.startsWith('.') && segment !== 'node_modules');
}

export async function scanSAFVault(mount: SAFVaultMount): Promise<VaultIndex> {
  const entries = await safListWorkspaceEntries(true);
  const notes: VaultResource[] = [];
  const attachments: VaultResource[] = [];
  const graphs: VaultResource[] = [];
  const directories: string[] = [];
  const graphPrefix = `${mount.graphDirectory}/`;
  for (const entry of entries) {
    if (!isPublicPath(entry)) continue;
    if (entry.kind === 'directory') {
      directories.push(entry.path);
      continue;
    }
    const { path, name, size, mtime } = entry;
    const dot = name.lastIndexOf('.');
    if (dot < 0) continue;
    const extension = name.slice(dot + 1).toLowerCase();
    const resource = { path, name, size, mtime };
    if (extension === 'md') {
      notes.push({ ...resource, kind: 'markdown', title: name.slice(0, dot) });
    } else if (extension === 'json' && path.startsWith(graphPrefix)) {
      graphs.push({ ...resource, kind: 'graph' });
    } else {
      const kind = MEDIA_EXTENSIONS.get(extension);
      if (kind && entry.uri) attachments.push({ ...resource, kind, mediaUrl: Capacitor.convertFileSrc(entry.uri) });
    }
  }
  return {
    rootPath: mount.directory.path,
    name: mount.directory.name,
    isObsidianVault: true,
    graphRootPath: joinPath(mount.directory.path, mount.graphDirectory),
    graphRootRelative: mount.graphDirectory,
    graphRootSource: mount.graphDirectory === 'Graph233' ? 'legacy' : 'default',
    notes, attachments, graphs, directories,
    stats: { notes: notes.length, attachments: attachments.length, graphs: graphs.length, headings: 0 },
  };
}
