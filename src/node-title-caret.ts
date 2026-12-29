/// <reference lib="es2022.intl" />

export type NodeTitlePointer = Pick<MouseEvent, 'clientX' | 'clientY'>;

interface FormulaSourceRange { from: number; to: number }

const titleGraphemes = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined;

const containsPoint = (rect: DOMRectReadOnly, { clientX, clientY }: NodeTitlePointer) =>
  rect.width > 0 && rect.height > 0 && clientX >= rect.left && clientX <= rect.right
  && clientY >= rect.top && clientY <= rect.bottom;

function glyphCaretAt(text: Text, point: NodeTitlePointer): number | undefined {
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  if (!Array.from(range.getClientRects()).some(rect => containsPoint(rect, point))) return;

  const offsets = [0];
  if (titleGraphemes) {
    for (const grapheme of titleGraphemes.segment(text.data)) offsets.push(grapheme.index + grapheme.segment.length);
  } else {
    let end = 0;
    for (const symbol of text.data) { end += symbol.length; offsets.push(end); }
  }

  function findGlyph(first: number, last: number): number | undefined {
    if (last <= first) return;
    range.setStart(text, offsets[first]);
    range.setEnd(text, offsets[last]);
    const rect = Array.from(range.getClientRects()).find(box => containsPoint(box, point));
    if (!rect) return;
    if (last - first === 1) {
      range.collapse(true);
      const start = range.getBoundingClientRect();
      const nearerLeft = point.clientX < (rect.left + rect.right) / 2;
      const startY = (start.top + start.bottom) / 2;
      const startsLeft = start.height > 0 && startY >= rect.top && startY <= rect.bottom
        ? Math.abs(start.left - rect.left) <= Math.abs(start.left - rect.right)
        : text.ownerDocument.defaultView?.getComputedStyle(text.parentElement!).direction !== 'rtl';
      return nearerLeft === startsLeft ? offsets[first] : offsets[last];
    }
    const middle = Math.floor((first + last) / 2);
    return findGlyph(first, middle) ?? findGlyph(middle, last);
  }

  return findGlyph(0, offsets.length - 1);
}

function originalTextOffset(source: string, text: Text, offset: number) {
  if (source === text.data) return offset;
  // The HTML parser normalizes line endings in the rendered equation title.
  if (source.replace(/\r\n?/g, '\n') !== text.data) return;
  for (const match of source.matchAll(/\r\n/g)) {
    if (match.index >= offset) break;
    offset++;
  }
  return offset;
}

export function renderedNodeTitleCaret(
  element: HTMLElement, source: string, point: NodeTitlePointer, formulas: readonly FormulaSourceRange[] = [],
): number | undefined {
  if (!containsPoint(element.getBoundingClientRect(), point) || element.childElementCount !== formulas.length) return;

  // Each equation occupies one visual box but can cover many source characters.
  for (let index = 0; index < formulas.length; index++) {
    const equation = element.children[index];
    if (!equation.classList.contains('katex')) return;
    const rect = equation.getBoundingClientRect();
    if (containsPoint(rect, point)) return point.clientX < (rect.left + rect.right) / 2
      ? formulas[index].from : formulas[index].to;
  }

  const { ownerDocument } = element;
  const position = ownerDocument.caretPositionFromPoint?.(point.clientX, point.clientY);
  const compat = position ? null : ownerDocument.caretRangeFromPoint?.(point.clientX, point.clientY);
  const caretNode = position?.offsetNode ?? compat?.startContainer;
  const caretOffset = position?.offset ?? compat?.startOffset;
  let from = 0;
  let equation = 0;
  for (const child of element.childNodes) {
    if (child.nodeType === Node.ELEMENT_NODE) { from = formulas[equation++].to; continue; }
    if (child.nodeType !== Node.TEXT_NODE) continue;
    const text = child as Text;
    const to = formulas[equation]?.from ?? source.length;
    // Formula and expanded title overlays usually pass pointer events to the canvas.
    const offset = caretNode === text ? caretOffset : glyphCaretAt(text, point);
    if (offset !== undefined) {
      const raw = originalTextOffset(source.slice(from, to), text, offset);
      if (raw !== undefined) return from + raw;
    }
  }
}
