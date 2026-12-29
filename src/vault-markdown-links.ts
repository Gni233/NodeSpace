import { isRelativeFilePath } from './file-adapter';
import type { VaultIndex, VaultResource } from './vault';
import { resolveVaultMarkdownPath } from './vault-markdown-images';

const noteExtension = /\.(?:md|markdown)$/i;

export function isVaultMarkdownLink(href: string): boolean {
  if (!href || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return false;
  const path = href.split(/[?#]/, 1)[0];
  try { return noteExtension.test(decodeURIComponent(path)); }
  catch { return noteExtension.test(path); }
}

const lookups = new WeakMap<VaultIndex, Map<string, VaultResource | null>>();

export function resolveVaultMarkdownLink(index: VaultIndex, sourcePath: string, href: string):
  { note: VaultResource; fragment?: string } | null {
  if (!index.isObsidianVault || !isRelativeFilePath(sourcePath) || !isVaultMarkdownLink(href)) return null;
  const fragmentAt = href.indexOf('#');
  const target = fragmentAt < 0 ? href : href.slice(0, fragmentAt);
  const path = resolveVaultMarkdownPath(sourcePath, target, true);
  if (!path || !noteExtension.test(path)) return null;

  const windows = /^[a-z]:[\\/]/i.test(index.rootPath);
  const key = (value: string) => windows ? value.toLowerCase() : value;
  let notes = lookups.get(index);
  if (!notes) {
    notes = new Map();
    for (const note of index.notes) {
      if (note.kind !== 'markdown' || !isRelativeFilePath(note.path)) continue;
      const id = key(note.path);
      notes.set(id, notes.has(id) ? null : note);
    }
    lookups.set(index, notes);
  }
  if (!notes.get(key(sourcePath))) return null;
  const note = notes.get(key(path));
  if (!note) return null;
  return { note, fragment: fragmentAt < 0 ? undefined : href.slice(fragmentAt + 1) || undefined };
}
