export interface EdgeCaptionPoint { x: number; y: number }
export interface EdgeCaptionSample extends EdgeCaptionPoint { progress: number }
export interface EdgeCaptionArea { left: number; top: number; right: number; bottom: number }
export interface EdgeCaptionPlacement {
  bounds: EdgeCaptionArea;
  point: EdgeCaptionPoint;
  progress: number;
  displaced: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function edgeCaptionText(value: string): string {
  const [first, ...rest] = value.trim().split(/\r?\n/);
  const glyphs = Array.from(first.trim());
  return glyphs.slice(0, 36).join('') + (glyphs.length > 36 || rest.some(line => line.trim()) ? '…' : '');
}

export function closestEdgeCaptionProgress(samples: readonly EdgeCaptionSample[], point?: EdgeCaptionPoint): number {
  if (!point) return .5;
  let progress = .5, nearest = Infinity;
  for (const sample of samples) {
    const distance = (sample.x - point.x) ** 2 + (sample.y - point.y) ** 2;
    if (distance >= nearest) continue;
    nearest = distance;
    progress = sample.progress;
  }
  return progress;
}

/** Keep a requested spot on the same curve, or follow its nearest visible segment. */
export function placeEdgeCaption(
  samples: readonly EdgeCaptionSample[], preferred: number, area: EdgeCaptionArea, width: number, height: number,
  caption?: { x: number; bottom: number; progress?: number },
): { left: number; top: number; leader?: EdgeCaptionPoint } {
  const inset = 7;
  let point: EdgeCaptionSample | undefined;
  for (const candidate of samples) {
    if (candidate.x < area.left + inset || candidate.x > area.right - inset
      || candidate.y < area.top + inset || candidate.y > area.bottom - inset) continue;
    if (!point || Math.abs(candidate.progress - preferred) < Math.abs(point.progress - preferred)) point = candidate;
  }
  const captionProgress = caption?.progress ?? .5;
  const originalCaption = point?.progress === captionProgress && preferred === captionProgress ? caption : undefined;
  const center = originalCaption?.x ?? point?.x ?? (area.left + area.right) / 2;
  const bottom = point
    ? originalCaption?.bottom ?? point.y - 8
    : Math.min(area.bottom - inset, area.top + height + 25);
  const left = clamp(center - width / 2, area.left + inset, area.right - inset - width);
  const top = clamp(bottom - height, area.top + inset, area.bottom - inset - height);
  return { left, top, leader: point };
}

type CaptionSegment = { edge: number; start: EdgeCaptionPoint; end: EdgeCaptionPoint };
type IndexedArea<T> = { area: EdgeCaptionArea; value: T };

const overlaps = (a: EdgeCaptionArea, b: EdgeCaptionArea) =>
  a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
const around = (point: EdgeCaptionPoint, x: number, y = x): EdgeCaptionArea =>
  ({ left: point.x - x, right: point.x + x, top: point.y - y, bottom: point.y + y });

/** A bounded set of buckets keeps edge and caption geometry searches local. */
export function createRectangleIndex<T>() {
  const cells = new Map<string, IndexedArea<T>[]>();
  const wide: IndexedArea<T>[] = [];
  function keys(area: EdgeCaptionArea) {
    const left = Math.floor(area.left / 128), right = Math.floor(area.right / 128);
    const top = Math.floor(area.top / 128), bottom = Math.floor(area.bottom / 128);
    if (![left, right, top, bottom].every(Number.isSafeInteger) || (right - left + 1) * (bottom - top + 1) > 32) return null;
    const result: string[] = [];
    for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) result.push(`${x},${y}`);
    return result;
  }
  return {
    add(area: EdgeCaptionArea, value: T) {
      const entry = { area, value };
      const buckets = keys(area);
      if (!buckets) { wide.push(entry); return; }
      for (const key of buckets) {
        const cell = cells.get(key);
        if (cell) cell.push(entry);
        else cells.set(key, [entry]);
      }
    },
    some(area: EdgeCaptionArea, matches: (value: T) => boolean) {
      const test = (entry: IndexedArea<T>) => overlaps(area, entry.area) && matches(entry.value);
      if (wide.some(test)) return true;
      const buckets = keys(area);
      if (buckets) return buckets.some(key => cells.get(key)?.some(test));
      for (const cell of cells.values()) if (cell.some(test)) return true;
      return false;
    },
  };
}

function segmentDistance(point: EdgeCaptionPoint, { start, end }: CaptionSegment) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const projection = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(point.x - (start.x + dx * projection), point.y - (start.y + dy * projection));
}

