export const NODE_NOTE_PREVIEW_INSET = 8;
export const MIN_NODE_NOTE_PREVIEW_HEIGHT = 80;

interface ReadingRange { top: number; bottom: number }
interface ReadingBounds extends ReadingRange { left: number; right: number }

export function computeNodeNoteReadingRange(
  bounds: ReadingBounds,
  anchorY: number,
  occlusions: readonly ReadingBounds[],
): ReadingRange | null {
  const controlGap = 4;
  const minimumHeight = MIN_NODE_NOTE_PREVIEW_HEIGHT + 2 * NODE_NOTE_PREVIEW_INSET;
  const occupied = occlusions
    .filter(control => control.left < bounds.right && control.right > bounds.left
      && control.right > control.left && control.bottom > control.top)
    .map(control => ({
      top: Math.max(bounds.top, control.top - controlGap),
      bottom: Math.min(bounds.bottom, control.bottom + controlGap),
    }))
    .filter(control => control.bottom > control.top)
    .sort((a, b) => a.top - b.top);

  const clear: ReadingRange[] = [];
  let top = bounds.top;
  for (const control of occupied) {
    if (control.top - top >= minimumHeight) clear.push({ top, bottom: control.top });
    top = Math.max(top, control.bottom);
  }
  if (bounds.bottom - top >= minimumHeight) clear.push({ top, bottom: bounds.bottom });

  const distance = (range: ReadingRange) => Math.max(range.top - anchorY, anchorY - range.bottom, 0);
  return clear.sort((a, b) => distance(a) - distance(b) || (b.bottom - b.top) - (a.bottom - a.top))[0] ?? null;
}
