export interface TidyRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TidyNode {
  id: string;
  x: number;
  y: number;
  /** Painted body and title rectangles relative to the node center. */
  footprints: readonly TidyRect[];
  movable: boolean;
  anchors?: readonly { x: number; y: number }[];
  preferred?: { x: number; y: number };
}

const AXIS_CANDIDATES = 32;

function translate(rect: TidyRect, x: number, y: number): TidyRect {
  return { left: rect.left + x, right: rect.right + x, top: rect.top + y, bottom: rect.bottom + y };
}

function overlaps(a: TidyRect, b: TidyRect, gap: number): boolean {
  return a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
}

/** Give each colliding node nearby space, with optional targets for a branch arrangement. */
export function tidySelection(nodes: readonly TidyNode[], gap: number, maxTravel: number, gridStep = 0) {
  type Point = { x: number; y: number };
  const positions = new Map<string, Point>();
  const placements = nodes.map(node => {
    const boxes = node.footprints.map(rect => translate(rect, node.x, node.y));
    const bounds = boxes.reduce<TidyRect>((result, box) => ({
      left: Math.min(result.left, box.left), right: Math.max(result.right, box.right),
      top: Math.min(result.top, box.top), bottom: Math.max(result.bottom, box.bottom),
    }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
    return { node, boxes, bounds };
  });
  const movable = placements.filter(item => item.node.movable)
    .sort((a, b) => (a.node.anchors?.length ?? 0) - (b.node.anchors?.length ?? 0)
      || a.node.x - b.node.x || a.node.y - b.node.y || (a.node.id < b.node.id ? -1 : a.node.id > b.node.id ? 1 : 0));
  const closeTo = (item: typeof placements[number], distance: number) =>
    placements.filter(other => other !== item && overlaps(item.bounds, other.bounds, distance));
  function collides(item: typeof placements[number], others: typeof placements, dx = 0, dy = 0) {
    const bounds = translate(item.bounds, dx, dy);
    const boxes = item.boxes.map(box => translate(box, dx, dy));
    return others.some(other => overlaps(bounds, other.bounds, gap)
      && boxes.some(box => other.boxes.some(obstacle => overlaps(box, obstacle, gap))));
  }

  function nearest(origin: number, candidates: Set<number>): number[] {
    const values = new Set<number>();
    candidates.add(0);
    for (const value of candidates) {
      if (!gridStep) values.add(value);
      else {
        values.add(Math.floor((origin + value) / gridStep) * gridStep - origin);
        values.add(Math.ceil((origin + value) / gridStep) * gridStep - origin);
      }
    }
    return [...values].filter(value => Math.abs(value) <= maxTravel)
      .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b).slice(0, AXIS_CANDIDATES);
  }

  function score(node: TidyNode, dx: number, dy: number, distance: number): number {
    let change = 0;
    for (const anchor of node.anchors ?? []) {
      const x = node.x - anchor.x, y = node.y - anchor.y;
      const before = Math.hypot(x, y), after = Math.hypot(x + dx, y + dy);
      const turn = before > 0 && after > 0 ? Math.max(0, 1 - (x * (x + dx) + y * (y + dy)) / (before * after)) : 0;
      change += Math.abs(after - before) * .18 + Math.min(before, maxTravel) * turn * .45;
    }
    const preference = node.preferred;
    const placementCost = preference
      ? distance * .42 + Math.hypot(node.x + dx - preference.x, node.y + dy - preference.y) : distance;
    return placementCost + change / Math.max(1, node.anchors?.length ?? 0);
  }

  for (let pass = 0; pass < 2; pass++) {
    let progressed = false;
    for (const item of movable) {
      const { node } = item;
      if (positions.has(node.id)) continue;
      const nearby = closeTo(item, maxTravel + gap);
      const blocked = collides(item, nearby);
      if (!blocked && !node.preferred) continue;
      const across = new Set<number>(), down = new Set<number>();
      for (const other of nearby) for (const obstacle of other.boxes) for (const box of item.boxes) {
        across.add(obstacle.left - box.right - gap - .01);
        across.add(obstacle.right - box.left + gap + .01);
        down.add(obstacle.top - box.bottom - gap - .01);
        down.add(obstacle.bottom - box.top + gap + .01);
      }
      if (node.preferred) {
        across.add(node.preferred.x - node.x);
        down.add(node.preferred.y - node.y);
      }
      const xs = nearest(node.x, across), ys = nearest(node.y, down);
      let best: Point | undefined;
      let bestScore = blocked ? Infinity : score(node, 0, 0, 0);
      for (const dx of xs) for (const dy of ys) {
        const distance = Math.hypot(dx, dy);
        if (!distance || distance > maxTravel || distance * (node.preferred ? .42 : 1) >= bestScore) continue;
        const candidate = score(node, dx, dy, distance);
        if (candidate >= bestScore || collides(item, nearby, dx, dy)) continue;
        best = { x: dx, y: dy };
        bestScore = candidate;
      }
      if (!best) continue;
      positions.set(node.id, { x: node.x + best.x, y: node.y + best.y });
      item.bounds = translate(item.bounds, best.x, best.y);
      item.boxes = item.boxes.map(box => translate(box, best.x, best.y));
      progressed = true;
    }
    if (!progressed) break;
  }

  const remaining = movable.filter(item => collides(item, closeTo(item, gap))).length;
  return { positions, remaining };
}

export function arrangeTidyBranches(nodes: readonly TidyNode[], selected: ReadonlySet<string>,
  connections: readonly { source: string; target: string }[], gap: number, maxTravel: number) {
  const byId = new Map(nodes.filter(node => selected.has(node.id)).map(node => [node.id, node]));
  const neighbors = new Map<string, Set<string>>();
  for (const { source, target } of connections) {
    if (source === target || !byId.has(source) || !byId.has(target)) continue;
    if (!neighbors.has(source)) neighbors.set(source, new Set());
    if (!neighbors.has(target)) neighbors.set(target, new Set());
    neighbors.get(source)!.add(target);
    neighbors.get(target)!.add(source);
  }
  const centers = [...byId.values()].filter(node => (neighbors.get(node.id)?.size ?? 0) >= 2
    && [...neighbors.get(node.id)!].some(id => byId.get(id)!.movable));
  centers.sort((a, b) => neighbors.get(b.id)!.size - neighbors.get(a.id)!.size
    || Number(a.movable) - Number(b.movable) || compareIds(a.id, b.id));
  const center = centers[0];
  if (!center) return null;

  const branches = [...neighbors.get(center.id)!].map(id => byId.get(id)!)
    .map(node => ({ node, angle: Math.atan2(node.y - center.y, node.x - center.x) }))
    .sort((a, b) => a.angle - b.angle || compareIds(a.node.id, b.node.id));
  const step = 2 * Math.PI / branches.length;
  const startAngle = branches.reduce((sum, branch, index) => sum + branch.angle - step * index, 0) / branches.length;
  const diameter = (node: TidyNode) => Math.max(...node.footprints.map(rect => Math.max(rect.right - rect.left, rect.bottom - rect.top)));
  const spacing = branches.reduce((sum, branch) => sum + diameter(branch.node), 0) / branches.length;
  const radius = Math.min(maxTravel, Math.max(gap * 2 + (diameter(center) + spacing) * .45, (spacing * .7 + gap) / (2 * Math.sin(step / 2))));
  const preferred = new Map<string, { x: number; y: number }>();
  branches.forEach(({ node }, index) => {
    if (!node.movable) return;
    const angle = startAngle + step * index;
    const dx = center.x + Math.cos(angle) * radius - node.x, dy = center.y + Math.sin(angle) * radius - node.y;
    const scale = Math.min(1, maxTravel / Math.max(1, Math.hypot(dx, dy)));
    preferred.set(node.id, { x: node.x + dx * scale, y: node.y + dy * scale });
  });
  return { centerId: center.id, nodes: nodes.map(node => node === center ? { ...node, movable: false }
    : preferred.has(node.id) ? { ...node, preferred: preferred.get(node.id) } : node) };
}

function compareIds(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
