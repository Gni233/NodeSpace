import type { FileFingerprint } from './file-adapter';
import { isStoredAttachment, readBrowserAttachment } from './media-assets';
import { toFileUrl } from './media-file-url';
import { coverFileVersion, coverFingerprint, createWorkbenchCoverCache, type WorkbenchCoverCacheKey } from './workbench-cover-cache';

type BlobThumbnail = { width: number; height: number; blob: Blob };
export type ImageThumbnail = BlobThumbnail | { width: number; height: number; source: string };
type ImageSource = { kind: 'stored' | 'data' | 'local' | 'remote'; value: string; path?: string };
export type ReadImageFileStat = (path: string) => Promise<(FileFingerprint & { isDir?: boolean }) | { error: string } | null> | undefined;

export function imagePreviewSource(value: string, origin = ''): ImageSource | undefined {
  if (isStoredAttachment(value)) return { kind: 'stored', value };
  if (/^data:image\//i.test(value)) return { kind: 'data', value };
  try {
    const url = new URL(toFileUrl(value));
    if (url.protocol === 'file:') {
      const pathname = decodeURIComponent(url.pathname);
      const path = url.hostname ? `\\\\${url.hostname}${pathname.replace(/\//g, '\\')}` : pathname.replace(/^\/(?=[a-z]:\/)/i, '');
      return { kind: 'local', value: url.href, path };
    }
    if (url.protocol === 'blob:' && url.origin === origin) return { kind: 'local', value: url.href };
    if (!['http:', 'https:', 'capacitor:'].includes(url.protocol) || url.username || url.password) return;
    const local = url.origin === origin && /^\/_capacitor_(?:file|content)_\//.test(url.pathname);
    if (local || url.protocol !== 'capacitor:') return { kind: local ? 'local' : 'remote', value: url.href };
  } catch { /* The value is not an image location this client can open. */ }
}

export function imagePreviewDimensions(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function readImageFileRevision(source: ImageSource, statPath?: ReadImageFileStat, availableVersion?: string) {
  const original = { url: source.value, version: availableVersion };
  if (!source.path || !statPath) return original;
  const stat = await statPath(source.path)?.catch(() => undefined);
  if (stat === null || (stat && 'isDir' in stat && stat.isDir)) return null;
  if (!stat || !('size' in stat)) return original;
  const version = coverFileVersion(stat) ?? availableVersion;
  if (!version) return original;
  const url = new URL(source.value);
  url.searchParams.set('ns-preview', version);
  return { url: url.href, version };
}

export function createImagePreviewLoader(statPath?: ReadImageFileStat) {
  const cache = createWorkbenchCoverCache<BlobThumbnail>({ databaseName: 'nodespace-image-previews', maxEntries: 128 });
  const pending = new Map<string, Promise<ImageThumbnail | null>>();

  async function load(scope: string, source: ImageSource, availableVersion?: string): Promise<ImageThumbnail | null> {
    const revision = await readImageFileRevision(source, statPath, availableVersion);
    if (!revision) return null;
    const { url } = revision;
    const version = source.kind === 'stored' || source.kind === 'data' ? 'embedded' : revision.version;
    const key: WorkbenchCoverCacheKey | undefined = version && source.kind !== 'remote' ? {
      scope, id: source.kind === 'data' ? coverFingerprint(source.value) : source.value, version, theme: 'thumbnail-384-v1',
    } : undefined;
    const requestKey = JSON.stringify([scope, source.value, version]);
    const current = pending.get(requestKey);
    if (current) return current;
    const request = decode(source, url, key).finally(() => pending.delete(requestKey));
    pending.set(requestKey, request);
    return request;
  }

  async function decode(source: ImageSource, url: string, key?: WorkbenchCoverCacheKey): Promise<ImageThumbnail | null> {
    const saved = key && await cache.get(key);
    if (saved) return saved;

    let original: Blob | undefined;
    let objectUrl = '';
    try {
      if (source.kind === 'stored') {
        original = await readBrowserAttachment(source.value);
        objectUrl = URL.createObjectURL(original);
      }
      const image = new Image();
      image.referrerPolicy = 'no-referrer';
      image.src = objectUrl || url;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      if (width < 1 || height < 1) return null;
      if (source.kind === 'remote') return { width, height, source: url };
      try {
        const size = imagePreviewDimensions(width, height, 384, 384);
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(width, size.width);
        canvas.height = Math.min(height, size.height);
        const context = canvas.getContext('2d');
        if (context) {
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .87));
          if (blob) {
            const thumbnail = { width, height, blob };
            if (key) cache.set(key, thumbnail);
            return thumbnail;
          }
        }
      } catch { /* Cross-origin images can still be displayed in an img element. */ }
      return original ? { width, height, blob: original } : { width, height, source: url };
    } catch { return null; }
    finally { if (objectUrl) URL.revokeObjectURL(objectUrl); }
  }

  return load;
}
