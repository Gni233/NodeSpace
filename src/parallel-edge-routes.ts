import type { EdgePoint, SemanticEdgeRoute } from './semantic-edge-grammar';

interface ParallelRelation {
  index: number;
  sourceId: string;
  targetId: string;
  arrow: boolean;
  folded?: boolean;
}

interface ParallelLane {
  offset: number;
  outermost: number;
}

/** Shift only when two or more visible relations share the same pair of nodes. */
export function planParallelEdgeLanes(relations: Iterable<ParallelRelation>) {
  const pairs = new Map<string, ParallelRelation[]>();
  for (const relation of relations) {
    const { sourceId, targetId } = relation;
    if (sourceId === targetId) continue;
    const key = JSON.stringify(sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId]);
    const siblings = pairs.get(key);
    if (siblings) siblings.push(relation);
    else pairs.set(key, [relation]);
  }

  const lanes = new Map<number, ParallelLane>();
  for (const siblings of pairs.values()) {
    if (siblings.length < 2) continue;
    // Opposing arrows use opposite sides, even when their file order changes.
    // Reserve the centre for the first undirected relation. Keep the relative
    // order on each side and append the folded projections beyond real lines.
    const center = siblings.find(relation => !relation.arrow && !relation.folded)
      ?? siblings.find(relation => !relation.arrow);
    const twoWay = siblings.filter(relation => !relation.folded && !relation.arrow && relation !== center);
    const directed = siblings.filter(relation => !relation.folded && relation.arrow);
    const folded = siblings.filter(relation => relation.folded && relation !== center);
    let forward = .9, backward = .9;
    const offsets = [...twoWay, ...directed, ...folded].map(relation => {
      const positive = relation.sourceId < relation.targetId;
      const offset = positive ? forward : -backward;
      if (positive) forward += 1;
      else backward += 1;
      return { index: relation.index, offset };
    });
    const outermost = Math.max(forward, backward) - 1;
    for (const { index, offset } of offsets) lanes.set(index, { offset, outermost });
    if (center) lanes.set(center.index, { offset: 0, outermost });
  }
  return lanes;
}

type Boundary = (ux: number, uy: number) => number;

export function buildParallelEdgeRoute(
  source: EdgePoint, target: EdgePoint, forward: boolean, lane: ParallelLane,
  sourceBoundary: Boundary, targetBoundary: Boundary,
): SemanticEdgeRoute | undefined {
  const dx = target.x - source.x, dy = target.y - source.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 1) return;
  const ux = dx / length, uy = dy / length;
  const clearance = sourceBoundary(ux, uy) + targetBoundary(-ux, -uy);
  const gap = length - clearance;
  if (gap < 6) return;

  const middleOffset = lane.offset * Math.min(24, Math.min(68, gap * .28) / lane.outermost);
  const angle = Math.atan2(middleOffset, Math.max(36, Math.min(70, gap * .65), clearance * .85));
  const cos = Math.cos(angle), sin = Math.sin(angle);
  // The perpendicular is defined by the pair, not by who sends the arrow.
  const nx = forward ? -uy : uy, ny = forward ? ux : -ux;
  const pointAtBoundary = (node: EdgePoint, boundary: Boundary, direction: number) => {
    const x = direction * ux * cos + nx * sin;
    const y = direction * uy * cos + ny * sin;
    const distance = boundary(x, y);
    return { x: node.x + x * distance, y: node.y + y * distance };
  };
  const start = pointAtBoundary(source, sourceBoundary, 1);
  const end = pointAtBoundary(target, targetBoundary, -1);
  if (middleOffset === 0) return { kind: 'line', start, end };

  const spanX = end.x - start.x, spanY = end.y - start.y;
  if (spanX * ux + spanY * uy < 2) return;
  const portOffset = ((start.x - source.x + end.x - target.x) * nx + (start.y - source.y + end.y - target.y) * ny) / 2;
  const bend = (middleOffset - portOffset) * (4 / 3);
  return {
    kind: 'cubic', start, end,
    control1: { x: start.x + spanX * .31 + nx * bend, y: start.y + spanY * .31 + ny * bend },
    control2: { x: start.x + spanX * .69 + nx * bend, y: start.y + spanY * .69 + ny * bend },
  };
}
