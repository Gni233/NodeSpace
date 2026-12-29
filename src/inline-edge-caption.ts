import { placeEdgeCaption, type EdgeCaptionArea, type EdgeCaptionSample } from './edge-caption';
import { bindInlineComposition } from './inline-node-title';
import { Z_TOOLTIP } from './layout-constants';

interface InlineEdgeCaptionAnchor {
  canvas: DOMRectReadOnly;
  topInset?: number;
  samples: readonly EdgeCaptionSample[];
  font: string;
  fontSize: number;
  ink: string;
  color: string;
  caption?: { x: number; bottom: number; progress?: number };
}

interface InlineEdgeCaptionSession {
  value: string;
  progress: number;
  anchor(): InlineEdgeCaptionAnchor | null;
  end(value?: string): void;
  focusCanvas(): void;
}

export function createInlineEdgeCaptionEditor(host: HTMLElement) {
  const input = document.createElement('textarea');
  input.className = 'fg-inline-edge-caption';
  input.setAttribute('aria-label', '关系说明');
  input.setAttribute('aria-keyshortcuts', 'Enter Escape Shift+Enter');
  input.placeholder = '关系说明';
  input.rows = 1;
  input.enterKeyHint = 'done';
  input.style.zIndex = String(Z_TOOLTIP + 2);
  const leader = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const line = document.createElementNS(leader.namespaceURI!, 'line');
  leader.classList.add('fg-inline-edge-leader');
  leader.style.zIndex = String(Z_TOOLTIP + 1);
  leader.setAttribute('aria-hidden', 'true');
  leader.append(line);
  host.append(leader, input);
  const measure = document.createElement('canvas').getContext('2d');
  const ime = bindInlineComposition(host, input);

  let session: InlineEdgeCaptionSession | undefined;
  let frame = 0;
  let touchStartedInside = false;
  let measured: { value: string; font: string; maxWidth: number; width: number; height: number } | undefined;

  function finish(save: boolean, restoreFocus = false) {
    const current = session;
    if (!current) return;
    session = undefined;
    cancelAnimationFrame(frame);
    const value = save ? ime.confirmedValue().trim() : undefined;
    ime.reset();
    input.hidden = true;
    leader.style.display = 'none';
    current.end(value);
    if (restoreFocus) current.focusCanvas();
  }

  function position(anchor: InlineEdgeCaptionAnchor, progress: number) {
    const hostRect = host.getBoundingClientRect();
    const viewport = window.visualViewport;
    const vLeft = viewport?.offsetLeft ?? 0, vTop = viewport?.offsetTop ?? 0;
    const area: EdgeCaptionArea = {
      left: Math.max(hostRect.left, anchor.canvas.left, vLeft),
      right: Math.min(hostRect.right, anchor.canvas.right, vLeft + (viewport?.width ?? window.innerWidth)),
      top: Math.max(hostRect.top, anchor.canvas.top + (anchor.topInset ?? 0), vTop),
      bottom: Math.min(hostRect.bottom, anchor.canvas.bottom, vTop + (viewport?.height ?? window.innerHeight)),
    };
    const maxWidth = Math.min(380, Math.floor(area.right - area.left - 14));
    const maxHeight = Math.floor(area.bottom - area.top - 14);
    if (maxWidth < 62 || maxHeight < 24) return;
    const size = Math.round(Math.min(25, Math.max(14, anchor.fontSize)));
    const font = `${size}px ${anchor.font}`;
    const text = input.value;
    if (!measured || measured.value !== text || measured.font !== font || measured.maxWidth !== maxWidth) {
      if (measure) measure.font = font;
      const longest = text.split('\n').reduce((max, value) =>
        Math.max(max, measure?.measureText(value).width ?? value.length * size), 84);
      const width = Math.min(maxWidth, Math.ceil(longest + 24));
      input.style.width = `${width}px`;
      input.style.font = font;
      input.style.lineHeight = '1.42';
      input.style.height = '0px';
      input.style.overflowY = 'hidden';
      measured = { value: text, font, maxWidth, width, height: input.scrollHeight + 1 };
    }
    const height = Math.min(maxHeight, Math.ceil(size * 1.42 * 6 + 8), Math.max(measured.height, size * 1.42 + 8));
    const { left, top, leader: point } = placeEdgeCaption(anchor.samples, progress, area, measured.width, height, anchor.caption);
    input.style.height = `${height}px`;
    input.style.overflowY = measured.height > height ? 'auto' : 'hidden';
    input.style.left = `${left - hostRect.left}px`;
    input.style.top = `${top - hostRect.top}px`;
    input.style.color = anchor.ink;
    leader.style.display = point ? '' : 'none';
    if (!point) return;
    const endX = Math.max(left, Math.min(left + measured.width, point.x));
    const endY = Math.max(top, Math.min(top + height, point.y));
    line.setAttribute('stroke', anchor.color);
    line.setAttribute('x1', String(point.x - hostRect.left));
    line.setAttribute('y1', String(point.y - hostRect.top));
    line.setAttribute('x2', String(endX - hostRect.left));
    line.setAttribute('y2', String(endY - hostRect.top));
  }

  function follow() {
    if (!session) return;
    const anchor = session.anchor();
    if (!anchor) { finish(false); return; }
    position(anchor, session.progress);
    frame = requestAnimationFrame(follow);
  }

  function begin(next: InlineEdgeCaptionSession): boolean {
    finish(true);
    if (!next.anchor()) return false;
    session = next;
    measured = undefined;
    touchStartedInside = false;
    input.value = next.value;
    input.hidden = false;
    follow();
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    return true;
  }

  input.hidden = true;
  leader.style.display = 'none';
  input.addEventListener('pointerdown', event => { touchStartedInside = event.pointerType === 'touch'; });
  input.addEventListener('click', event => {
    // A tap on the canvas can finish with a compatibility click on the new editor.
    if ((event as PointerEvent).pointerType === 'touch' && !touchStartedInside) {
      input.setSelectionRange(input.value.length, input.value.length);
    }
    touchStartedInside = false;
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('keydown', event => {
    if (ime.usesKey(event)) return;
    if (event.key !== 'Escape' && (event.key !== 'Enter' || event.shiftKey)) return;
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === 'Enter', true);
  });
  return { begin, finish };
}
