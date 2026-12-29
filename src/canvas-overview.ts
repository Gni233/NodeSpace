import type { EdgePoint, SemanticEdgeRoute } from './semantic-edge-grammar';

export interface OverviewNode extends EdgePoint {
  readonly radius: number;
  readonly color: string;
}

export interface OverviewLandmark extends EdgePoint {
  readonly id: string;
  readonly name: string;
  readonly priority: number;
}

export interface OverviewBounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface OverviewViewpoint {
  readonly id: string;
  readonly name: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly scale: number;
  readonly anchor?: {
    readonly nodeId: string;
    readonly offsetX: number;
    readonly offsetY: number;
  };
}

export interface OverviewViewpointDisplay extends OverviewViewpoint {
  readonly anchorName?: string;
}

export function overviewViewpointName(value: unknown): string {
  return typeof value === 'string' ? Array.from(value.trim().replace(/\s+/gu, ' ')).slice(0, 48).join('') : '';
}

export function readOverviewViewpoints(value: unknown): OverviewViewpoint[] {
  if (!Array.isArray(value)) return [];
  const points: OverviewViewpoint[] = [], ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { id, centerX, centerY, scale } = item;
    const name = overviewViewpointName(item.name);
    if (typeof id !== 'string' || !id.trim() || ids.has(id) || !name
      || !Number.isFinite(centerX) || !Number.isFinite(centerY) || !Number.isFinite(scale) || scale < .05 || scale > 20) continue;
    ids.add(id);
    const { nodeId, offsetX, offsetY } = item.anchor ?? {};
    const anchor = typeof nodeId === 'string' && nodeId.trim() && Number.isFinite(offsetX) && Number.isFinite(offsetY)
      ? { nodeId, offsetX, offsetY } : undefined;
    points.push({ id, name, centerX, centerY, scale, ...(anchor ? { anchor } : {}) });
  }
  return points;
}

export function resolveOverviewViewpoint(view: OverviewViewpoint, node?: EdgePoint): OverviewViewpoint {
  if (!view.anchor || !node) return view;
  const centerX = node.x + view.anchor.offsetX, centerY = node.y + view.anchor.offsetY;
  if (!Number.isFinite(centerX) || !Number.isFinite(centerY) || (centerX === view.centerX && centerY === view.centerY)) return view;
  return { ...view, centerX, centerY };
}

const MAP_PADDING = 16;

export function createOverviewProjection(nodes: readonly OverviewNode[], routes: readonly SemanticEdgeRoute[],
  width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 2 * MAP_PADDING || height <= 2 * MAP_PADDING) return null;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  function extend(point: EdgePoint, radius = 0) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const pad = Number.isFinite(radius) ? Math.max(0, radius) : 0;
    left = Math.min(left, point.x - pad);
    top = Math.min(top, point.y - pad);
    right = Math.max(right, point.x + pad);
    bottom = Math.max(bottom, point.y + pad);
  }
  for (const node of nodes) extend(node, node.radius);
  if (!Number.isFinite(left)) return null;
  for (const route of routes) {
    extend(route.start);
    extend(route.end);
    if (route.kind === 'quadratic') extend(route.control);
    if (route.kind === 'cubic') { extend(route.control1); extend(route.control2); }
  }
  const scale = Math.min((width - MAP_PADDING * 2) / Math.max(1, right - left),
    (height - MAP_PADDING * 2) / Math.max(1, bottom - top));
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const centerX = left + (right - left) / 2, centerY = top + (bottom - top) / 2;
  return {
    width, height, scale,
    toMap: (point: EdgePoint): EdgePoint => ({
      x: width / 2 + (point.x - centerX) * scale,
      y: height / 2 + (point.y - centerY) * scale,
    }),
    toWorld: (point: EdgePoint): EdgePoint => ({
      x: centerX + (point.x - width / 2) / scale,
      y: centerY + (point.y - height / 2) / scale,
    }),
  };
}

export type OverviewProjection = NonNullable<ReturnType<typeof createOverviewProjection>>;

export function projectOverviewViewpoints(viewpoints: readonly OverviewViewpoint[], map: OverviewProjection) {
  return viewpoints.map(view => {
    const { x, y } = map.toMap({ x: view.centerX, y: view.centerY });
    return { view, x: Math.min(map.width - 8, Math.max(8, x)), y: Math.min(map.height - 8, Math.max(8, y)) };
  });
}

export function isOverviewViewpointCurrent(view: OverviewViewpoint, camera: OverviewBounds, scale: number): boolean {
  return Math.abs(view.scale - scale) < .0001
    && Math.hypot(view.centerX - (camera.left + camera.right) / 2, view.centerY - (camera.top + camera.bottom) / 2) * scale < 1;
}

