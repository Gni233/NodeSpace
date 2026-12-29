import { Z_FLOATING_UI } from './layout-constants';
import type { RevealRect } from './canvas-reveal';
import type { InlineNodeTitleAnchor } from './inline-node-title';
import { nodeTitleCaretIn, nodeTitleMathHtml } from './node-title-math';
import type { NodeTitlePointer } from './node-title-caret';
import type { NodeSprite } from './pixi-nodes';
import './expanded-node-title.css';

interface TitleMeasurement { width: number; height: number }

const insetX = 7;
const insetY = 3;
const gap = 5;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const overlap = (a: RevealRect, b: RevealRect) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;

/** Keep the first line in place when there is room. Try narrower wraps and
 * positions at the same height before borrowing space above the node. */
export function placeExpandedNodeTitle(
  label: RevealRect, node: RevealRect, frame: RevealRect, obstacles: readonly RevealRect[],
  sizes: readonly TitleMeasurement[], maxHeight: number, lineHeight: number,
) {
  const preferred = { x: label.left - insetX, y: label.top - insetY };
  const maxRoom = frame.bottom - frame.top;
  let best: (RevealRect & TitleMeasurement) | undefined;
  let bestCost = Infinity;
  for (const size of sizes) {
    const { width } = size;
    const height = Math.min(size.height, maxHeight, maxRoom);
    if (width > frame.right - frame.left || height < lineHeight) continue;
    const within = (x: number) => clamp(x, frame.left, frame.right - width);
    const nearX = within(preferred.x);
    const positions = new Set([nearX, within((node.left + node.right - width) / 2), within(label.right + insetX - width)]);
    for (const left of positions) {
      const tops = [Math.max(frame.top, preferred.y, node.bottom - 1),
        Math.min(node.top - gap, frame.bottom) - height];
      for (const top of tops) {
        if (top < frame.top || top + lineHeight > frame.bottom) continue;
        let bottom = Math.min(top + height, frame.bottom);
        const strip = { left, top, right: left + width, bottom };
        for (const box of obstacles) {
          if (overlap({ ...strip, bottom }, box)) bottom = Math.min(bottom, box.top - gap);
        }
        const room = bottom - top;
        if (room < Math.min(height, lineHeight * 1.65)) continue;
        const distance = Math.abs(left - preferred.x) + Math.abs(top - preferred.y) * 2;
        const cost = distance + (1 - room / size.height) * 440;
        if (cost >= bestCost) continue;
        best = { left, top, right: left + width, bottom, width, height: room };
        bestCost = cost;
      }
    }
  }
  if (best || maxRoom < lineHeight * 2) return best;

  // Keep a scrollable strip when a dense branch leaves no clear rectangle.
  const width = sizes[sizes.length - 1]?.width ?? 0;
  if (!width || width > frame.right - frame.left) return;
  const height = Math.min(maxRoom, lineHeight * 2.35);
  const left = clamp(preferred.x, frame.left, frame.right - width);
  const top = clamp(preferred.y, frame.top, frame.bottom - height);
  return { left, top, right: left + width, bottom: top + height, width, height };
}

interface ExpandedTitleTarget {
  sprite: NodeSprite;
  source: string;
  fontFamily: string;
  ink: string;
  paper: string;
  anchor: InlineNodeTitleAnchor;
  node: RevealRect;
  frame: RevealRect;
  obstacles: readonly RevealRect[];
  rename(caretOffset?: number): void;
}

