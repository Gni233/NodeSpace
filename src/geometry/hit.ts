import { isNodeInGroup } from '../group-membership';
import { getNodeVisualRadius, NODE_TITLE_VISIBLE_ALPHA } from '../node-radius';
import { hierarchyNodeAppearance, HIERARCHY_VISIBLE_ALPHA } from '../hierarchy-motion';
import type { EdgeCaptionArea } from '../edge-caption';

export interface Transform {
  x: number;
  y: number;
  k: number;
}

export function getVisibleBounds(gw: number, gh: number, transform: Transform) {
  const minX = (-transform.x) / transform.k;
  const maxX = (gw - transform.x) / transform.k;
  const minY = (-transform.y) / transform.k;
  const maxY = (gh - transform.y) / transform.k;
  return { minX, maxX, minY, maxY };
}

export function canvasPoint(
  e: MouseEvent | PointerEvent | { clientX: number; clientY: number },
  canvas: HTMLCanvasElement,
  transform: Transform
): [number, number] {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left - transform.x) / transform.k;
  const y = (e.clientY - rect.top - transform.y) / transform.k;
  return [x, y];
}

export function nodeContainsPoint(n: any, x: number, y: number, expand: number = 0): boolean {
  let scale = 1;
  const animation = n?._expandAnim ?? n?._collapseAnim;
  if (animation && Number.isFinite(animation.startTime) && Number.isFinite(animation.duration) && animation.duration > 0) {
    const motion = hierarchyNodeAppearance(n._expandAnim ? 'expand' : 'collapse',
      (performance.now() - animation.startTime) / animation.duration);
    if (motion.alpha <= HIERARCHY_VISIBLE_ALPHA) return false;
    scale = motion.scale;
  }
  const card = n?._semanticCard;
  if (card && card.form !== 'node' && Number.isFinite(card.width) && Number.isFinite(card.height)) {
    return Math.abs(n.x - x) <= card.width * scale / 2 + expand
      && Math.abs(n.y - y) <= card.height * scale / 2 + expand;
  }
  const r = getNodeVisualRadius(n) * scale + expand;
  const dx = n.x - x, dy = n.y - y;
  return dx * dx + dy * dy <= r * r;
}

/** Actual rendered title rectangle in world coordinates, not the layout cell. */
export interface NodeTitleHitBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  visible: boolean;
  /** Effective opacity including the sprite and its ancestors. */
  alpha: number;
}

export interface NodeHitTestOptions {
  /** Return null for destroyed, hidden, empty, or noninteractive labels. */
  titleBounds?: (node: any, worldX: number, worldY: number) => NodeTitleHitBounds | null | undefined;
}

export function hitTestNode(x: number, y: number, nodes: any[], expand: number = 0, options: NodeHitTestOptions = {}): any | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  // Every solid node/card wins over any title, including titles drawn above it.
  for (let index = nodes.length - 1; index >= 0; index--) {
    const n = nodes[index];
    if (nodeContainsPoint(n, x, y, expand)) return n;
  }
  if (options.titleBounds) for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index];
    const bounds = options.titleBounds(node, x, y);
    if (!bounds?.visible || !Number.isFinite(bounds.alpha) || bounds.alpha <= NODE_TITLE_VISIBLE_ALPHA) continue;
    if (![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)
      || bounds.right <= bounds.left || bounds.bottom <= bounds.top) continue;
    if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) return node;
  }
  return null;
}

/** A short touch can reach the nearest tiny body within four CSS pixels. */
export function hitNearbyTouchNode(
  x: number, y: number, nodes: any[], scale: number, isPainted: (node: any) => boolean,
): any | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale) || scale <= 0) return null;
  const limit = 4 / scale;
  let nearest = null;
  let distance = limit ** 2;
  let tied = false;
  for (const node of nodes) {
    const gap = (node.x - x) ** 2 + (node.y - y) ** 2;
    if (!Number.isFinite(gap) || gap > distance || node._dying
      || (node._semanticCard && node._semanticCard.form !== 'node')) continue;
    const radius = getNodeVisualRadius(node);
    if (radius >= limit || !isPainted(node) || !nodeContainsPoint(node, x, y, limit - radius)) continue;
    tied = nearest !== null && gap === distance;
    nearest = node;
    distance = gap;
  }
  return tied ? null : nearest;
}

export interface EdgeHitTestOptions {
  preferredEdge?: object | null;
  captionBounds?: (edge: any) => EdgeCaptionArea | undefined;
  captionPadding?: number;
  renderedRoute?: (edge: any) => readonly { x: number; y: number }[] | undefined;
  routePoints?: (edge: any, source: any, target: any) => readonly { x: number; y: number }[] | undefined;
  hiddenEdges?: ReadonlySet<object>;
}

export function hitEdgeCaption(x: number, y: number, edges: any[], options: EdgeHitTestOptions): number | null {
  const { captionBounds, captionPadding = 0, hiddenEdges, preferredEdge } = options;
  if (!captionBounds) return null;
  let nearest: number | null = null;
  let distance = captionPadding ** 2;
  for (const [index, edge] of edges.entries()) {
    if (edge?._structureMembership || hiddenEdges?.has(edge)) continue;
    const box = captionBounds(edge);
    if (!box) continue;
    const dx = Math.max(box.left - x, x - box.right, 0), dy = Math.max(box.top - y, y - box.bottom, 0);
    const score = dx * dx + dy * dy;
    if (score < distance || (score === distance && (nearest === null || edge === preferredEdge))) {
      nearest = index;
      distance = score;
    }
  }
  return nearest;
}