export function segmentRectangleSpan(area: EdgeCaptionArea, start: EdgeCaptionPoint, end: EdgeCaptionPoint): [number, number] | undefined {
  let entry = 0, exit = 1;
  for (const [from, to, min, max] of [[start.x, end.x, area.left, area.right], [start.y, end.y, area.top, area.bottom]]) {
    const delta = to - from;
    if (delta === 0) {
      if (from < min || from > max) return;
      continue;
    }
    const a = (min - from) / delta, b = (max - from) / delta;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (entry > exit) return;
  }
  return [entry, exit];
}

export function createEdgeCaptionLayout(obstacles: Iterable<EdgeCaptionArea>,
  routes: Iterable<readonly [edge: number, points: readonly EdgeCaptionPoint[]]>) {
  const occupied = createRectangleIndex<number | null>();
  const strokes = createRectangleIndex<CaptionSegment>();
  const reserve = (area: EdgeCaptionArea, owner: number | null) =>
    occupied.add({ left: area.left - 4, right: area.right + 4, top: area.top - 4, bottom: area.bottom + 4 }, owner);
  for (const area of obstacles) reserve(area, null);
  for (const [edge, points] of routes) for (let index = 1; index < points.length; index++) {
    const start = points[index - 1], end = points[index];
    strokes.add({
      left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
      top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y),
    }, { edge, start, end });
  }

  return { place(edge: number, width: number, height: number, length: number,
    sample: (progress: number) => { point: EdgeCaptionPoint; tangent: EdgeCaptionPoint; opacity?: number }, required: boolean,
    { avoidStrokes = false, frame, pointFrame, minimumGap = 7, reserveSpace = true }: {
      avoidStrokes?: boolean; frame?: EdgeCaptionArea; pointFrame?: EdgeCaptionArea; minimumGap?: number; reserveSpace?: boolean;
    } = {}) {
    const step = Math.min(.32, 132 / Math.max(1, length)) / 5;
    let clear: EdgeCaptionPlacement | undefined;
    let midpoint: EdgeCaptionPlacement | undefined;
    const firstGap = Math.max(7, minimumGap);
    const gaps = avoidStrokes ? [firstGap, firstGap + 6, firstGap + 14, firstGap + 26] : [firstGap];
    for (const gap of gaps) for (const offset of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5]) {
      const progress = .5 + offset * step;
      const { point, tangent, opacity = 1 } = sample(progress);
      if (pointFrame && (point.x < pointFrame.left || point.x > pointFrame.right
        || point.y < pointFrame.top || point.y > pointFrame.bottom)) continue;
      const magnitude = Math.hypot(tangent.x, tangent.y);
      const flip = tangent.x < 0 || (tangent.x === 0 && tangent.y < 0) ? -1 : 1;
      const nx = magnitude ? tangent.y / magnitude * flip : 0;
      const ny = magnitude ? -tangent.x / magnitude * flip : -1;
      const ambiguous = opacity < .6 || strokes.some(around(point, 11), segment => {
        if (segment.edge === edge) return false;
        const dx = segment.end.x - segment.start.x, dy = segment.end.y - segment.start.y;
        return Math.abs(nx * dx + ny * dy) > Math.hypot(dx, dy) * .4 && segmentDistance(point, segment) < 11;
      });
      for (const side of [1, -1]) {
        const distance = Math.abs(nx) * width / 2 + Math.abs(ny) * height / 2 + gap;
        const bounds = around({ x: point.x + nx * distance * side, y: point.y + ny * distance * side }, width / 2, height / 2);
        if (frame && (bounds.left < frame.left || bounds.right > frame.right || bounds.top < frame.top || bounds.bottom > frame.bottom)) continue;
        const ink = avoidStrokes ? { left: bounds.left - 2, top: bounds.top - 2, right: bounds.right + 2, bottom: bounds.bottom + 2 } : bounds;
        const crosses = ambiguous || strokes.some(ink, segment =>
          segment.edge !== edge && !!segmentRectangleSpan(ink, segment.start, segment.end));
        const candidate = { bounds, point, progress, displaced: gap !== firstGap || offset !== 0 || side < 0 || crosses };
        midpoint ??= candidate;
        if (occupied.some(bounds, owner => owner !== edge)) continue;
        clear ??= candidate;
        if (!crosses) {
          if (reserveSpace) reserve(bounds, edge);
          return candidate;
        }
      }
    }
    const fallback = required ? clear ?? midpoint : avoidStrokes ? undefined : clear;
    if (fallback && reserveSpace) reserve(fallback.bounds, edge);
    return fallback;
  } };
}
