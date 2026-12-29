import type { GraphData } from './data/storage';
import { collectNodeRelations, type NodeRelation } from './node-relations';
import { normalizeSearchText } from './search';

interface ComparisonSource { graph: GraphData; nodeId: string; file: string }

export interface ComparedNeighbor {
  id: string;
  title: string;
  context: string;
  index?: number;
  relations: NodeRelation[];
}

export interface MatchedNeighbors {
  key: string;
  title: string;
  sides: readonly [ComparedNeighbor[], ComparedNeighbor[]];
}

export interface SearchNeighborComparison {
  sources: readonly [{ title: string; file: string }, { title: string; file: string }];
  matches: MatchedNeighbors[];
}

export interface SearchNeighborSelection {
  key: string;
  rows: [NodeRelation?, NodeRelation?];
}

export interface SearchNeighborChoice {
  key: string;
  side?: number;
  row?: NodeRelation;
}

const sameRelation = (row: NodeRelation, other: NodeRelation | undefined) => other && row.edge === other.edge
  && row.sourceId === other.sourceId && row.targetId === other.targetId;

export function selectSearchNeighborRelations(comparison: SearchNeighborComparison, choice: SearchNeighborChoice,
  previous: SearchNeighborSelection | undefined, visible: (side: number, row: NodeRelation) => boolean): SearchNeighborSelection | undefined {
  const group = comparison.matches.find(match => match.key === choice.key);
  if (!group) return;
  const rows: SearchNeighborSelection['rows'] = [undefined, undefined];
  for (const [side, neighbors] of group.sides.entries()) {
    const available = neighbors.flatMap(neighbor => neighbor.relations);
    const previousRow = previous?.key === group.key ? previous.rows[side] : undefined;
    const requested = side === choice.side ? choice.row : previousRow;
    const exact = available.find(row => sameRelation(row, requested));
    if (side === choice.side && choice.row && !exact) return;
    rows[side] = exact ?? available.find(row => visible(side, row)) ?? available[0];
  }
  return { key: group.key, rows };
}

export function retainSearchNeighborRelations(comparison: SearchNeighborComparison, previous: SearchNeighborSelection | undefined): SearchNeighborSelection | undefined {
  const group = comparison.matches.find(match => match.key === previous?.key);
  if (!group || !previous) return;
  const rows: SearchNeighborSelection['rows'] = [undefined, undefined];
  for (const [side, neighbors] of group.sides.entries()) {
    rows[side] = neighbors.flatMap(neighbor => neighbor.relations).find(row => sameRelation(row, previous.rows[side]));
  }
  return rows.some(Boolean) ? { key: group.key, rows } : undefined;
}

type GraphNode = GraphData['nodes'][number];
const titleOf = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();

function neighborContext(node: GraphNode, nodes: ReadonlyMap<string, GraphNode>): string {
  const ancestors: string[] = [];
  const seen = new Set([node.id]);
  let parent = nodes.get(node.structureParentId);
  while (parent && !seen.has(parent.id) && ancestors.length < 5) {
    seen.add(parent.id);
    if (titleOf(parent.label)) ancestors.unshift(titleOf(parent.label));
    parent = nodes.get(parent.structureParentId);
  }
  const path = node.resourceRef?.path ?? node.sourceRef?.path;
  if (typeof path === 'string' && path.trim()) ancestors.push(path);
  if (ancestors.length) return ancestors.join(' / ');
  const tags: unknown[] = Array.isArray(node.tags) ? node.tags : [];
  return tags.map(titleOf).filter(Boolean).slice(0, 3).map(tag => `#${tag}`).join(' ');
}

function readSide({ graph, nodeId, file }: ComparisonSource) {
  const sheet = collectNodeRelations(graph, nodeId);
  if (!sheet) return null;
  const nodes = new Map<string, GraphNode>(graph.nodes.filter(node => node && !node._dying).map(node => [node.id, node]));
  const byTitle = new Map<string, Map<string, ComparedNeighbor>>();
  for (const relation of sheet.rows) {
    const neighborId = relation.sourceId === nodeId ? relation.targetId : relation.sourceId;
    if (neighborId === nodeId) continue;
    const neighbor = nodes.get(neighborId);
    const title = titleOf(neighbor?.label);
    const key = normalizeSearchText(title);
    if (!key) continue;
    let instances = byTitle.get(key);
    if (!instances) byTitle.set(key, instances = new Map());
    let entry = instances.get(neighborId);
    if (!entry) {
      entry = { id: neighborId, title, context: neighborContext(neighbor, nodes), relations: [] };
      instances.set(neighborId, entry);
    }
    entry.relations.push(relation);
  }
  return { title: sheet.nodeLabel, file, byTitle };
}

function withDistinctInstances(instances: ReadonlyMap<string, ComparedNeighbor>): ComparedNeighbor[] {
  const neighbors = [...instances.values()];
  const counts = new Map<string, number>();
  for (const { context } of neighbors) counts.set(context, (counts.get(context) ?? 0) + 1);
  return neighbors.map((neighbor, index) => (counts.get(neighbor.context) ?? 0) > 1 ? { ...neighbor, index: index + 1 } : neighbor);
}

/** Match actual incident edges, preserving every distinct node and relation on each side. */
export function collectSearchNeighborComparison(left: ComparisonSource, right: ComparisonSource): SearchNeighborComparison | null {
  const first = readSide(left), second = readSide(right);
  if (!first || !second) return null;
  const matches: MatchedNeighbors[] = [];
  for (const [key, leftInstances] of first.byTitle) {
    const rightInstances = second.byTitle.get(key);
    if (!rightInstances) continue;
    const a = withDistinctInstances(leftInstances), b = withDistinctInstances(rightInstances);
    matches.push({ key, title: a[0].title, sides: [a, b] });
  }
  matches.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }));
  return { sources: [{ title: first.title, file: first.file }, { title: second.title, file: second.file }], matches };
}
