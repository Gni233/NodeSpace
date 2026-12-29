import type { GraphData } from './data/storage';

const endpointId = (endpoint: unknown): unknown =>
  endpoint && typeof endpoint === 'object' && 'id' in endpoint ? endpoint.id : endpoint;

interface HierarchyNode {
  collapsed: boolean;
  headingLevel: number;
}

type HierarchyLinks = Map<string, string[]>;

function appendLink(links: HierarchyLinks, from: string, to: string) {
  const targets = links.get(from);
  if (targets) targets.push(to);
  else links.set(from, [to]);
}

function hierarchyIndex(graph: GraphData) {
  const nodes = new Map<string, HierarchyNode>();
  for (const node of graph.nodes || []) {
    if (typeof node?.id !== 'string') continue;
    nodes.set(node.id, node);
  }
  const children: HierarchyLinks = new Map();
  const parents: HierarchyLinks = new Map();
  const references: HierarchyLinks = new Map();
  for (const edge of graph.edges || []) {
    if (edge?._dyingAt || edge?._structureMembership) continue;
    const source = endpointId(edge?.source);
    const target = endpointId(edge?.target);
    if (typeof source !== 'string' || typeof target !== 'string' || source === target) continue;
    const from = nodes.get(source), to = nodes.get(target);
    if (!from || !to) continue;
    if ((to.headingLevel || 6) < (from.headingLevel || 6)) {
      appendLink(references, source, target);
      continue;
    }
    appendLink(children, source, target);
    appendLink(parents, target, source);
  }
  return { nodes, children, parents, references };
}

function markReachable(roots: Iterable<string>, seen: Set<string>, neighbors: (id: string) => readonly string[]) {
  const queue: string[] = [];
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    queue.push(id);
  };
  for (const id of roots) visit(id);
  for (let index = 0; index < queue.length; index++) {
    for (const target of neighbors(queue[index])) visit(target);
  }
}

/** Keep cyclic entry groups visible, including graphs with no zero-indegree nodes. */
function hierarchyEntries(ids: string[], children: HierarchyLinks, parents: HierarchyLinks) {
  const roots = ids.filter(id => !parents.has(id));
  const next = (id: string) => children.get(id) ?? [];
  const reachable = new Set<string>();
  markReachable(roots, reachable, next);
  if (reachable.size === ids.length) return roots;
  const visited = new Set(reachable);
  const finished: string[] = [];

  // Visit unrooted components in reverse finishing order to identify their entries.
  for (const id of ids) {
    if (visited.has(id)) continue;
    const stack = [{ id, child: 0 }];
    visited.add(id);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const target = next(frame.id)[frame.child++];
      if (target === undefined) {
        finished.push(frame.id);
        stack.pop();
      } else if (!visited.has(target)) {
        visited.add(target);
        stack.push({ id: target, child: 0 });
      }
    }
  }
  for (const id of finished.reverse()) {
    if (reachable.has(id)) continue;
    const entryGroup = new Set<string>();
    markReachable([id], entryGroup, node => (parents.get(node) ?? []).filter(parent => !reachable.has(parent)));
    for (const member of entryGroup) roots.push(member);
    markReachable(entryGroup, reachable, next);
  }
  return roots;
}

function hiddenNodes(index: ReturnType<typeof hierarchyIndex>, extraCollapsed?: string): Set<string> {
  const { nodes, children, parents, references } = index;
  const visible = new Set<string>();
  markReachable(hierarchyEntries([...nodes.keys()], children, parents), visible, id => {
    const links = references.get(id) ?? [];
    return nodes.get(id)?.collapsed || id === extraCollapsed ? links : [...(children.get(id) ?? []), ...links];
  });
  return new Set([...nodes.keys()].filter(id => !visible.has(id)));
}

/** Returns the descendants that no open path still reaches in this graph. */
export function getCollapsedHierarchyHiddenNodeIds(graph: GraphData): Set<string> {
  if (!(graph.nodes || []).some(node => node?.collapsed)) return new Set();
  return hiddenNodes(hierarchyIndex(graph));
}

/** A hidden node belongs to its closest visible fold. Ties follow graph order. */
function traceFoldedHierarchy(index: ReturnType<typeof hierarchyIndex>, hidden: ReadonlySet<string>, parents?: Map<string, string>) {
  const foldedOwners = new Map<string, string>();
  const queue = [...index.nodes.keys()].filter(id => index.nodes.get(id)?.collapsed && !hidden.has(id));
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i], owner = foldedOwners.get(id) ?? id;
    for (const child of index.children.get(id) ?? []) {
      if (!hidden.has(child) || foldedOwners.has(child)) continue;
      foldedOwners.set(child, owner);
      parents?.set(child, id);
      queue.push(child);
    }
  }
  return foldedOwners;
}

export function getHierarchyFoldProjection(graph: GraphData) {
  if (!(graph.nodes || []).some(node => node?.collapsed)) return { hidden: new Set<string>(), foldedOwners: new Map<string, string>() };
  const index = hierarchyIndex(graph);
  const hidden = hiddenNodes(index);
  const foldedOwners = traceFoldedHierarchy(index, hidden);
  return { hidden, foldedOwners };
}

type Edge = GraphData['edges'][number];
export interface FoldedRelationPath {
  nodeIds: Set<string>;
  revealedIds: Set<string>;
  focusId: string;
  edges: Edge[];
  relation: Edge;
}

