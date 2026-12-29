import type { FileEntry } from './file-adapter';

const INTERNAL_PREVIEW_GRAPH = /^__reference_preview(?:_v\d+)?(?:\.json)?$/i;

function entryBaseName(name: string): string {
  return String(name || '').replace(/\\/g, '/').split('/').pop() || '';
}

/**
 * Reference-preview fixtures are implementation artifacts, not user spaces.
 * Keep them on disk for diagnostics while preventing them from competing with
 * actual spaces in the navigation shelf.
 */
export function filterUserFacingGraphEntries(entries: readonly FileEntry[]): FileEntry[] {
  return entries.flatMap(entry => {
    if (entry.kind === 'file') {
      return INTERNAL_PREVIEW_GRAPH.test(entryBaseName(entry.name)) ? [] : [{ ...entry }];
    }
    const children = filterUserFacingGraphEntries(entry.children || []);
    return children.length > 0 ? [{ ...entry, children }] : [];
  });
}

/** Adapter inventories may use nested basenames or already-qualified relative IDs. */
export function userFacingGraphPaths(entries: readonly FileEntry[]): string[] {
  const paths = new Set<string>();
  visitEntries(entries, '', (entry, path) => {
    if (entry.kind === 'file' && !INTERNAL_PREVIEW_GRAPH.test(entryBaseName(path))) paths.add(path);
  });
  return [...paths];
}

export function graphDestinationFolders(entries: readonly FileEntry[]): string[] {
  const directories = new Set<string>();
  visitEntries(entries, '', (entry, path) => {
    if (entry.kind === 'file' && INTERNAL_PREVIEW_GRAPH.test(entryBaseName(path))) return;
    const parts = path.split('/');
    if (entry.kind === 'file') parts.pop();
    for (let length = 1; length <= parts.length; length++) directories.add(parts.slice(0, length).join('/'));
  });
  return ['', ...[...directories].sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }))];
}

function visitEntries(entries: readonly FileEntry[], parent: string, visit: (entry: FileEntry, path: string) => void): void {
  for (const entry of entries) {
    if (!entry.name) continue;
    const path = !parent || entry.name.startsWith(`${parent}/`) ? entry.name : `${parent}/${entry.name}`;
    visit(entry, path);
    if (entry.kind === 'directory') visitEntries(entry.children || [], path, visit);
  }
}
