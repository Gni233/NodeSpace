import type { GraphData } from './data/storage';
import { createNodeIds } from './node-order';
import { saveBrowserAttachment } from './media-assets';

export type ImportedMediaType = 'image' | 'audio' | 'video' | 'pdf' | 'md';
export const MEDIA_FILE_ACCEPT = 'image/*,audio/*,video/*,application/pdf,.md,.markdown,.txt,.csv,.json,.yaml,.yml,.log';

export function mediaTypeForFile(name: string, mime = ''): ImportedMediaType | null {
  if (/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(name) || mime.startsWith('image/')) return 'image';
  if (/\.(mp3|wav|ogg|flac|aac|m4a|opus)$/i.test(name) || mime.startsWith('audio/')) return 'audio';
  if (/\.(mp4|webm|mov|avi|mkv)$/i.test(name) || mime.startsWith('video/')) return 'video';
  if (/\.pdf$/i.test(name) || mime === 'application/pdf') return 'pdf';
  if (/\.(md|markdown|txt|csv|json|ya?ml|log)$/i.test(name) || mime.startsWith('text/')) return 'md';
  return null;
}

export interface MediaImportSource {
  name: string;
  type: ImportedMediaType;
  value: string;
  /** Original place in the drop, including any unsupported files. */
  fileIndex?: number;
  /** Prepared attachments belong to the graph only after a successful commit. */
  release?: () => void;
}

interface MediaPoint {
  x: number;
  y: number;
}

export interface MediaImportPlacement extends MediaPoint {
  fixed?: boolean;
  gridStep?: number;
  positions?: readonly MediaPoint[];
}

type ImportedNode = GraphData['nodes'][number];

export function createImportedImageBatch(graph: GraphData, created: readonly ImportedNode[]) {
  const entries = created.filter(node => node.mediaType === 'image').map(node => ({ id: node.id, node }));
  if (entries.length < 2) return;
  return {
    read(activeGraph: GraphData, current: ImportedNode, canRead?: (node: ImportedNode) => boolean) {
      if (activeGraph !== graph) return;
      const live = new Set(graph.nodes);
      const images = entries.filter(({ id, node }) => node.id === id && node.mediaType === 'image'
        && !node._dying && live.has(node) && (!canRead || canRead(node)));
      const index = images.findIndex(({ node }) => node === current);
      if (index < 0 || images.length < 2) return;
      return {
        index, count: images.length,
        previous: images[index - 1]?.node,
        next: images[index + 1]?.node,
      };
    },
  };
}

export function planMediaDropPositions({ count, anchor, frame, spacing, allowTwoColumns, gridStep = 0 }: {
  count: number;
  anchor: MediaPoint;
  frame: { left: number; top: number; right: number; bottom: number };
  spacing: MediaPoint;
  allowTwoColumns: boolean;
  gridStep?: number;
}): MediaPoint[] {
  const distance = (gap: number) => gridStep ? Math.ceil(gap / gridStep) * gridStep : gap;
  const roundToGrid = (value: number, round: typeof Math.ceil) => gridStep ? round(value / gridStep) * gridStep : value;
  const stepX = distance(spacing.x), stepY = distance(spacing.y);
  const left = roundToGrid(frame.left, Math.ceil), right = roundToGrid(frame.right, Math.floor);
  const top = roundToGrid(frame.top, Math.ceil), bottom = roundToGrid(frame.bottom, Math.floor);
  const columns = count > 1 && allowTwoColumns && right - left >= stepX ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const x = Math.max(left, Math.min(right - (columns - 1) * stepX, roundToGrid(anchor.x, Math.round)));
  const y = Math.max(top, Math.min(bottom - (rows - 1) * stepY, roundToGrid(anchor.y, Math.round)));
  return Array.from({ length: count }, (_, i) => ({ x: x + (i % columns) * stepX, y: y + Math.floor(i / columns) * stepY }));
}

export function releaseMediaSources(sources: readonly MediaImportSource[]): void {
  for (const source of sources) source.release?.();
}

/** Text attachments store their contents, rather than rendering a blob URL as Markdown. */
export async function readBrowserMediaSources(
  files: readonly File[],
  prepareBinary: (file: File) => Promise<{ value: string; release?: () => void }> = saveBrowserAttachment,
): Promise<{ sources: MediaImportSource[]; unsupported: string[] }> {
  const sources: MediaImportSource[] = [], unsupported: string[] = [];
  try {
    for (const [fileIndex, file] of files.entries()) {
      const type = mediaTypeForFile(file.name, file.type);
      if (!type) { unsupported.push(file.name); continue; }
      if (type === 'md') sources.push({ name: file.name, type, fileIndex, value: await file.text() });
      else {
        const prepared = await prepareBinary(file);
        sources.push({ name: file.name, type, fileIndex, ...prepared });
      }
    }
    return { sources, unsupported };
  } catch (error) {
    releaseMediaSources(sources);
    throw error;
  }
}

export interface MediaImportContext<Owner> {
  getGraph: (owner: Owner) => GraphData;
  canMutate: (owner: Owner) => boolean;
  /** A structure's identity is part of the destination, independent of focus. */
  getContextKey: (owner: Owner) => string | null;
  getOrigin: (owner: Owner) => { x: number; y: number };
  /** Commits the complete batch with one history entry. False leaves the graph untouched. */
  commit: (owner: Owner, graph: GraphData, nodes: any[], contextKey: string | null) => boolean;
}

/** A pending file picker keeps its original destination; it cannot follow later focus changes. */
export function createMediaImportSession<Owner>(
  owner: Owner,
  context: MediaImportContext<Owner>,
  placement?: MediaImportPlacement,
) {
  const graph = context.getGraph(owner), key = context.getContextKey(owner);
  const point = placement ?? context.getOrigin(owner), origin = { x: point.x, y: point.y };
  const gridStep = placement?.gridStep;
  const spacing = gridStep ? Math.ceil(48 / gridStep) * gridStep : 48;
  const positions = placement?.positions?.map(point => ({ ...point }));
  const fixed = Boolean(placement?.fixed);
  const adopted = new Set<MediaImportSource>();
  let completed = false;
  const valid = () => !completed && graph.settings?.sourceMode !== 'vault-readonly'
    && context.canMutate(owner) && context.getGraph(owner) === graph
    && context.getContextKey(owner) === key;
  return {
    valid,
    add(sources: readonly MediaImportSource[]): any[] {
      if (!valid() || sources.length === 0 || !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) {
        releaseMediaSources(sources.filter(source => !adopted.has(source))); return [];
      }
      const ids = createNodeIds(graph.nodes, sources.length);
      const nodes = sources.map((source, index) => {
        const position = positions?.[source.fileIndex ?? index];
        const x = position?.x ?? origin.x + index % 3 * spacing;
        const y = position?.y ?? origin.y + Math.floor(index / 3) * spacing;
        return {
          id: ids[index], label: source.name, headingLevel: 4, tags: [],
          x, y, ...(fixed ? { fixed: true, fx: x, fy: y } : {}),
          mediaType: source.type, mediaUrl: source.value, _isNew: true,
        };
      });
      try {
        if (context.commit(owner, graph, nodes, key)) {
          completed = true;
          for (const source of sources) adopted.add(source);
          return nodes;
        }
      } catch (error) {
        // A rendering/save callback may fail after adoption; retain any referenced files.
        releaseMediaSources(sources.filter((_source, index) => !graph.nodes.includes(nodes[index])));
        throw error;
      }
      releaseMediaSources(sources);
      return [];
    },
  };
}
