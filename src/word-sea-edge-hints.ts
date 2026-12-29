export interface WordSeaFrame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type WordSeaEdge = 'left' | 'right' | 'top' | 'bottom';

interface Point { x: number; y: number }
interface EdgeHint extends Point { edge: WordSeaEdge; width: number; index: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const gap = 6;

/** Project offscreen words onto a pane edge and give neighbors separate space. */
export function layoutWordSeaEdgeHints(points: readonly Point[], frame: WordSeaFrame, hintHeight = 28): EdgeHint[] {
  const { left, right, top, bottom } = frame;
  const width = right - left, height = bottom - top;
  if (width <= 0 || height <= 0) return [];
  const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
  const rows: Record<WordSeaEdge, { index: number; along: number }[]> = { left: [], right: [], top: [], bottom: [] };
  for (const [index, point] of points.entries()) {
    const dx = (point.x - centerX) / (width / 2), dy = (point.y - centerY) / (height / 2);
    const vertical = Math.abs(dx) >= Math.abs(dy);
    const edge = vertical ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
    // Intersect the direction to the word with the edge before packing neighbors.
    const along = vertical ? centerY + (point.y - centerY) / Math.max(1, Math.abs(dx))
      : centerX + (point.x - centerX) / Math.max(1, Math.abs(dy));
    rows[edge].push({ index, along });
  }

  const hints: EdgeHint[] = [];
  const sideWidth = Math.min(112, rows.left.length && rows.right.length ? (width - gap) / 2 : width);
  for (const edge of ['top', 'bottom', 'left', 'right'] as const) {
    const row = rows[edge];
    if (!row.length) continue;
    const horizontal = edge === 'top' || edge === 'bottom';
    const min = horizontal ? left : top + (rows.top.length ? hintHeight + gap : 0);
    const max = horizontal ? right : bottom - (rows.bottom.length ? hintHeight + gap : 0);
    const span = (max - min - gap * (row.length - 1)) / row.length;
    const size = horizontal ? Math.min(112, span) : Math.min(hintHeight, span);
    const length = size * row.length + gap * (row.length - 1);
    const middle = row.reduce((sum, hint) => sum + hint.along, 0) / row.length;
    const start = clamp(middle - length / 2, min, max - length) + size / 2;
    row.sort((a, b) => a.along - b.along);
    for (const [slot, { index }] of row.entries()) {
      const along = start + slot * (size + gap);
      hints.push({ index, edge, width: horizontal ? size : sideWidth,
        x: horizontal ? along : edge === 'left' ? left + sideWidth / 2 : right - sideWidth / 2,
        y: horizontal ? (edge === 'top' ? top + hintHeight / 2 : bottom - hintHeight / 2) : along });
    }
  }
  return hints;
}

/** Land close to the same edge, with space for the held-word actions. */
export function wordSeaLanding(point: Point, frame: WordSeaFrame): Point {
  const insetX = Math.min(82, (frame.right - frame.left) / 2);
  const insetY = Math.min(65, (frame.bottom - frame.top) / 2);
  return { x: clamp(point.x, frame.left + insetX, frame.right - insetX),
    y: clamp(point.y, frame.top + insetY, frame.bottom - insetY) };
}
