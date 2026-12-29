import type { GraphData } from './data/storage';
import { isCrossSpaceProxyEdge } from './cross-space-context';

type Edge = GraphData['edges'][number];

export interface NodeRelation {
  edge: Edge;
  sourceId: string;
  targetId: string;
  source: string;
  target: string;
  label: string;
  directed: boolean;
  duplicate?: number;
  folded?: boolean;
}

export interface NodeRelations {
  nodeId: string;
  nodeLabel: string;
  rows: NodeRelation[];
  paired?: boolean;
}

const endpointId = (endpoint: unknown) => typeof endpoint === 'object' && endpoint && 'id' in endpoint
  ? endpoint.id : endpoint;
const nodeLabel = (node: GraphData['nodes'][number]) => String(node.label ?? '').replace(/\s+/g, ' ').trim() || '未命名节点';

/** Each row keeps the original edge identity, even when two edges have the same visible text. */
export function collectNodeRelations(graph: GraphData, nodeId: string, options: { edges?: readonly Edge[]; folded?: boolean; peerId?: string } = {}): NodeRelations | null {
  const nodes = new Map<string, GraphData['nodes'][number]>();
  for (const node of graph.nodes) if (node && !node._dying) nodes.set(node.id, node);
  const anchor = nodes.get(nodeId);
  if (!anchor) return null;
  const peer = options.peerId && nodes.get(options.peerId);
  const rows: NodeRelation[] = [];
  const duplicates = new Map<string, NodeRelation[]>();
  for (const edge of options.edges ?? graph.edges) {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorReadOnly || isCrossSpaceProxyEdge(edge)) continue;
    const sourceId = endpointId(edge.source), targetId = endpointId(edge.target);
    if (typeof sourceId !== 'string' || typeof targetId !== 'string' || (!options.edges && sourceId !== nodeId && targetId !== nodeId)) continue;
    const source = nodes.get(sourceId), target = nodes.get(targetId);
    if (!source || !target) continue;
    const row: NodeRelation = {
      edge, sourceId, targetId, source: nodeLabel(source), target: nodeLabel(target),
      directed: edge.arrow === true, label: String(edge.label ?? '').trim(), ...(options.folded ? { folded: true } : {}),
    };
    const key = JSON.stringify([row.source, row.label.replace(/\s+/g, ' '), row.target, row.directed]);
    const group = duplicates.get(key);
    if (group) group.push(row); else duplicates.set(key, [row]);
    rows.push(row);
  }
  for (const same of duplicates.values()) {
    if (same.length > 1) same.forEach((row, index) => { row.duplicate = index + 1; });
  }
  return peer ? { nodeId, nodeLabel: `${nodeLabel(anchor)} · ${nodeLabel(peer)}`, rows, paired: true }
    : { nodeId, nodeLabel: nodeLabel(anchor), rows };
}