export function hitTestEdge(
  x: number,
  y: number,
  edges: any[],
  nodes: any[],
  expand: number = 0,
  options: EdgeHitTestOptions = {},
): number | null {
  if (!edges.length) return null;
  const caption = hitEdgeCaption(x, y, edges, options);
  if (caption !== null) return caption;
  const nodeById = new Map();
  for (const node of nodes) {
    // Keep the same first match when a projected node shares an ID.
    if (!nodeById.has(node.id)) nodeById.set(node.id, node);
  }
  let nearestDistance = (expand + 3) ** 2;
  let nearestIndex: number | null = null;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e?._structureMembership || options.hiddenEdges?.has(e)) continue;
    const s = nodeById.get(typeof e.source === 'object' ? e.source.id : e.source);
    const t = nodeById.get(typeof e.target === 'object' ? e.target.id : e.target);
    const rendered = options.renderedRoute?.(e);
    if (!rendered && (!s || !t)) continue;
    const route = rendered ?? options.routePoints?.(e, s, t) ?? [s, t];
    for (let pointIndex = 1; pointIndex < route.length; pointIndex++) {
      const start = route[pointIndex - 1], end = route[pointIndex];
      const dx = end.x - start.x, dy = end.y - start.y;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1e-8) continue;
      let tProj = ((x - start.x) * dx + (y - start.y) * dy) / len2;
      tProj = Math.max(0, Math.min(1, tProj));
      const projX = start.x + tProj * dx;
      const projY = start.y + tProj * dy;
      const dist2 = (x - projX) ** 2 + (y - projY) ** 2;
      if (dist2 < nearestDistance || (dist2 === nearestDistance && (nearestIndex === null || e === options.preferredEdge))) {
        nearestDistance = dist2;
        nearestIndex = i;
      }
    }
  }
  return nearestIndex;
}

export function hitTestGroup(x: number, y: number, groups: any[], nodes: any[]): any | null {
  for (const g of groups) {
    if (g.displayMode === 'none') continue;
    const members = nodes.filter(n => isNodeInGroup(n, g));
    if (members.length === 0) continue;
    if (g.displayMode === 'fluid') {
      const fluidRadiusFactor = g.fluidRadius || 3;
      for (const m of members) {
        const r = (m.radius || 9) * fluidRadiusFactor;
        const dx = m.x - x, dy = m.y - y;
        if (dx * dx + dy * dy <= r * r) return g;
      }
      continue;
    }
    const region = getGroupRegion(members, g.displayMode);
    if (!region) continue;
    if (region.contains(x, y)) return g;
  }
  return null;
}

export function getGroupRegion(members: any[], mode: string) {
  if (mode === 'fluid') return null;
  if (mode === 'blob') return getGroupRegion(members, 'polygon');
  if (mode === 'rect') {
    const xs = members.map(n => n.x);
    const ys = members.map(n => n.y);
    const minX = Math.min(...xs) - 10;
    const maxX = Math.max(...xs) + 10;
    const minY = Math.min(...ys) - 10;
    const maxY = Math.max(...ys) + 10;
    return {
      verts: () => [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]],
      center: () => [(minX + maxX) / 2, (minY + maxY) / 2],
      contains: (x: number, y: number) => x >= minX && x <= maxX && y >= minY && y <= maxY,
      closest: (px: number, py: number) => {
        const cx = Math.max(minX, Math.min(maxX, px));
        const cy = Math.max(minY, Math.min(maxY, py));
        return [cx, cy];
      }
    };
  }
  // polygon or polygon-compact
  const points = members.map(n => ({ x: n.x, y: n.y }));
  const hull = convexHull(points);
  if (hull.length < 3) return null;
  const maxRadius = Math.max(...members.map(n => n.radius || 9));
  const expand = maxRadius;

  const closestPointOnPolygon = (px: number, py: number) => {
    let minDist = Infinity;
    let cx = 0, cy = 0;
    for (let i = 0; i < hull.length; i++) {
      const j = (i + 1) % hull.length;
      const x1 = hull[i].x, y1 = hull[i].y;
      const x2 = hull[j].x, y2 = hull[j].y;
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy;
      let t = ((px - x1) * dx + (py - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const projX = x1 + t * dx;
      const projY = y1 + t * dy;
      const dist2 = (px - projX) ** 2 + (py - projY) ** 2;
      if (dist2 < minDist) {
        minDist = dist2;
        cx = projX;
        cy = projY;
      }
    }
    return [cx, cy];
  };

  return {
    verts: () => hull.map(p => [p.x, p.y]),
    center: () => {
      const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
      const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
      return [cx, cy];
    },
    contains: (x: number, y: number) => {
      if (pointInPolygon(x, y, hull)) return true;
      if (expand > 0) {
        const [cx, cy] = closestPointOnPolygon(x, y);
        return (x - cx) ** 2 + (y - cy) ** 2 <= expand ** 2;
      }
      return false;
    },
    closest: (px: number, py: number) => {
      const [cx, cy] = closestPointOnPolygon(px, py);
      if (expand > 0) {
        const dist2 = (px - cx) ** 2 + (py - cy) ** 2;
        if (dist2 <= expand ** 2) {
          return [px, py];
        }
      }
      return [cx, cy];
    }
  };
}

function convexHull(points: { x: number; y: number }[]) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length <= 2) return sorted;
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop(); upper.pop();
  return lower.concat(upper);
}

function cross(o: any, a: any, b: any) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function pointInPolygon(x: number, y: number, polygon: { x: number; y: number }[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x, yi = polygon[i].y;
    const xj = polygon[j].x, yj = polygon[j].y;
    const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}
