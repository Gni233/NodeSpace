import { createRectangleIndex, segmentRectangleSpan, type EdgeCaptionArea } from './edge-caption';
import { semanticEdgePoint, semanticEdgeTangent, type EdgePoint, type SemanticEdgeRoute } from './semantic-edge-grammar';

export interface EdgeObstacle extends EdgeCaptionArea {
  nodeId: string;
  kind: 'title' | 'body';
}

export interface EdgePaintPoint extends EdgePoint {
  progress: number;
  opacity: number;
}

export interface EdgeClearance {
  mode: 'bend' | 'fade';
  points: readonly EdgePaintPoint[];
}

type Span = [entry: number, exit: number];
type CrossedTitle = { title: EdgeObstacle; span: Span };
type Stroke = { edge: number; start: EdgePoint; end: EdgePoint };

const titleMargin = 3;
const bendDistances = [8, 13, 18, 23];
const maxBendSpan = 172;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => value * value * (3 - 2 * value);
const pad = (area: EdgeCaptionArea, margin: number) =>
  ({ left: area.left - margin, top: area.top - margin, right: area.right + margin, bottom: area.bottom + margin });
const segmentArea = (a: EdgePoint, b: EdgePoint): EdgeCaptionArea => ({
  left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y),
});

function routeArea(route: SemanticEdgeRoute): EdgeCaptionArea {
  const area = segmentArea(route.start, route.end);
  const controls = route.kind === 'quadratic' ? [route.control] : route.kind === 'cubic' ? [route.control1, route.control2] : [];
  for (const point of controls) {
    area.left = Math.min(area.left, point.x); area.top = Math.min(area.top, point.y);
    area.right = Math.max(area.right, point.x); area.bottom = Math.max(area.bottom, point.y);
  }
  return area;
}

function progressSteps(route: SemanticEdgeRoute, extra: readonly number[] = [], segments = 24) {
  if (route.kind === 'line' && !extra.length) return [0, 1];
  const grid = route.kind === 'line' ? [0, 1] : Array.from({ length: segments + 1 }, (_, index) => index / segments);
  return [...new Set([...grid, ...extra])].sort((a, b) => a - b);
}

function paintedPoints(route: SemanticEdgeRoute, progress: readonly number[]): EdgePaintPoint[] {
  return progress.map(value => ({ ...semanticEdgePoint(route, value), progress: value, opacity: 1 }));
}

function stepRange(start: number, end: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, index) => start + (end - start) * index / steps);
}

