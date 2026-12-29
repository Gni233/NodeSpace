import type { GraphData, GraphSettings } from './data/storage';
import { isCrossSpaceProxyEdge, isCrossSpaceProxyNode } from './cross-space-context';
import { serializeGraphSnapshot } from './graph-snapshot';
import { isStructureCollection } from './group-membership';
import { isStructureNode, normalizeStructureRelations } from './structure-nodes';

interface Position { x: number; y: number }

const endpointId = (value: unknown) => value && typeof value === 'object' && 'id' in value ? value.id : value;
const hasPosition = (node: Position | undefined): node is Position => !!node && Number.isFinite(node.x) && Number.isFinite(node.y);

/** Capture an independent graph from canonical nodes and the current canvas positions. */
export function prepareGraphSubset(graph: GraphData, selection: readonly string[], positions: ReadonlyMap<string, Position>,
  settings: GraphSettings): (GraphData & { settings: GraphSettings }) | null {
  const live = new Map<string, GraphData['nodes'][number]>();
  for (const node of graph.nodes) {
    if (typeof node?.id === 'string' && !node._dying && !node._structureInteriorProxy && !isCrossSpaceProxyNode(node)) live.set(node.id, node);
  }
  const selected = new Set(selection.filter(id => live.has(id)));
  if (!selected.size) return null;
  const included = new Set(selected);
  for (const node of live.values()) {
    if (!isStructureNode(node)) continue;
    const members: string[] = [...new Set<string>(node.structure.memberIds)].filter(id => live.has(id) && !isStructureNode(live.get(id)));
    if (!selected.has(node.id) && !(members.length >= 2 && members.every(id => selected.has(id)))) continue;
    included.add(node.id);
    for (const id of members) included.add(id);
  }

  const positionFor = (id: string) => {
    const canvas = positions.get(id), model = live.get(id);
    return hasPosition(canvas) ? canvas : hasPosition(model) ? model : undefined;
  };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of selected) {
    const point = positionFor(id);
    if (!point) continue;
    minX = Math.min(point.x, minX); minY = Math.min(point.y, minY);
    maxX = Math.max(point.x, maxX); maxY = Math.max(point.y, maxY);
  }
  const centerX = Number.isFinite(minX) ? minX / 2 + maxX / 2 : 0;
  const centerY = Number.isFinite(minY) ? minY / 2 + maxY / 2 : 0;
  const nodes = [...live.values()].filter(node => included.has(node.id)).map(node => {
    const point = positionFor(node.id);
    const x = point ? point.x - centerX : 0, y = point ? point.y - centerY : 0;
    const copy = { ...node, x, y, fx: node.fixed ? x : null, fy: node.fixed ? y : null };
    delete copy.vx;
    delete copy.vy;
    delete copy.index;
    return copy;
  });
  const edges = graph.edges.filter(edge => {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorProxy
      || edge._structureInteriorReadOnly || isCrossSpaceProxyEdge(edge)) return false;
    const source = endpointId(edge.source), target = endpointId(edge.target);
    return typeof source === 'string' && typeof target === 'string' && included.has(source) && included.has(target);
  });
  const tags = new Set(nodes.flatMap(node => Array.isArray(node.tags) ? node.tags : []));
  const groups = graph.groups.filter(group => group && (isStructureCollection(group) ? included.has(group.structureId) : tags.has(group.label)));

  const subsetSettings: GraphSettings = { ...settings, layoutMode: 'force', forceLayoutPaused: true, categoryLayout: false,
    gridSnap: false, partialGridSnap: false, centerMode: false, focusMode: false, starRotateMode: false };
  for (const key of ['semanticLayoutMemory', 'semanticCardForms', 'overviewViewpoints', 'spaceFragments', 'sourceMode',
    'obsidianLinkSummary', 'expandedMedia', 'cardOrders', 'cardViews', 'groupCardOrders', 'groupCardViews', 'subsetOrigin'] as const) delete subsetSettings[key];
  const subset: GraphData & { settings: GraphSettings } = JSON.parse(serializeGraphSnapshot({ nodes, edges, groups, settings: subsetSettings }));
  normalizeStructureRelations(subset);
  return subset.nodes.length ? subset : null;
}
