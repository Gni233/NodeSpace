import type { RevealRect } from './canvas-reveal';

export interface ComparisonNodeBounds {
  x: number;
  y: number;
  bounds: RevealRect;
}

interface ComparisonViewport {
  width: number;
  height: number;
  frame: RevealRect;
  scale: number;
  centerLocked?: boolean;
}

// Keep the hit in the middle of the usable area even when all links go one way.
const preferredFocusInset = .26;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const validBounds = ({ left, top, right, bottom }: RevealRect) => [left, top, right, bottom].every(Number.isFinite)
  && right > left && bottom > top;

function together(a: RevealRect, b: RevealRect): RevealRect {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

function maxAxisScale(start: number, end: number, anchor: number, size: number, focusInset: number): number {
  const reach = Math.max(anchor - start, end - anchor, 1);
  return Math.min(size / Math.max(1, end - start), size * (1 - focusInset) / reach);
}

function focusScreenAxis(start: number, end: number, before: number, after: number, focusInset: number): number {
  const inset = (end - start) * focusInset;
  const min = Math.max(start + inset, start + before);
  const max = Math.min(end - inset, end - after);
  return min <= max + 1e-6 ? clamp((start + end) / 2, min, max) : (start + end) / 2;
}

/** Fit a small visible neighborhood at a reading scale, biased toward the match. */
export function frameSearchComparison(anchor: ComparisonNodeBounds, neighbors: readonly ComparisonNodeBounds[],
  viewport: ComparisonViewport, titleSize: number) {
  const { width, height, centerLocked } = viewport;
  const focusInset = centerLocked ? .5 : preferredFocusInset;
  let { frame } = viewport;
  if (centerLocked) {
    // This mode follows the selected node at the actual canvas center.
    const left = Math.max(frame.left, width - frame.right), top = Math.max(frame.top, height - frame.bottom);
    frame = { left, top, right: width - left, bottom: height - top };
  }
  if (!validBounds(frame) || !validBounds(anchor.bounds) || ![anchor.x, anchor.y, width, height].every(Number.isFinite)
    || width <= 0 || height <= 0) return null;
  const usableWidth = frame.right - frame.left, usableHeight = frame.bottom - frame.top;
  const readableScale = clamp(11 / (Number.isFinite(titleSize) && titleSize > 0 ? titleSize : 15), .60, 1);
  const preferredScale = clamp(Number.isFinite(viewport.scale) && viewport.scale > 0 ? viewport.scale : 1, readableScale, 1.25);
  const fitScale = (box: RevealRect) => Math.min(preferredScale,
    maxAxisScale(box.left, box.right, anchor.x, usableWidth, focusInset),
    maxAxisScale(box.top, box.bottom, anchor.y, usableHeight, focusInset));

  let bounds = anchor.bounds;
  let scale = fitScale(bounds);
  const minimumScale = Math.min(readableScale, scale);
  const distance = (node: ComparisonNodeBounds) => Math.hypot((node.x - anchor.x) / usableWidth, (node.y - anchor.y) / usableHeight);
  const nearby = neighbors.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y) && validBounds(node.bounds))
    .sort((a, b) => distance(a) - distance(b));
  for (const neighbor of nearby) {
    const extended = together(bounds, neighbor.bounds);
    const candidate = fitScale(extended);
    if (candidate < minimumScale) continue;
    bounds = extended;
    scale = candidate;
  }
  scale = Math.max(.1, scale);

  const x = focusScreenAxis(frame.left, frame.right, (anchor.x - bounds.left) * scale, (bounds.right - anchor.x) * scale, focusInset);
  const y = focusScreenAxis(frame.top, frame.bottom, (anchor.y - bounds.top) * scale, (bounds.bottom - anchor.y) * scale, focusInset);
  return { centerX: anchor.x + (width / 2 - x) / scale, centerY: anchor.y + (height / 2 - y) / scale, scale };
}
