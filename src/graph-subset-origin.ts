import type { GraphData } from './data/storage';
import { isRelativeFilePath } from './file-adapter';
import { isCrossSpaceProxyNode } from './cross-space-context';
import { getHierarchyFoldProjection } from './graph-visibility';
import { getStructureProjection } from './structure-nodes';

export interface GraphSubsetOrigin {
  version: 1;
  file: string;
  nodeIds: string[];
  createdAt: number;
}

const isGraphFile = (file: unknown): file is string => typeof file === 'string' && /\.json$/i.test(file) && isRelativeFilePath(file);

export function readGraphSubsetOrigin(value: unknown): GraphSubsetOrigin | null {
  if (!value || typeof value !== 'object') return null;
  const { version, file, nodeIds, createdAt } = value as Partial<GraphSubsetOrigin>;
  if (version !== 1 || !isGraphFile(file) || !Array.isArray(nodeIds) || typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null;
  const ids = [...new Set(nodeIds.filter(id => typeof id === 'string' && id.length > 0))];
  return ids.length ? { version, file, nodeIds: ids, createdAt } : null;
}

export function locateGraphSubsetOrigin(graph: GraphData, origin: GraphSubsetOrigin) {
  const liveIds = new Set(graph.nodes.filter(node => typeof node?.id === 'string' && !node._dying
    && !node._structureInteriorProxy && !isCrossSpaceProxyNode(node)).map(node => node.id));
  const present = origin.nodeIds.filter(id => liveIds.has(id));
  const missing = origin.nodeIds.length - present.length;
  if (!present.length) return { visible: [], missing };
  const { collapsedParentByMember } = getStructureProjection(graph);
  const hierarchy = getHierarchyFoldProjection(graph);
  const visible = new Set<string>();
  for (const id of present) {
    let anchor = id;
    const visited = new Set<string>();
    while (liveIds.has(anchor) && !visited.has(anchor)) {
      visited.add(anchor);
      const owner = collapsedParentByMember?.get(anchor) ?? hierarchy.foldedOwners.get(anchor);
      if (owner) anchor = owner;
      else {
        if (!hierarchy.hidden.has(anchor)) visible.add(anchor);
        break;
      }
    }
  }
  return { visible: [...visible], missing };
}

interface OriginMove { from: string; to: string; at: number }

/** Follow file-tree moves in the current workspace, including links in closed graphs. */
export class GraphSubsetOriginMoves {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>, private readonly key: () => string) {}

  private read(): OriginMove[] {
    try {
      const value = JSON.parse(this.storage.getItem(this.key()) ?? '[]');
      return Array.isArray(value) ? value.filter(move => isGraphFile(move?.from) && isGraphFile(move?.to) && Number.isFinite(move?.at)) : [];
    } catch { return []; }
  }

  record(from: string, to: string, at = Date.now()): void {
    if (from === to || !isGraphFile(from) || !isGraphFile(to)) return;
    const moves = this.read();
    moves.push({ from, to, at });
    try { this.storage.setItem(this.key(), JSON.stringify(moves.slice(-512))); } catch { /* use the saved path */ }
  }

  resolve(origin: Pick<GraphSubsetOrigin, 'file' | 'createdAt'>): string {
    let file = origin.file;
    for (const move of this.read()) if (move.at >= origin.createdAt && move.from === file) file = move.to;
    return file;
  }
}