export function createExpandedNodeTitle(host: HTMLElement) {
  const element = document.createElement('div');
  const content = document.createElement('span');
  element.className = 'ns-expanded-node-title';
  element.style.zIndex = String(Z_FLOATING_UI - 1);
  element.hidden = true;
  content.className = 'ns-expanded-node-title-text';
  element.append(content);
  host.append(element);
  let shown: NodeSprite | undefined;
  let anchor: InlineNodeTitleAnchor | undefined;
  let baseAnchor: InlineNodeTitleAnchor | undefined;
  let bounds: RevealRect | undefined;
  let rename: ExpandedTitleTarget['rename'] | undefined;
  let titleSource = '';
  let typography = '';
  let naturalWidth = 0;
  const measured = new Map<number, TitleMeasurement>();

  const invalidateMeasurements = () => {
    measured.clear();
    naturalWidth = 0;
    return Boolean(shown);
  };

  const clear = () => {
    if (!shown) return;
    shown.titleExpanded = false;
    if (!shown.label.destroyed && !shown.titleEditing) shown.label.renderable = !shown.formulaTitleBounds;
    shown = undefined;
    anchor = undefined;
    baseAnchor = undefined;
    bounds = undefined;
    rename = undefined;
    element.hidden = true;
  };

  const setEditing = (sprite: NodeSprite, editing: boolean) => {
    if (shown === sprite) element.hidden = editing;
  };

  function update(target: ExpandedTitleTarget) {
    const { sprite, source, frame, node, obstacles } = target;
    if (shown === sprite && sprite.titleEditing && anchor && baseAnchor) {
      anchor = { ...anchor, x: anchor.x + target.anchor.x - baseAnchor.x,
        y: anchor.y + target.anchor.y - baseAnchor.y, canvas: target.anchor.canvas };
      baseAnchor = target.anchor;
      return;
    }
    const available = Math.floor(frame.right - frame.left);
    if (available < 92) { clear(); return; }
    const keepScroll = shown === sprite && titleSource === source;
    const scrollTop = keepScroll ? element.scrollTop : 0;
    const scrollLeft = keepScroll ? element.scrollLeft : 0;
    if (shown !== sprite) {
      clear();
      titleSource = '';
    }
    const fontSize = Math.round(Math.max(13, target.anchor.fontSize) * 2) / 2;
    const fontKey = JSON.stringify([target.fontFamily, fontSize, target.anchor.fontWeight]);
    if (titleSource !== source || typography !== fontKey) {
      invalidateMeasurements();
      typography = fontKey;
      element.style.fontFamily = target.fontFamily;
      element.style.fontSize = `${fontSize}px`;
      element.style.fontWeight = target.anchor.fontWeight ?? '500';
      if (titleSource !== source) {
        const math = sprite.formulaTitleBounds ? nodeTitleMathHtml(source) : undefined;
        if (math) content.innerHTML = math;
        else content.textContent = source;
        titleSource = source;
      }
    }
    element.hidden = false;
    element.style.color = target.ink;
    element.style.setProperty('--ns-expanded-title-paper', target.paper);
    if (!naturalWidth) {
      element.style.width = 'max-content';
      naturalWidth = Math.ceil(content.scrollWidth + insetX * 2);
    }
    const widths = [...new Set([460, 320, 218, 174].map(width => Math.min(available, width, naturalWidth)))];
    const sizes = widths.map(width => {
      let size = measured.get(width);
      if (!size) {
        element.style.width = `${width}px`;
        size = { width, height: content.offsetHeight + insetY * 2 };
        if (measured.size >= 12) measured.clear();
        measured.set(width, size);
      }
      return size;
    });
    const lineHeight = fontSize * 1.34;
    const base = target.anchor;
    const currentBox = { left: base.x, top: base.y, right: base.x + base.width, bottom: base.y + base.height };
    const box = placeExpandedNodeTitle(currentBox, node, frame, obstacles, sizes, 126, lineHeight);
    if (!box) { element.hidden = true; clear(); return; }
    const origin = host.getBoundingClientRect();
    element.style.left = `${box.left - origin.left}px`;
    element.style.top = `${box.top - origin.top}px`;
    element.style.width = `${box.width}px`;
    element.style.height = `${box.height}px`;
    const scrollable = element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1;
    element.classList.toggle('is-scrollable', scrollable);
    element.scrollTop = scrollTop;
    element.scrollLeft = scrollLeft;
    element.tabIndex = scrollable ? 0 : -1;
    shown = sprite;
    rename = target.rename;
    sprite.titleExpanded = true;
    sprite.label.renderable = false;
    bounds = box;
    baseAnchor = base;
    anchor = { ...base, x: box.left + insetX, y: box.top + insetY, fontSize,
      width: box.width - insetX * 2, height: lineHeight, startAligned: true, keepWidth: true };
  }

  function caretAt(sprite: NodeSprite, source: string, point: NodeTitlePointer) {
    if (shown !== sprite || element.hidden || titleSource !== source) return;
    return nodeTitleCaretIn(content, source, point);
  }

  element.addEventListener('click', event => {
    if (shown && content.contains(event.target as Node)) rename?.(caretAt(shown, titleSource, event));
  });
  element.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !rename) return;
    event.preventDefault();
    event.stopPropagation();
    rename();
  });
  return { update, clear, setEditing, invalidateMeasurements, caretAt, anchorFor: (sprite: NodeSprite) => shown === sprite ? anchor : undefined,
    boundsFor: (sprite: NodeSprite) => shown === sprite && !element.hidden ? bounds : undefined };
}
