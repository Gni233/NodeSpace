type Point = { x: number; y: number };
interface DraftNodeInput {
  id: string | number;
  label?: string;
  x?: number;
  y?: number;
  radius?: number;
}
type Endpoint = string | number | { id: string | number };
interface DraftEdgeInput {
  source: Endpoint;
  target: Endpoint;
  label?: string;
  color?: string;
  lineStyle?: string;
  arrow?: string | boolean;
  kind?: string;
  relationType?: string;
}
export interface DraftNode {
  id: string;
  label: string;
  position?: Point;
  radius: number;
}
export interface DraftEdge {
  source: string;
  target: string;
  label: string;
  appearance: string;
}
export interface DraftScene { nodes: DraftNode[]; edges: DraftEdge[] }
export interface GraphDraft extends DraftScene { id: string; title: string; savedAt: number }
export interface DraftNodeChange { before?: DraftNode; after?: DraftNode; renamed?: boolean; moved?: boolean }
export interface DraftEdgeChange { before?: DraftEdge; after?: DraftEdge }
export interface DraftComparison { nodes: DraftNodeChange[]; edges: DraftEdgeChange[] }
export type DraftSide = 'overlay' | 'before' | 'after';
type DraftChange =
  | { node: DraftNodeChange; edge?: never }
  | { node?: never; edge: DraftEdgeChange };
export type DraftReviewEntry = DraftChange & { key: string; type: string; text: string; before: string; after: string };

const endpointId = (value: Endpoint) => String(typeof value === 'object' ? value?.id : value);
const positionOf = (value: Partial<Point>): Point | undefined =>
  Number.isFinite(value.x) && Number.isFinite(value.y) ? { x: value.x!, y: value.y! } : undefined;

export function describeDraftEdge(edge: DraftEdgeInput): DraftEdge {
  return {
    source: endpointId(edge.source), target: endpointId(edge.target), label: typeof edge.label === 'string' ? edge.label : '',
    appearance: JSON.stringify([edge.color ?? null, edge.lineStyle ?? null, edge.arrow ?? null, edge.kind ?? edge.relationType ?? null]),
  };
}

export const draftEdgeKey = (edge: DraftEdge) => JSON.stringify([edge.source, edge.target, edge.label, edge.appearance]);

export function captureDraftScene(
  graph: { nodes: readonly DraftNodeInput[]; edges: readonly DraftEdgeInput[] },
  positions: readonly DraftNodeInput[] = graph.nodes,
): DraftScene {
  const layout = new Map(positions.map(node => [String(node.id), node]));
  const nodes = graph.nodes.filter(node => node.id != null).map(node => {
    const id = String(node.id);
    const live = layout.get(id);
    const radius = live?.radius ?? node.radius ?? 10;
    return {
      id, label: typeof node.label === 'string' && node.label.trim() ? node.label : '未命名节点',
      position: (live && positionOf(live)) ?? positionOf(node),
      radius: Number.isFinite(radius) ? Math.max(5, radius) : 10,
    };
  });
  const ids = new Set(nodes.map(node => node.id));
  const edges = graph.edges.map(describeDraftEdge).filter(edge => ids.has(edge.source) && ids.has(edge.target));
  return { nodes, edges };
}