function mergeTitleSpans(hits: readonly CrossedTitle[]) {
  const spans: Span[] = [];
  for (const { span: [start, end] } of [...hits].sort((a, b) => a.span[0] - b.span[0])) {
    const last = spans[spans.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else spans.push([start, end]);
  }
  return spans;
}

function fadeMarks(spans: readonly Span[], shoulder: number) {
  return spans.flatMap(([start, end]) =>
    [start - shoulder, start - shoulder / 2, start, end, end + shoulder / 2, end + shoulder].map(clamp));
}

function fadeNearTitles(points: readonly EdgePaintPoint[], spans: readonly Span[], shoulder: number) {
  if (!spans.length) return points;
  let next = 0, lastExit = -Infinity;
  return points.map(point => {
    while (next < spans.length && spans[next][0] <= point.progress) lastExit = spans[next++][1];
    const distance = Math.min(point.progress - lastExit, (spans[next]?.[0] ?? Infinity) - point.progress);
    return { ...point, opacity: .24 + .76 * ease(clamp(distance / shoulder)) };
  });
}

/** Plan display-only clearance around actual titles without changing edge topology. */
export function createEdgeClearance(obstacles: readonly EdgeObstacle[],
  routes: ReadonlyMap<number, { route: SemanticEdgeRoute }>) {
  if (!obstacles.some(obstacle => obstacle.kind === 'title')) return;
  const titles = createRectangleIndex<EdgeObstacle>();
  const bodies = createRectangleIndex<EdgeObstacle>();
  for (const obstacle of obstacles) {
    const area = { ...obstacle, ...pad(obstacle, titleMargin) };
    (obstacle.kind === 'title' ? titles : bodies).add(area, area);
  }
  let neighbors: ReturnType<typeof createRectangleIndex<Stroke>> | undefined;
  function addStrokes(index: ReturnType<typeof createRectangleIndex<Stroke>>, edge: number, points: readonly EdgePoint[]) {
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], end = points[i];
      index.add(segmentArea(start, end), { edge, start, end });
    }
  }
  function routeNeighbors() {
    if (neighbors) return neighbors;
    neighbors = createRectangleIndex<Stroke>();
    for (const [edge, { route }] of routes) addStrokes(neighbors, edge, paintedPoints(route, progressSteps(route, [], 10)));
    return neighbors;
  }

  function crossings(points: readonly EdgePaintPoint[]) {
    const spans = new Map<EdgeObstacle, Span>();
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], end = points[i];
      titles.some(segmentArea(start, end), title => {
        const span = segmentRectangleSpan(title, start, end);
        if (span) {
          const entry = start.progress + span[0] * (end.progress - start.progress);
          const exit = start.progress + span[1] * (end.progress - start.progress);
          const prior = spans.get(title);
          spans.set(title, prior ? [Math.min(prior[0], entry), Math.max(prior[1], exit)] : [entry, exit]);
        }
        return false;
      });
    }
    return [...spans].map(([title, span]): CrossedTitle => ({ title, span }));
  }

  return (edge: number, route: SemanticEdgeRoute, sourceId: string, targetId: string): EdgeClearance | undefined => {
    if (!titles.some(routeArea(route), () => true)) return;
    const base = paintedPoints(route, progressSteps(route));
    const hit = crossings(base);
    if (!hit.length) return;
    const length = base.slice(1).reduce((total, point, i) =>
      total + Math.hypot(point.x - base[i].x, point.y - base[i].y), 0);
    if (length < 1) return;

    const between = hit.filter(({ title }) => title.nodeId !== sourceId && title.nodeId !== targetId);
    const fadeShoulder = 8 / length;
    if (between.length === 1) {
      const [entry, exit] = between[0].span;
      const rest = mergeTitleSpans(hit.filter(item => item !== between[0]));
      const shoulder = 27 / length, start = entry - shoulder, end = exit + shoulder;
      if (start * length > 17 && (1 - end) * length > 17 && (end - start) * length <= maxBendSpan
        && rest.every(span => span[1] + fadeShoulder < start || span[0] - fadeShoulder > end)) {
        const sample = stepRange(start, entry, 5).concat(stepRange(entry, exit, 6), stepRange(exit, end, 5));
        const marks = paintedPoints(route, progressSteps(route, sample.concat(fadeMarks(rest, fadeShoulder))));
        const tangent = semanticEdgeTangent(route, (entry + exit) / 2);
        const size = Math.hypot(tangent.x, tangent.y);
        const sign = tangent.x < 0 || (tangent.x === 0 && tangent.y < 0) ? -1 : 1;
        const blockedByNeighbor = (area: EdgeCaptionArea) => {
          const corridor = pad(area, 5);
          return routeNeighbors().some(corridor, stroke => stroke.edge !== edge && !!segmentRectangleSpan(corridor, stroke.start, stroke.end));
        };
        if (size > 0) for (const distance of bendDistances) for (const side of [1, -1]) {
          const x = side * sign * tangent.y / size * distance, y = side * sign * -tangent.x / size * distance;
          const points = marks.map(point => {
            const strength = ease(clamp(Math.min((point.progress - start) / shoulder, (end - point.progress) / shoulder)));
            return { ...point, x: point.x + x * strength, y: point.y + y * strength };
          });
          const local = points.filter(point => point.progress >= start && point.progress <= end);
          const clear = local.slice(1).every((point, i) => {
            const from = local[i], area = segmentArea(from, point);
            const blocks = (obstacle: EdgeObstacle) => !!segmentRectangleSpan(obstacle, from, point);
            return !titles.some(area, blocks) && !bodies.some(area, blocks) && !blockedByNeighbor(area);
          });
          if (clear) {
            addStrokes(routeNeighbors(), edge, local);
            return { mode: 'bend', points: fadeNearTitles(points, rest, fadeShoulder) };
          }
        }
      }
    }

    const spans = mergeTitleSpans(hit);
    const points = paintedPoints(route, progressSteps(route, fadeMarks(spans, fadeShoulder)));
    return { mode: 'fade', points: fadeNearTitles(points, spans, fadeShoulder) };
  };
}

export function samplePaintedEdge(route: SemanticEdgeRoute, clearance: EdgeClearance | undefined, progress: number) {
  if (!clearance) return { point: semanticEdgePoint(route, progress), tangent: semanticEdgeTangent(route, progress), opacity: 1 };
  const { points } = clearance;
  let left = 0, right = points.length - 1;
  while (right - left > 1) {
    const mid = (left + right) >> 1;
    if (progress <= points[mid].progress) right = mid;
    else left = mid;
  }
  const a = points[left], b = points[right], ratio = clamp((progress - a.progress) / (b.progress - a.progress || 1));
  const tangent = { x: b.x - a.x, y: b.y - a.y };
  return { point: { x: a.x + tangent.x * ratio, y: a.y + tangent.y * ratio }, tangent,
    opacity: a.opacity + (b.opacity - a.opacity) * ratio };
}
