import type { EdgeCaptionArea, EdgeCaptionPoint } from './edge-caption';

export interface RenderedRelation<T> {
  value: T;
  sourceId: string;
  targetId: string;
  folded?: boolean;
  caption?: EdgeCaptionArea;
  points: () => readonly EdgeCaptionPoint[];
}

export const sameRelationPair = (
  a: { sourceId: string; targetId: string }, b: { sourceId: string; targetId: string },
) => (a.sourceId === b.sourceId && a.targetId === b.targetId) || (a.sourceId === b.targetId && a.targetId === b.sourceId);

function distanceToStroke(x: number, y: number, points: readonly EdgeCaptionPoint[], limit: number) {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i];
    if (x < Math.min(from.x, to.x) - limit || x > Math.max(from.x, to.x) + limit
      || y < Math.min(from.y, to.y) - limit || y > Math.max(from.y, to.y) + limit) continue;
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = dx * dx + dy * dy;
    if (length < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / length));
    best = Math.min(best, (x - from.x - dx * t) ** 2 + (y - from.y - dy * t) ** 2);
  }
  return Math.sqrt(best);
}

/** Hit the painted curve, then allow a little screen-space room for fingers. */
export function hitRenderedRelation<T>(x: number, y: number, items: Iterable<RenderedRelation<T>>, options: {
  scale: number; touch: boolean; lineExpand: number; preferred?: T;
}) {
  const { touch, preferred, lineExpand } = options;
  const scale = Math.max(.05, options.scale);
  const tolerance = Math.max((touch ? 12 : 4) / scale, lineExpand + 3);
  const uncertainty = (touch ? 4.5 : 1.8) / scale;
  const captionPadding = (touch ? 4 : 2) / scale;
  let caption: { item: RenderedRelation<T>; distance: number } | undefined;
  const strokes: { item: RenderedRelation<T>; distance: number }[] = [];
  for (const item of items) {
    const box = item.caption;
    if (box) {
      const distance = Math.hypot(Math.max(box.left - x, x - box.right, 0), Math.max(box.top - y, y - box.bottom, 0));
      if (distance <= captionPadding && (!caption || distance < caption.distance
        || (distance === caption.distance && item.value === preferred))) caption = { item, distance };
    }
    const distance = distanceToStroke(x, y, item.points(), tolerance);
    if (distance <= tolerance) strokes.push({ item, distance });
  }
  if (caption?.distance === 0) return { kind: 'caption' as const, item: caption.item, distance: caption.distance };
  strokes.sort((a, b) => a.distance - b.distance || Number(b.item.value === preferred) - Number(a.item.value === preferred));
  const nearest = strokes[0];
  if (caption && (!nearest || nearest.distance > (touch ? 4 : 2) / scale)) {
    return { kind: 'caption' as const, item: caption.item, distance: caption.distance };
  }
  if (!nearest) return;
  if (!nearest.item.folded && strokes.some(({ item, distance }, index) => index > 0 && !item.folded
    && distance - nearest.distance <= uncertainty && sameRelationPair(item, nearest.item))) {
    return { kind: 'pair' as const, item: nearest.item, distance: nearest.distance };
  }
  return { kind: 'stroke' as const, item: nearest.item, distance: nearest.distance };
}