/** Trace only the branches that explain the chosen original relation. */
export function createFoldedRelationPlanner(graph: GraphData) {
  const index = hierarchyIndex(graph);
  const hidden = hiddenNodes(index);
  const parents = new Map<string, string>();
  traceFoldedHierarchy(index, hidden, parents);
  const steps = new Map<string, Edge>();
  for (const edge of graph.edges) {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorReadOnly) continue;
    const source = endpointId(edge.source), target = endpointId(edge.target);
    if (typeof source === 'string' && typeof target === 'string' && parents.get(target) === source && !steps.has(target)) {
      steps.set(target, edge);
    }
  }
  return (relation: Edge): FoldedRelationPath | undefined => {
    const source = endpointId(relation.source), target = endpointId(relation.target);
    if (relation._dyingAt || typeof source !== 'string' || typeof target !== 'string'
      || !index.nodes.has(source) || !index.nodes.has(target)) return;
    const nodeIds = new Set([source, target]), revealedIds = new Set<string>(), edges = new Set<Edge>();
    for (const endpoint of [source, target]) {
      let child = endpoint;
      while (hidden.has(child)) {
        const parent = parents.get(child), step = steps.get(child);
        if (parent === undefined || !step) return;
        if (revealedIds.has(child)) break;
        revealedIds.add(child);
        nodeIds.add(parent);
        edges.add(step);
        child = parent;
      }
    }
    if (revealedIds.size) {
      edges.delete(relation);
      return { nodeIds, revealedIds, focusId: revealedIds.has(target) ? target : source, edges: [...edges, relation], relation };
    }
  };
}

export interface FoldedLink {
  key: string;
  edge: Edge & { source: string; target: string };
  originals: Edge[];
  sourceFolded: boolean;
  targetFolded: boolean;
}

/** Only paint existing links across the boundary. This projection never edits the graph. */
export function collectFoldedLinks(edges: readonly Edge[], foldedOwners: ReadonlyMap<string, string>,
  hidden: ReadonlySet<string>, originalEdge: (edge: Edge) => Edge = edge => edge): FoldedLink[] {
  if (!foldedOwners.size) return [];
  const groups = new Map<string, FoldedLink>();
  for (const edge of edges) {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorReadOnly) continue;
    const from = endpointId(edge.source), to = endpointId(edge.target);
    if (typeof from !== 'string' || typeof to !== 'string') continue;
    const sourceOwner = foldedOwners.get(from), targetOwner = foldedOwners.get(to);
    if (!sourceOwner && !targetOwner) continue;
    let source = sourceOwner ?? from, target = targetOwner ?? to;
    if (source === target || hidden.has(source) || hidden.has(target)) continue;
    let sourceFolded = Boolean(sourceOwner), targetFolded = Boolean(targetOwner);
    const arrow = edge.arrow === true;
    if (!arrow && source > target) {
      [source, target] = [target, source];
      [sourceFolded, targetFolded] = [targetFolded, sourceFolded];
    }
    const key = JSON.stringify([source, target, arrow]);
    const original = originalEdge(edge);
    if (!original) continue;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { key, sourceFolded, targetFolded, originals: [original], edge: {
        source, target, arrow, label: edge.label, color: edge.color, colorMode: edge.colorMode, lineStyle: edge.lineStyle,
      } });
      continue;
    }
    group.originals.push(original);
    group.sourceFolded ||= sourceFolded;
    group.targetFolded ||= targetFolded;
    if (group.edge.label !== edge.label) group.edge.label = '';
    if (group.edge.lineStyle !== edge.lineStyle) group.edge.lineStyle = 'solid';
    if (group.edge.color !== edge.color || group.edge.colorMode !== edge.colorMode) {
      group.edge.color = undefined;
      group.edge.colorMode = undefined;
    }
  }
  return [...groups.values()];
}

export type HierarchyFoldAction = 'collapse' | 'collapseAll' | 'expand' | 'expandAll';

/** Plans only actual flag changes. Shared descendants stay open when folding the whole branch. */
export function getHierarchyFoldActions(graph: GraphData, rootId: string): Map<HierarchyFoldAction, string[]> {
  const index = hierarchyIndex(graph);
  const { nodes, children } = index;
  const root = nodes.get(rootId);
  const actions = new Map<HierarchyFoldAction, string[]>();
  if (!root || !children.has(rootId)) return actions;

  const depthById = new Map<string, number>([[rootId, 0]]);
  for (const [id, depth] of depthById) {
    for (const child of children.get(id) ?? []) {
      if (!depthById.has(child)) depthById.set(child, depth + 1);
    }
  }
  const collapsed = [...depthById.keys()].filter(id => nodes.get(id)?.collapsed);
  if (collapsed.length) {
    const nearestDepth = depthById.get(collapsed[0]);
    const firstLayer = collapsed.filter(id => depthById.get(id) === nearestDepth);
    actions.set('expand', firstLayer);
    if (firstLayer.length < collapsed.length) actions.set('expandAll', collapsed);
  }
  if (!root.collapsed) {
    const hidden = hiddenNodes(index, rootId);
    const deeper = [...depthById.keys()].filter(id => hidden.has(id) && children.has(id) && !nodes.get(id)?.collapsed);
    actions.set('collapse', [rootId]);
    if (deeper.length) actions.set('collapseAll', [rootId, ...deeper]);
  }
  return actions;
}
