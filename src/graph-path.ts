import type { GraphData } from './data/storage';
import { isCrossSpaceProxyEdge, isCrossSpaceProxyNode } from './cross-space-context';

type GraphNode = GraphData['nodes'][number];
type GraphEdge = GraphData['edges'][number];

export interface GraphPath {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type GraphPathBand = 'first' | 'second' | 'shared';

export function compareGraphPaths(first: GraphPath, second: GraphPath) {
  const bands = new Map<GraphEdge, GraphPathBand>(first.edges.map(edge => [edge, 'first']));
  for (const edge of second.edges) bands.set(edge, bands.has(edge) ? 'shared' : 'second');
  const limit = Math.min(first.nodes.length, second.nodes.length);
  let prefix = 0, suffix = 0;
  while (prefix < limit && first.nodes[prefix].id === second.nodes[prefix].id) prefix++;
  while (suffix < limit - prefix
    && first.nodes[first.nodes.length - 1 - suffix].id === second.nodes[second.nodes.length - 1 - suffix].id) suffix++;
  return {
    bands,
    split: prefix ? first.nodes[prefix - 1] : undefined,
    join: suffix ? first.nodes[first.nodes.length - suffix] : undefined,
  };
}

interface PathVisibility {
  hiddenNodes: ReadonlySet<string>;
  edges: ReadonlyMap<GraphEdge, unknown>;
}

export function pathNodeAvailable(node?: GraphNode): node is GraphNode {
  return Boolean(node && !node._dying && !node._structureInteriorProxy && !isCrossSpaceProxyNode(node));
}

function endpoint(value: GraphEdge['source']) {
  return typeof value === 'object' ? value?.id : value;
}

/** Find real relations by identity. Arrow direction is an explicit graph field. */
export function createGraphPathFinder(graph: Pick<GraphData, 'nodes' | 'edges'>, visible?: PathVisibility) {
  const nodes = new Map<string, GraphNode>();
  for (const node of graph.nodes) {
    if (pathNodeAvailable(node) && !visible?.hiddenNodes.has(node.id)) nodes.set(node.id, node);
  }
  type Step = { id: string; edge: GraphEdge };
  const neighbors = new Map<string, Map<string, Step>>();
  function append(from: string, to: string, edge: GraphEdge) {
    let list = neighbors.get(from);
    if (!list) neighbors.set(from, list = new Map());
    if (!list.has(to)) list.set(to, { id: to, edge });
  }
  for (const edge of graph.edges) {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorReadOnly
      || isCrossSpaceProxyEdge(edge) || (visible && !visible.edges.has(edge))) continue;
    const from = endpoint(edge.source), to = endpoint(edge.target);
    if (from === to || !nodes.has(from) || !nodes.has(to)) continue;
    append(from, to, edge);
    if (edge.arrow !== true) append(to, from, edge);
  }
  function shortest(from: string, to: string, spur?: {
    prefix: ReadonlySet<string>; excludeFirst: string; budget: { remaining: number }; maxHops: number;
  }): GraphPath | null {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return null;
    const queue = [from];
    type Previous = Step & { depth: number };
    const visited = new Map<string, Previous>([[from, { id: from, edge: null, depth: 0 }]]);
    for (let i = 0; i < queue.length && !visited.has(to); i++) {
      const id = queue[i];
      const depth = visited.get(id)!.depth + 1;
      if (spur && depth > spur.maxHops) break;
      for (const step of neighbors.get(id)?.values() ?? []) {
        if (spur && --spur.budget.remaining < 0) return null;
        if (visited.has(step.id) || spur?.prefix.has(step.id) || (id === from && step.id === spur?.excludeFirst)) continue;
        visited.set(step.id, { id, edge: step.edge, depth });
        queue.push(step.id);
        if (step.id === to) break;
      }
    }
    if (!visited.has(to)) return null;
    const pathNodes = [nodes.get(to)!], edges: GraphEdge[] = [];
    for (let step = visited.get(to); step && step.depth > 0; step = visited.get(step.id)) {
      pathNodes.push(nodes.get(step.id)!);
      edges.push(step.edge);
    }
    return { nodes: pathNodes.reverse(), edges: edges.reverse() };
  }

  /** Compare node sequences. Parallel relations alone do not create another itinerary. */
  function alternative(primary: GraphPath): GraphPath | null {
    const prefix = new Set<string>();
    const budget = { remaining: Math.max(240_000, graph.edges.length * 24) };
    const goal = primary.nodes[primary.nodes.length - 1].id;
    let best: GraphPath | null = null;
    for (let i = 0; i < primary.edges.length && budget.remaining > 0; i++) {
      const start = primary.nodes[i].id, next = primary.nodes[i + 1].id;
      const branches = neighbors.get(start);
      if (branches && [...branches.keys()].some(id => id !== next && !prefix.has(id))) {
        const spur = shortest(start, goal, { prefix, excludeFirst: next, budget,
          maxHops: best ? best.edges.length - i - 1 : Infinity });
        if (spur) best = { nodes: [...primary.nodes.slice(0, i), ...spur.nodes], edges: [...primary.edges.slice(0, i), ...spur.edges] };
      }
      prefix.add(start);
    }
    return best;
  }
  return { shortest, alternative };
}