function groupEdges(edges: readonly DraftEdge[]) {
  const groups = new Map<string, DraftEdge[]>();
  for (const edge of edges) {
    const key = JSON.stringify([edge.source, edge.target]);
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  return groups;
}

/** Pair exact matches first, then pair revisions between the same directed endpoints. */
function compareEdges(before: DraftScene, after: DraftScene): DraftEdgeChange[] {
  const changes: DraftEdgeChange[] = [];
  const former = groupEdges(before.edges), current = groupEdges(after.edges);
  for (const key of new Set([...former.keys(), ...current.keys()])) {
    const candidates = new Map<string, DraftEdge[]>();
    const fingerprint = (edge: DraftEdge) => JSON.stringify([edge.label, edge.appearance]);
    for (const edge of current.get(key) ?? []) {
      const id = fingerprint(edge);
      const group = candidates.get(id);
      if (group) group.push(edge);
      else candidates.set(id, [edge]);
    }
    const unmatchedBefore: DraftEdge[] = [];
    for (const edge of former.get(key) ?? []) {
      if (!candidates.get(fingerprint(edge))?.pop()) unmatchedBefore.push(edge);
    }
    const unmatchedAfter = [...candidates.values()].flat();
    const count = Math.max(unmatchedBefore.length, unmatchedAfter.length);
    for (let index = 0; index < count; index++) {
      changes.push({ before: unmatchedBefore[index], after: unmatchedAfter[index] });
    }
  }
  return changes;
}

export function compareDraftScenes(before: DraftScene, after: DraftScene): DraftComparison {
  const oldNodes = new Map(before.nodes.map(node => [node.id, node]));
  const newNodes = new Map(after.nodes.map(node => [node.id, node]));
  const nodes: DraftNodeChange[] = [];
  for (const node of after.nodes) {
    const prior = oldNodes.get(node.id);
    if (!prior) { nodes.push({ after: node }); continue; }
    const renamed = prior.label !== node.label;
    const a = prior.position, b = node.position;
    // Ignore layout rounding below one world unit.
    const moved = Boolean(a && b && Math.hypot(a.x - b.x, a.y - b.y) > 1);
    if (renamed || moved) nodes.push({ before: prior, after: node, renamed, moved });
  }
  for (const node of before.nodes) if (!newNodes.has(node.id)) nodes.push({ before: node });
  return { nodes, edges: compareEdges(before, after) };
}

export function draftReviewEntries(before: DraftScene, after: DraftScene, diff: DraftComparison): DraftReviewEntry[] {
  const oldNames = new Map(before.nodes.map(node => [node.id, node.label]));
  const newNames = new Map(after.nodes.map(node => [node.id, node.label]));
  const describe = (edge: DraftEdge, names: ReadonlyMap<string, string>) =>
    `${names.get(edge.source)} → ${names.get(edge.target)}${edge.label ? ` · ${edge.label}` : ''}`;
  const occurrences = new Map<string, number>();
  return [
    ...diff.nodes.map(node => {
      const { before, after, moved, renamed } = node;
      return {
        key: JSON.stringify(['node', (before ?? after)!.id]), node,
        type: !before ? '新增节点' : !after ? '移除节点' : renamed && moved ? '改名并移动' : renamed ? '节点改名' : '移动节点',
        text: renamed ? `${before!.label} → ${after!.label}` : (after ?? before)!.label,
        before: before?.label ?? '底稿中没有这个节点',
        after: after?.label ?? '当前图中已移除',
      };
    }),
    ...diff.edges.map(edge => {
      const { before, after } = edge;
      const fingerprint = JSON.stringify(['edge', before, after]);
      const index = occurrences.get(fingerprint) ?? 0;
      occurrences.set(fingerprint, index + 1);
      const oldLabel = before ? describe(before, oldNames) : '';
      const newLabel = after ? describe(after, newNames) : '';
      return {
        key: `${fingerprint}:${index}`, edge, type: before && after ? '改动连线' : before ? '移除连线' : '新增连线',
        text: newLabel || oldLabel, before: oldLabel || '底稿中没有这条连线', after: newLabel || '当前图中已移除',
      };
    }),
  ];
}

export function draftReviewNodeIds(entry: DraftReviewEntry): string[] {
  if (entry.node) return [(entry.node.after ?? entry.node.before)!.id];
  const edge = (entry.edge.after ?? entry.edge.before)!;
  return edge.source === edge.target ? [edge.source] : [edge.source, edge.target];
}

/** Direct neighbors keep the change readable in its immediate graph context. */
export function draftReviewNeighborhood(scene: DraftScene, ids: ReadonlySet<string>): DraftScene {
  const neighbors = new Set(ids);
  const edges = scene.edges.filter(edge => {
    if (!ids.has(edge.source) && !ids.has(edge.target)) return false;
    neighbors.add(edge.source);
    neighbors.add(edge.target);
    return true;
  });
  return { nodes: scene.nodes.filter(node => neighbors.has(node.id)), edges };
}