export function overviewCameraMarks(camera: OverviewBounds, map: OverviewProjection) {
  const start = map.toMap({ x: camera.left, y: camera.top });
  const end = map.toMap({ x: camera.right, y: camera.bottom });
  const bounds = { left: Math.max(1, start.x), right: Math.min(map.width - 1, end.x),
    top: Math.max(1, start.y), bottom: Math.min(map.height - 1, end.y) };
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    return { point: { x: Math.max(6, Math.min(map.width - 6, (start.x + end.x) / 2)),
      y: Math.max(6, Math.min(map.height - 6, (start.y + end.y) / 2)) } };
  }
  const minimumSide = 6;
  if (bounds.right - bounds.left < minimumSide) {
    bounds.left = Math.min(map.width - 1 - minimumSide, Math.max(1, (bounds.left + bounds.right - minimumSide) / 2));
    bounds.right = bounds.left + minimumSide;
  }
  if (bounds.bottom - bounds.top < minimumSide) {
    bounds.top = Math.min(map.height - 1 - minimumSide, Math.max(1, (bounds.top + bounds.bottom - minimumSide) / 2));
    bounds.bottom = bounds.top + minimumSide;
  }
  return { bounds };
}

export type OverviewCameraMark = ReturnType<typeof overviewCameraMarks>;

export function separateOverviewCompanionMark(mark: OverviewCameraMark, seen: readonly OverviewCameraMark[],
  map: OverviewProjection): OverviewCameraMark {
  if (mark.bounds) {
    const bounds = mark.bounds;
    const overlapping = seen.filter(other => other.bounds && Math.abs(bounds.left - other.bounds.left) <= 2
      && Math.abs(bounds.top - other.bounds.top) <= 2 && Math.abs(bounds.right - other.bounds.right) <= 2
      && Math.abs(bounds.bottom - other.bounds.bottom) <= 2).length;
    if (!overlapping) return mark;
    const step = 3 * overlapping;
    const inward = Math.min(bounds.right - bounds.left, bounds.bottom - bounds.top) >= 6 + 2 * step;
    return { bounds: inward
      ? { left: bounds.left + step, right: bounds.right - step, top: bounds.top + step, bottom: bounds.bottom - step }
      : { left: Math.max(1, bounds.left - step), right: Math.min(map.width - 1, bounds.right + step),
        top: Math.max(1, bounds.top - step), bottom: Math.min(map.height - 1, bounds.bottom + step) } };
  }
  if (!mark.point) return mark;
  const point = mark.point;
  const overlapping = seen.filter(other => other.point && Math.hypot(point.x - other.point.x, point.y - other.point.y) < 6).length;
  if (!overlapping) return mark;
  const step = 8 * overlapping;
  if (point.x <= 6 || point.x >= map.width - 6) {
    return { point: { x: point.x, y: Math.min(map.height - 6, Math.max(6, point.y + (point.y < map.height / 2 ? step : -step))) } };
  }
  return { point: { x: Math.min(map.width - 6, Math.max(6, point.x + (point.x < map.width / 2 ? step : -step))), y: point.y } };
}

interface LandmarkBox extends OverviewBounds { landmark: OverviewLandmark }

export function placeOverviewLandmarks(landmarks: readonly OverviewLandmark[], nodes: readonly OverviewNode[],
  map: OverviewProjection, labelWidth: (name: string) => number, reserved: readonly EdgePoint[] = []): LandmarkBox[] {
  const labels: LandmarkBox[] = [];
  const dots = nodes.map(map.toMap);
  const candidates = [...landmarks].sort((a, b) => b.priority - a.priority).slice(0, 12);
  for (const landmark of candidates) {
    const { x, y } = map.toMap(landmark);
    const width = Math.min(map.width - 18, Math.ceil(labelWidth(landmark.name)) + 14);
    const height = 24, gap = reserved.length ? 10 : 7;
    const positions: EdgePoint[] = [
      { x: x + gap, y: y - height / 2 }, { x: x - gap - width, y: y - height / 2 },
      { x: x - width / 2, y: y + gap }, { x: x - width / 2, y: y - height - gap },
    ];
    let best: LandmarkBox | undefined;
    let bestScore = 3;
    for (const position of positions) {
      const box = { left: position.x, top: position.y, right: position.x + width, bottom: position.y + height, landmark };
      if (box.left < 3 || box.top < 3 || box.right > map.width - 3 || box.bottom > map.height - 3) continue;
      if (reserved.some(point => point.x >= box.left - 8 && point.x <= box.right + 8
        && point.y >= box.top - 8 && point.y <= box.bottom + 8)) continue;
      if (labels.some(label => box.left < label.right + 4 && box.right > label.left - 4
        && box.top < label.bottom + 4 && box.bottom > label.top - 4)) continue;
      let score = 0;
      for (const dot of dots) {
        if (dot.x >= box.left - 2 && dot.x <= box.right + 2 && dot.y >= box.top - 2 && dot.y <= box.bottom + 2) score++;
        if (score >= bestScore) break;
      }
      if (score < bestScore) { best = box; bestScore = score; }
      if (bestScore === 0) break;
    }
    if (best) labels.push(best);
    if (labels.length === 4) break;
  }
  return labels;
}
