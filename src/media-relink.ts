import { mediaTypeForFile, readBrowserMediaSources, releaseMediaSources, type MediaImportSource } from './media-import';

type PendingKey = 'media' | 'missingAttachment';
type BinaryType = 'image' | 'audio' | 'video' | 'pdf';
const accepts: Record<BinaryType, string> = { image: 'image/*', audio: 'audio/*', video: 'video/*', pdf: 'application/pdf,.pdf' };

export function pendingMediaReference(node: any, key: PendingKey): { reference: string; type: BinaryType; accept: string } | null {
  // Never replace an existing media or a live/pending source pointer implicitly.
  if (node?.resourceRef || node?.sourceRef || node?.spaceRef || node?.backupReferences?.vault || node?.backupReferences?.space || node?.mediaUrl) return null;
  const pending = node?.backupReferences?.[key];
  if (!pending || typeof pending.reference !== 'string'
    || !Object.prototype.hasOwnProperty.call(accepts, pending.type)) return null;
  const type = pending.type as BinaryType;
  return { reference: pending.reference, type, accept: accepts[type] };
}

/** Adopt an explicitly selected local file into the existing node only after successful storage.
 * Failure or stale context releases the unused attachment; a historical pointer is never fetched. */
export async function relinkPendingMedia(
  node: any, key: PendingKey, file: File,
  options: {
    stillCurrent: () => boolean;
    beforeApply: () => void;
    prepare?: (files: readonly File[]) => Promise<{ sources: MediaImportSource[]; unsupported: string[] }>;
  },
): Promise<boolean> {
  const original = pendingMediaReference(node, key);
  if (!original || !options.stillCurrent()) return false;
  const detected = mediaTypeForFile(file.name, file.type);
  const mimeType = mediaTypeForFile('', file.type);
  if (detected !== original.type || (mimeType && mimeType !== original.type)) return false;
  const { sources } = await (options.prepare ?? readBrowserMediaSources)([file]);
  let adopted = false;
  try {
    const current = pendingMediaReference(node, key);
    if (!options.stillCurrent() || !current || current.reference !== original.reference
      || current.type !== original.type || sources.length !== 1 || sources[0].type !== original.type) return false;
    options.beforeApply();
    const remaining = { ...node.backupReferences };
    delete remaining[key];
    node.mediaType = original.type;
    node.mediaUrl = sources[0].value;
    if (Object.keys(remaining).length) node.backupReferences = remaining;
    else delete node.backupReferences;
    adopted = true;
    return true;
  } finally {
    if (!adopted) releaseMediaSources(sources);
  }
}
