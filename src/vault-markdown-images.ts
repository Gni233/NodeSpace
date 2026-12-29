import { isRelativeFilePath } from './file-adapter';
import { toFileUrl } from './media-file-url';
import { mediaTypeForFile } from './media-import';
import { joinVaultPath, type VaultIndex, type VaultResource } from './vault';

export interface VaultMarkdownImageReference {
  syntax: 'markdown' | 'wikilink';
  /** The destination after syntax unescaping and before URI decoding. */
  target: string;
}

export interface ResolvedVaultMarkdownImage {
  path: string;
  name: string;
  url: string;
}

export type VaultMarkdownImageResolver = (reference: VaultMarkdownImageReference) => ResolvedVaultMarkdownImage | null;

export interface VaultMarkdownImageSafContext {
  treeUrl: string;
  origin: string;
}

function decodePathPart(raw: string): string | null {
  try { return decodeURIComponent(raw.replace(/%(?![a-f\d]{2})/gi, '%25')); }
  catch { return null; }
}

export function parseVaultWikiImage(raw: string): (VaultMarkdownImageReference & { label: string }) | null {
  const body = /^!\[\[([^\[\]\r\n]+)\]\]$/.exec(raw)?.[1];
  if (!body) return null;
  const [name, alias] = body.split('|', 2).map(part => part.trim());
  const displayName = decodePathPart(name);
  if (!displayName || mediaTypeForFile(displayName) !== 'image') return null;
  const label = alias && !/^\d+(?:x\d+)?$/i.test(alias) ? alias : displayName;
  return { syntax: 'wikilink', target: name, label };
}

interface ImageLookup {
  key: (path: string) => string;
  notes: Set<string>;
  images: Map<string, VaultResource | null>;
}

const imageLookups = new WeakMap<VaultIndex, ImageLookup>();

function imageLookup(index: VaultIndex): ImageLookup {
  const cached = imageLookups.get(index);
  if (cached) return cached;
  const windows = /^[a-z]:[\\/]/i.test(index.rootPath);
  const key = (path: string) => windows ? path.toLowerCase() : path;
  const notes = new Set(index.notes.map(note => key(note.path)));
  const images = new Map<string, VaultResource | null>();
  for (const resource of index.attachments) {
    if (resource.kind !== 'image' || !isRelativeFilePath(resource.path)) continue;
    const id = key(resource.path);
    images.set(id, images.has(id) ? null : resource);
  }
  const lookup = { key, notes, images };
  imageLookups.set(index, lookup);
  return lookup;
}

/** Resolve a URL path against its indexed source without escaping the Vault root. */
export function resolveVaultMarkdownPath(sourcePath: string, target: string, allowRootRelative = false): string | null {
  const rooted = target.startsWith('/');
  if (!target || target.startsWith('//') || target.startsWith('\\') || /[?#]/.test(target) || (rooted && !allowRootRelative)) return null;
  const rawParts = (rooted ? target.slice(1) : target).split('/');
  if (['.', '..'].includes(decodePathPart(rawParts[rawParts.length - 1]) ?? '')) return null;
  const path = rooted ? [] : sourcePath.split('/').slice(0, -1);
  for (const raw of rawParts) {
    const part = decodePathPart(raw);
    if (!part) return null;
    if (part === '.') continue;
    if (part === '..') {
      if (!path.length) return null;
      path.pop();
      continue;
    }
    if (!isRelativeFilePath(part) || part.includes('/')) return null;
    path.push(part);
  }
  return path.join('/');
}

function safImageUrl(rootPath: string, source: string | undefined, saf: VaultMarkdownImageSafContext): string | null {
  if (!source) return null;
  try {
    const root = new URL(rootPath);
    const tree = new URL(saf.treeUrl);
    const image = new URL(source);
    const localTreePath = `/_capacitor_content_/${root.host}${root.pathname}`;
    const documentPrefix = `${localTreePath}/document/`;
    if (!/^\/tree\/[^/]+$/.test(root.pathname) || !/^https?:$/.test(tree.protocol)
      || tree.origin !== saf.origin || image.origin !== saf.origin
      || tree.username || tree.password || image.username || image.password || image.hash
      || tree.pathname !== localTreePath || !image.pathname.startsWith(documentPrefix)) return null;
    const documentId = image.pathname.slice(documentPrefix.length);
    return documentId && !documentId.includes('/') ? source : null;
  } catch { return null; }
}

/** Resolve an image within the indexed path of its source note. */
export function resolveVaultMarkdownImage(index: VaultIndex, sourcePath: string,
  reference: VaultMarkdownImageReference, saf?: VaultMarkdownImageSafContext): ResolvedVaultMarkdownImage | null {
  const provider = index.rootPath.startsWith('content://') ? saf : undefined;
  if (!index.isObsidianVault || !isRelativeFilePath(sourcePath)
    || (!provider && !/^(?:[a-z]:[\\/]|\/(?!\/))/i.test(index.rootPath))) return null;
  const { key, notes, images } = imageLookup(index);
  if (!notes.has(key(sourcePath))) return null;
  if (reference.syntax === 'wikilink' && reference.target.includes('/')) return null;
  const path = resolveVaultMarkdownPath(sourcePath, reference.target);
  const resource = path && images.get(key(path));
  if (!resource) return null;
  const url = provider
    ? safImageUrl(index.rootPath, resource.mediaUrl, provider)
    : resource.mediaUrl ? null : toFileUrl(joinVaultPath(index.rootPath, resource.path));
  return url ? { path: resource.path, name: resource.name, url } : null;
}
