export interface CurrentPoint { x: number; y: number }
export interface WordSeaReef extends CurrentPoint { radius: number }

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

// A broad, slowly turning current and a tighter crosscurrent share world
// coordinates across the floating words and the traces they reveal.
export function openWaterVelocity({ x, y }: CurrentPoint, now: number, unit: number): CurrentPoint {
  const t = now / 1000;
  const turn = Math.sin(t / 31 + x / 1600 - y / 1060) * 1.65;
  const cross = Math.sin(y / 460 + x / 750 - t / 15) * .92;
  const local = Math.sin(x / 240 - y / 380 + t / 18) * .34;
  const angle = -.22 + turn + cross + local;
  const speed = (13 + 4.5 * Math.sin(x / 680 + y / 820 + t / 24)) * unit;
  return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };
}

interface Reef extends WordSeaReef { reach: number }

export function createWordSeaCurrent(reefs: readonly WordSeaReef[], unit: number) {
  const cell = Math.max(86 * unit, 64);
  const buckets = new Map<string, Reef[]>();
  const large: Reef[] = [];
  const key = (x: number, y: number) => `${x}:${y}`;
  for (const node of reefs) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || !Number.isFinite(node.radius)) continue;
    const radius = Math.max(11 * unit, node.radius + 8 * unit);
    const reef = { ...node, radius, reach: radius * 1.7 + 42 * unit };
    const firstX = Math.floor((node.x - reef.reach) / cell), lastX = Math.floor((node.x + reef.reach) / cell);
    const firstY = Math.floor((node.y - reef.reach) / cell), lastY = Math.floor((node.y + reef.reach) / cell);
    if (![firstX, lastX, firstY, lastY].every(Number.isSafeInteger)) continue;
    // Very large nodes remain queryable without filling a grid with one reef.
    if ((lastX - firstX + 1) * (lastY - firstY + 1) > 100) { large.push(reef); continue; }
    for (let y = firstY; y <= lastY; y++) for (let x = firstX; x <= lastX; x++) {
      const id = key(x, y);
      const local = buckets.get(id);
      if (local) local.push(reef);
      else buckets.set(id, [reef]);
    }
  }

  function closest(point: CurrentPoint) {
    let closestReef: Reef | undefined, distance = 0, strongest = 0;
    const local = buckets.get(key(Math.floor(point.x / cell), Math.floor(point.y / cell)));
    const visit = (reef: Reef) => {
      const d = Math.hypot(point.x - reef.x, point.y - reef.y);
      if (d >= reef.reach) return;
      const weight = (d < reef.radius ? 2 : 1) * (1 - d / reef.reach);
      if (weight > strongest) { strongest = weight; closestReef = reef; distance = d; }
    };
    local?.forEach(visit);
    large.forEach(visit);
    return { reef: closestReef, distance };
  }

  function sample(point: CurrentPoint, time: number, biasX = 0, biasY = 0) {
    const water = openWaterVelocity(point, time, unit);
    const vx = water.x + biasX, vy = water.y + biasY;
    const { reef, distance } = closest(point);
    if (!reef) return { x: vx, y: vy, clarity: 1 };
    const direction = distance > .001 ? { x: (point.x - reef.x) / distance, y: (point.y - reef.y) / distance }
      : { x: Math.cos(reef.x), y: Math.sin(reef.x) };
    const radial = vx * direction.x + vy * direction.y;
    const fade = clamp01((reef.reach - distance) / (reef.reach - reef.radius));
    const bend = (reef.radius / Math.max(reef.radius, distance)) ** 2 * fade;
    const rescue = Math.max(0, Math.min(19 * unit, (reef.radius - distance) * .78));
    const cross = vx * -direction.y + vy * direction.x;
    const swirl = (cross < 0 ? -1 : 1) * fade ** 2 * 2.1 * unit;
    return {
      x: vx * (1 + bend) - 2 * bend * radial * direction.x + rescue * direction.x - swirl * direction.y,
      y: vy * (1 + bend) - 2 * bend * radial * direction.y + rescue * direction.y + swirl * direction.x,
      clarity: clamp01((distance - reef.radius + 9 * unit) / (9 * unit)),
    };
  }

  return { sample };
}

export type WordSeaCurrent = ReturnType<typeof createWordSeaCurrent>;

export function traceWordSeaCurrent(seed: CurrentPoint, current: WordSeaCurrent, time: number, steps: number, spacing: number): CurrentPoint[] {
  if (current.sample(seed, time).clarity < 1) return [];
  function trace(direction: number) {
    let point = seed;
    const points: CurrentPoint[] = [];
    for (let i = 0; i < steps; i++) {
      const first = current.sample(point, time);
      const speed = Math.hypot(first.x, first.y);
      if (speed < .001) break;
      const step = spacing * direction / speed;
      const middle = current.sample({ x: point.x + first.x * step / 2, y: point.y + first.y * step / 2 }, time);
      const middleSpeed = Math.hypot(middle.x, middle.y);
      if (middleSpeed < .001) break;
      const stride = spacing * direction / middleSpeed;
      const next = { x: point.x + middle.x * stride, y: point.y + middle.y * stride };
      if (current.sample(next, time).clarity < 1) break;
      points.push(next);
      point = next;
    }
    return points;
  }
  return [...trace(-1).reverse(), seed, ...trace(1)];
}
