import { Z_TOOLTIP } from './layout-constants';

export interface InlineNodeTitleAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontWeight?: string;
  color?: string;
  startAligned: boolean;
  keepWidth?: boolean;
  canvas: DOMRectReadOnly;
}

interface InlineNodeTitleSession {
  label: string;
  selectContents: boolean;
  caretOffset?: number;
  fontFamily: string;
  anchor(): InlineNodeTitleAnchor | null;
  commit(label: string): void;
  restoreTitle(): void;
  revealOnKeyboard?(input: HTMLInputElement, anchor: InlineNodeTitleAnchor): void;
}

export function bindInlineComposition(host: HTMLElement, input: HTMLInputElement | HTMLTextAreaElement) {
  let composition: { value: string; ended: boolean } | null = null;
  const clearEndedComposition = () => { if (composition?.ended) composition = null; };

  input.addEventListener('compositionstart', () => { composition = { value: input.value, ended: false }; });
  input.addEventListener('compositionend', () => {
    const ended = composition;
    if (!ended) return;
    ended.ended = true;
    // Chromium can dispatch compositionend during a focus transfer, before blur.
    setTimeout(() => { if (composition === ended) composition = null; }, 0);
  });
  host.addEventListener('pointerdown', clearEndedComposition, true);
  input.addEventListener('input', event => { if (!(event as InputEvent).isComposing) clearEndedComposition(); });

  return {
    confirmedValue: () => composition?.value ?? input.value,
    reset: () => { composition = null; },
    usesKey(event: KeyboardEvent) {
      const pending = event.isComposing || composition?.ended === false || event.keyCode === 229;
      if (!pending) clearEndedComposition();
      return pending;
    },
  };
}

export function createInlineNodeTitleEditor(host: HTMLElement) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'fg-inline-node-title';
  input.setAttribute('aria-label', '节点名称');
  input.autocomplete = 'off';
  input.style.zIndex = String(Z_TOOLTIP + 1);
  input.hidden = true;
  host.append(input);
  const ime = bindInlineComposition(host, input);

  let session: InlineNodeTitleSession | null = null;
  let frame = 0;
  let initialValue = '';
  let keyboardGeometry = '';
  let nameMeasure: CanvasRenderingContext2D | null | undefined;

  function finish(commit: boolean) {
    const ended = session;
    if (!ended) return;
    session = null;
    cancelAnimationFrame(frame);
    const value = ime.confirmedValue();
    ime.reset();
    keyboardGeometry = '';
    const label = value.trim();
    input.hidden = true;
    ended.restoreTitle();
    if (commit && label && value !== initialValue) ended.commit(label);
  }

  function position(anchor: InlineNodeTitleAnchor) {
    const hostRect = host.getBoundingClientRect();
    const viewport = window.visualViewport;
    const inset = 6;
    const left = Math.max(hostRect.left, anchor.canvas.left, viewport?.offsetLeft ?? 0) + inset;
    const right = Math.min(hostRect.right, anchor.canvas.right, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) - inset;
    const top = Math.max(hostRect.top, anchor.canvas.top, viewport?.offsetTop ?? 0) + inset;
    const bottom = Math.min(hostRect.bottom, anchor.canvas.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)) - inset;
    if (right - left < 72 || bottom - top < 28) return false;
    const height = Math.min(bottom - top, Math.max(anchor.height, anchor.fontSize * 1.12));
    const width = Math.min(520, right - left, anchor.keepWidth ? anchor.width
      : Math.max(64, anchor.width + 8, input.value.length * anchor.fontSize + 8));
    const start = anchor.startAligned ? anchor.x : anchor.x + (anchor.width - width) / 2;
    input.style.width = `${Math.round(width)}px`;
    input.style.height = `${Math.round(height)}px`;
    input.style.left = `${Math.round(Math.max(left, Math.min(start, right - width)) - hostRect.left)}px`;
    input.style.top = `${Math.round(Math.max(top, Math.min(anchor.y + (anchor.height - height) / 2, bottom - height)) - hostRect.top)}px`;
    input.style.textAlign = anchor.startAligned ? 'left' : 'center';
    input.style.fontSize = `${anchor.fontSize}px`;
    input.style.fontWeight = anchor.fontWeight ?? 'normal';
    input.style.color = anchor.color ?? '';
    input.style.lineHeight = `${height}px`;
    return true;
  }

  function followTitle() {
    const current = session;
    const anchor = current?.anchor();
    if (!anchor) {
      finish(false);
      return;
    }
    // The visual viewport can briefly have no usable height during rotation.
    // Keep the focused input and its draft while its geometry settles.
    if (position(anchor) && host.classList.contains('is-mobile-keyboard-open')
      && document.documentElement.classList.contains('has-mobile-toolbar') && document.activeElement === input) {
      const viewport = window.visualViewport;
      const geometry = [viewport?.width ?? innerWidth, viewport?.height ?? innerHeight,
        viewport?.offsetLeft ?? 0, viewport?.offsetTop ?? 0].join(':');
      if (keyboardGeometry !== geometry) {
        keyboardGeometry = geometry;
        current?.revealOnKeyboard?.(input, anchor);
      }
    } else keyboardGeometry = '';
    frame = requestAnimationFrame(followTitle);
  }

  function revealPointerCaret(offset: number) {
    const width = input.clientWidth;
    if (!width || input.scrollWidth <= width) return;
    nameMeasure ??= document.createElement('canvas').getContext('2d');
    if (!nameMeasure) return;
    const style = getComputedStyle(input);
    nameMeasure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const x = nameMeasure.measureText(input.value.slice(0, offset)).width;
    if (x < input.scrollLeft || x > input.scrollLeft + width - 4) input.scrollLeft = Math.max(0, x - width / 2);
  }

  function begin(next: InlineNodeTitleSession) {
    finish(true);
    const anchor = next.anchor();
    if (!anchor) return false;
    input.value = next.label;
    initialValue = input.value;
    input.style.fontFamily = next.fontFamily;
    if (!position(anchor)) {
      next.restoreTitle();
      return false;
    }
    session = next;
    input.hidden = false;
    input.focus({ preventScroll: true });
    if (next.selectContents) input.select();
    else {
      const at = next.caretOffset === undefined ? input.value.length
        : next.label.slice(0, next.caretOffset).replace(/[\r\n]/g, '').length;
      input.setSelectionRange(at, at);
      if (next.caretOffset !== undefined) revealPointerCaret(at);
    }
    frame = requestAnimationFrame(followTitle);
    return true;
  }

  input.addEventListener('blur', () => finish(true));
  input.addEventListener('keydown', (event) => {
    if (ime.usesKey(event)) return;
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === 'Enter');
  });

  return { begin, isActive: () => session !== null };
}
