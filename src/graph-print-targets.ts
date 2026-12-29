import type { GraphPrintAnchor, GraphPrintBounds, GraphPrintComposition, GraphPrintMark } from './graph-print';

type Dot = Extract<GraphPrintMark, { kind: 'circle' }>;
type Card = Extract<GraphPrintMark, { kind: 'rect' }>;
type Body = Dot | Card;
export type GraphPrintTarget = GraphPrintAnchor & { body: Body };

export const graphPrintPointKey = (x: number, y: number) => `${x.toFixed(3)},${y.toFixed(3)}`;
export const graphPrintBodyRadius = (body: Body) => body.kind === 'circle' ? body.radius : Math.min(body.width, body.height) * .27;

export function graphPrintNodeBodies(page: GraphPrintComposition) {
  const bodies = new Map<string, Body>();
  for (const mark of page.marks) {
    if (mark.kind !== 'circle' && !(mark.kind === 'rect' && mark.radius)) continue;
    const key = mark.kind === 'circle' ? graphPrintPointKey(mark.x, mark.y)
      : graphPrintPointKey(mark.x + mark.width / 2, mark.y + mark.height / 2);
    const previous = bodies.get(key);
    if (!previous || graphPrintBodyRadius(mark) >= graphPrintBodyRadius(previous)) bodies.set(key, mark);
  }
  return bodies;
}

export function graphPrintTargets(page: GraphPrintComposition): GraphPrintTarget[] {
  const bodies = graphPrintNodeBodies(page);
  return page.anchors.map(anchor => ({
    ...anchor,
    body: bodies.get(graphPrintPointKey(anchor.x, anchor.y)) ?? { kind: 'circle', x: anchor.x, y: anchor.y, radius: 4 },
  }));
}

const rectangleGap = ({ x, y, width, height }: GraphPrintBounds, px: number, py: number) =>
  Math.hypot(Math.max(x - px, px - x - width, 0), Math.max(y - py, py - y - height, 0));

export function hitGraphPrintTarget(targets: readonly GraphPrintTarget[], x: number, y: number, padding: number) {
  let best: GraphPrintTarget | undefined;
  let gap = padding, centerDistance = Infinity;
  for (const target of targets) {
    const { body, titleBounds: title } = target;
    const bodyDistance = Math.hypot(x - target.x, y - target.y);
    const bodyGap = body.kind === 'circle' ? Math.max(0, bodyDistance - body.radius) : rectangleGap(body, x, y);
    const labelGap = title ? rectangleGap(title, x, y) : Infinity;
    const distance = Math.min(bodyGap, labelGap);
    const center = title && labelGap < bodyGap ? Math.hypot(x - title.x - title.width / 2, y - title.y - title.height / 2) : bodyDistance;
    if (distance > gap || (distance === gap && center > centerDistance)) continue;
    best = target;
    gap = distance;
    centerDistance = center;
  }
  return best;
}

export function stepGraphPrintTarget(targets: readonly GraphPrintTarget[], from: GraphPrintTarget, dx: number, dy: number) {
  let nearest: GraphPrintTarget | undefined;
  let score = Infinity;
  for (const target of targets) {
    const x = target.x - from.x, y = target.y - from.y;
    const forward = x * dx + y * dy;
    if (forward <= 0.01) continue;
    const candidate = forward + Math.abs(x * dy - y * dx) * 2;
    if (candidate >= score) continue;
    nearest = target;
    score = candidate;
  }
  return nearest;
}
