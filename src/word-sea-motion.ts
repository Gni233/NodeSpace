export interface WordSeaView {
  x: number;
  y: number;
  zoom: number;
  width: number;
  height: number;
}

// Each band is a world-space field. Zooming blends to a different density
// while words already in a band still inherit the exact camera transform.
export function wordSeaBands({ zoom, width, height }: WordSeaView) {
  const density = Math.max(1, Math.sqrt(width * height / 1_120_000), width / 2400, height / 1500);
  const logarithm = Math.log2(zoom / density);
  const lower = Math.floor(logarithm);
  const t = Math.max(0, Math.min(1, (logarithm - lower - .34) / .32));
  const blend = t * t * (3 - 2 * t);
  return (blend === 0 ? [{ level: lower, alpha: 1 }] : blend === 1 ? [{ level: lower + 1, alpha: 1 }]
    : [{ level: lower, alpha: 1 - blend }, { level: lower + 1, alpha: blend }])
    .map(band => {
      const unit = 2 ** -band.level;
      return { ...band, unit, glyphUnit: unit / density };
    });
}

const COLUMN = 118, ROW = 92;

export function wordSeaTileBounds(view: WordSeaView, unit: number) {
  const padding = 47 * unit;
  const left = Math.floor((view.x - padding) / (COLUMN * unit));
  const right = Math.floor((view.x + view.width / view.zoom + padding) / (COLUMN * unit));
  const top = Math.floor((view.y - padding) / (ROW * unit));
  const bottom = Math.floor((view.y + view.height / view.zoom + padding) / (ROW * unit));
  return [left, right, top, bottom].every(Number.isSafeInteger) ? { left, right, top, bottom } : undefined;
}

export function wordSeaTile(level: number, column: number, row: number, unit: number) {
  const seed = Math.imul(column, 0x9e3779b1) ^ Math.imul(row, 0x85ebca77) ^ Math.imul(level, 0xc2b2ae3d);
  const entropy = (salt: number) => {
    const mixed = Math.imul(seed ^ salt, 0x7feb352d);
    const fraction = (Math.imul(mixed ^ (mixed >>> 16), 0x846ca68b) >>> 0) / 0x100000000;
    return fraction;
  };
  return {
    x: (column + .18 + .64 * entropy(11)) * COLUMN * unit,
    y: (row + .18 + .64 * entropy(29)) * ROW * unit,
    index: Math.floor(entropy(57) * 65536),
  };
}
