import { createWordSeaCurrent, openWaterVelocity, traceWordSeaCurrent, type CurrentPoint } from './word-sea-current';
import { wordSeaTile, wordSeaTileBounds, type WordSeaView } from './word-sea-motion';
import { WORD_SEA_WORDS } from './word-sea-vocabulary';
import { closeContextMenu } from './ui-contextmenu';

const ENABLED_KEY = 'fg-workbench-word-sea';

interface FloatingWord extends CurrentPoint {
  anchor: CurrentPoint;
  text: string;
  starts: number;
  duration: number;
  column: number;
  row: number;
}

interface CurrentTrace {
  paths: CurrentPoint[][];
  born: number;
  duration: number;
  accent: boolean;
  dashed: boolean;
}

export function createWorkbenchWordSea(gallery: HTMLElement,
  openWordMenu: (word: string, point: CurrentPoint, release: () => void) => void) {
  const viewport = gallery.querySelector<HTMLElement>('.ns-gallery-viewport')!;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.className = 'ns-gallery-word-sea';
  canvas.setAttribute('aria-hidden', 'true');
  gallery.prepend(canvas);

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const water = createWordSeaCurrent([], 1);
  const words = new Map<string, FloatingWord>();
  let hits: { word: FloatingWord; alpha: number }[] = [];
  let held: FloatingWord | undefined, released: FloatingWord | undefined;
  let wordMenuOwner: symbol | undefined;
  let drag: { id: number; offset: CurrentPoint; origin: CurrentPoint; moved: boolean } | undefined;
  let ignoreChordMenu = false;
  let touchHold: ReturnType<typeof setTimeout> | undefined;
  let touchMenuReady = false;
  let claimedTouch = false;
  let traces: CurrentTrace[] = [];
  let nextTrace = 0;
  let visible = false, enabled = true;
  try { enabled = localStorage.getItem(ENABLED_KEY) !== 'off'; } catch { /* preferences may be unavailable */ }
  canvas.hidden = !enabled || !context;
  let frame = 0, lastPaint = 0, paletteAt = 0;
  let paintedScrollLeft = 0;
  let releaseWake: ReturnType<typeof setTimeout> | undefined;
  let dragPaintPending = false;
  let ink = '#514a3e', accent = '#a44d35', font = 'system-ui';

  function requestPaint() {
    if (frame || !context || !enabled || !visible || document.hidden) return;
    frame = requestAnimationFrame(paint);
  }

  function updatePalette(now: number) {
    if (now < paletteAt) return;
    const style = getComputedStyle(gallery);
    const color = style.color;
    ink = color || ink;
    accent = style.getPropertyValue('--fg-accent').trim() || ink;
    font = style.getPropertyValue('--fg-font-family').trim() || style.fontFamily;
    paletteAt = now + 900;
  }

  function paintWords(ctx: CanvasRenderingContext2D, view: WordSeaView, now: number, elapsed: number, still: boolean) {
    const bounds = wordSeaTileBounds(view, 1);
    if (!bounds) return;
    if (released && now >= released.starts + released.duration) released = undefined;
    for (const [key, word] of words) {
      if (word.column < bounds.left || word.column > bounds.right || word.row < bounds.top || word.row > bounds.bottom) words.delete(key);
    }
    ctx.fillStyle = ink;
    ctx.font = `11px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    hits = [];
    const draw = (word: FloatingWord, opacity: number) => {
      ctx.globalAlpha = opacity;
      ctx.fillText(word.text, word.x, word.y);
      ctx.globalAlpha *= 1.28;
      ctx.beginPath();
      ctx.arc(word.x, word.y - 11, 1.3, 0, Math.PI * 2);
      ctx.fill();
      if (opacity > .09) hits.push({ word, alpha: opacity });
    };
    const follow = (word: FloatingWord) => {
      if (still) {
        word.x = word.anchor.x;
        word.y = word.anchor.y;
      } else {
        const drift = water.sample(word, now, (word.anchor.x - word.x) * .24, (word.anchor.y - word.y) * .24);
        word.x += drift.x * elapsed;
        word.y += drift.y * elapsed;
      }
    };
    for (let row = bounds.top; row <= bounds.bottom; row++) for (let column = bounds.left; column <= bounds.right; column++) {
      const key = `${column}:${row}`;
      let word = words.get(key);
      if ((held?.column === column && held.row === row) || (released?.column === column && released.row === row)) continue;
      if (!word || (!still && now >= word.starts + word.duration)) {
        const tile = wordSeaTile(0, column, row, 1);
        const duration = 12500 + (tile.index % 9500);
        const choice = (tile.index + (word ? Math.floor(now / 1000) : 0)) % WORD_SEA_WORDS.length;
        const starts = now - (word ? 0 : (.16 + .68 * (tile.index % 997) / 997) * duration);
        word = { column, row, anchor: tile, x: tile.x, y: tile.y, starts, duration, text: WORD_SEA_WORDS[choice].text };
        words.set(key, word);
      }
      follow(word);
      const age = (now - word.starts) / word.duration;
      const fade = still ? 1 : Math.max(0, Math.min(1, age * 5, (1 - age) * 5));
      draw(word, (.16 + (word.anchor.x % 71 + 71) % 71 / 650) * fade);
    }
    if (released) {
      const alpha = still ? .30 : .30 * Math.min(1, (released.starts + released.duration - now) / 1400);
      follow(released);
      draw(released, alpha);
    }
    if (held) draw(held, .76);
  }

  function paintTraces(ctx: CanvasRenderingContext2D, view: WordSeaView, now: number) {
    traces = traces.filter(trace => now - trace.born < trace.duration);
    nextTrace ||= now + 750;
    if (now >= nextTrace && traces.length < (view.width < 650 ? 2 : 3)) {
      const y = Math.random() < .65 ? 29 + Math.random() * 28 : view.height * (.14 + Math.random() * .73);
      const seed = { x: view.x + view.width * (.1 + Math.random() * .8), y };
      const steps = 13 + Math.floor(Math.random() * 12);
      const paths = [traceWordSeaCurrent(seed, water, now, steps, 5.5)];
      const style = Math.random();
      if (style < .34) {
        const tangent = openWaterVelocity(seed, now, 1);
        const length = Math.hypot(tangent.x, tangent.y);
        const offset = { x: seed.x - tangent.y * 7.5 / length, y: seed.y + tangent.x * 7.5 / length };
        paths.push(traceWordSeaCurrent(offset, water, now, steps - 4, 5.5));
      }
      traces.push({ paths, born: now, duration: 4650 + Math.random() * 2150, accent: style < .65, dashed: style > .8 });
      nextTrace = now + 1650 + Math.random() * 2350;
    }
    ctx.lineCap = 'round';
    for (const trace of traces) {
      const t = (now - trace.born) / trace.duration;
      const fade = Math.min(1, t / .28, (1 - t) / .34);
      ctx.strokeStyle = trace.accent ? accent : ink;
      for (const [lane, points] of trace.paths.entries()) for (let i = 1; i < points.length - 1; i++) {
        if (trace.dashed && i % 9 < 2) continue;
        const prev = points[i - 1], bend = points[i], next = points[i + 1];
        const taper = Math.sin(Math.PI * i / (points.length - 1)) ** .6;
        ctx.lineWidth = (lane ? .65 : 1.04) * (.42 + .58 * taper);
        ctx.globalAlpha = (lane ? .09 : .17) * taper * fade * fade * (3 - 2 * fade);
        ctx.beginPath();
        ctx.moveTo((prev.x + bend.x) / 2, (prev.y + bend.y) / 2);
        ctx.quadraticCurveTo(bend.x, bend.y, (bend.x + next.x) / 2, (bend.y + next.y) / 2);
        ctx.stroke();
      }
    }
  }

  function paint(now: number) {
    frame = 0;
    cancelReleaseWake();
    if (!context || !enabled || !visible || document.hidden) return;
    const still = reduceMotion.matches;
    const x = scrollLeft();
    if (!dragPaintPending && x === paintedScrollLeft && !still && lastPaint && now - lastPaint < 39) { requestPaint(); return; }
    dragPaintPending = false;
    const elapsed = lastPaint ? Math.min(.07, (now - lastPaint) / 1000) : 0;
    lastPaint = now;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const pxWidth = Math.max(1, Math.round(width * dpr)), pxHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pxWidth) canvas.width = pxWidth;
    if (canvas.height !== pxHeight) canvas.height = pxHeight;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    paintedScrollLeft = x;
    const view = { x, y: 0, width, height, zoom: 1 };
    updatePalette(now);
    context.save();
    context.translate(-x, 0);
    if (still) { traces = []; nextTrace = 0; }
    else paintTraces(context, view, now);
    paintWords(context, view, now, elapsed, still);
    context.restore();
    if (!still) requestPaint();
    else if (released) {
      const word = released;
      const delay = Math.max(0, Math.ceil(word.starts + word.duration - performance.now()));
      releaseWake = setTimeout(() => {
        if (released !== word) return;
        released = undefined;
        requestPaint();
      }, delay);
    }
  }

  function cancelReleaseWake() {
    clearTimeout(releaseWake);
    releaseWake = undefined;
  }

  function stop() {
    cancelAnimationFrame(frame);
    cancelReleaseWake();
    frame = lastPaint = nextTrace = 0;
    dragPaintPending = false;
    traces = [];
  }

  const scrollLeft = () => viewport.hidden ? 0 : viewport.scrollLeft;
  function pointOnWall({ clientX, clientY }: MouseEvent): CurrentPoint {
    const bounds = canvas.getBoundingClientRect();
    return { x: clientX - bounds.left + scrollLeft(), y: clientY - bounds.top };
  }

  function background(target: EventTarget | null): boolean {
    return target instanceof Element && gallery.contains(target) && !target.closest('.ns-home-exhibit > button');
  }

  function hitWord(point: CurrentPoint, touch: boolean): FloatingWord | undefined {
    if (!context) return;
    context.font = `11px ${font}`;
    const padding = touch ? 8 : 3;
    let best: typeof hits[number] | undefined;
    for (const hit of hits) {
      const { word, alpha } = hit;
      if (alpha <= (best?.alpha ?? 0)) continue;
      const dx = Math.abs(word.x - point.x);
      if ((Math.abs(word.y - point.y) <= 6 + padding && dx <= context.measureText(word.text).width / 2 + padding)
        || (Math.abs(word.y - 11 - point.y) <= 2 + padding && dx <= 2 + padding)) best = hit;
    }
    return best?.word;
  }

  function releaseWord() {
    if (!held) return;
    const now = performance.now();
    released = { ...held, anchor: { x: held.x, y: held.y }, starts: now, duration: 3800 };
    held = undefined;
    dragPaintPending = true;
    requestPaint();
  }

  function takeWord(word: FloatingWord) {
    if (held === word) return;
    const wasReleased = released === word;
    releaseWord();
    if (wasReleased && released === word) released = undefined;
    if (words.get(`${word.column}:${word.row}`) === word) words.delete(`${word.column}:${word.row}`);
    held = word;
  }

  function openMenu(at?: CurrentPoint): boolean {
    if (!held) return false;
    const bounds = canvas.getBoundingClientRect();
    const position = at ?? { x: bounds.left + held.x - scrollLeft(), y: bounds.top + held.y };
    if (!background(document.elementFromPoint(position.x, position.y))) return false;
    const word = held;
    const owner = wordMenuOwner = Symbol();
    openWordMenu(word.text, position, () => {
      if (wordMenuOwner !== owner) return;
      wordMenuOwner = undefined;
      if (held === word) releaseWord();
    });
    return true;
  }

  function clearHold() {
    clearTimeout(touchHold);
    touchHold = undefined;
    touchMenuReady = false;
  }

  function finishDrag() {
    const id = drag?.id;
    drag = undefined;
    clearHold();
    if (id !== undefined && gallery.hasPointerCapture(id)) gallery.releasePointerCapture(id);
  }

  gallery.addEventListener('pointerdown', event => {
    if (event.button === 2) ignoreChordMenu = false;
    if (!enabled || !visible || drag || event.button !== 0 || !background(event.target)) return;
    const point = pointOnWall(event);
    const word = hitWord(point, event.pointerType === 'touch');
    if (!word) return;
    closeContextMenu();
    takeWord(word);
    drag = { id: event.pointerId, origin: point, offset: { x: word.x - point.x, y: word.y - point.y }, moved: false };
    event.preventDefault();
    event.stopImmediatePropagation();
    gallery.setPointerCapture(event.pointerId);
    if (event.pointerType === 'touch' && event.isPrimary) {
      claimedTouch = true;
      touchHold = setTimeout(() => { if (drag?.id === event.pointerId && !drag.moved) touchMenuReady = true; }, 500);
    }
    dragPaintPending = true;
    requestPaint();
  }, { capture: true });
  function moveWord(event: PointerEvent) {
    if (!held || drag?.id !== event.pointerId) return;
    const point = pointOnWall(event);
    drag.moved ||= Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) >= 5;
    if (drag.moved) clearHold();
    const left = scrollLeft();
    held.x = Math.min(left + canvas.clientWidth - 10, Math.max(left + 10, point.x + drag.offset.x));
    held.y = Math.min(canvas.clientHeight - 10, Math.max(14, point.y + drag.offset.y));
    dragPaintPending = true;
    requestPaint();
  }
  gallery.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    event.stopImmediatePropagation();
    if (!(event.buttons & 1)) {
      ignoreChordMenu = Boolean(event.buttons & 2);
      finishDrag();
      releaseWord();
      return;
    }
    moveWord(event);
  }, { capture: true });
  gallery.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId || (event.buttons & 1)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const point = pointOnWall(event);
    const show = event.pointerType === 'touch' && touchMenuReady
      && Math.hypot(point.x - drag.origin.x, point.y - drag.origin.y) < 5;
    finishDrag();
    gallery.focus({ preventScroll: true });
    if (!show || !openMenu()) releaseWord();
  }, { capture: true });
  for (const name of ['pointercancel', 'lostpointercapture'] as const) gallery.addEventListener(name, event => {
    if (drag?.id === event.pointerId) { finishDrag(); releaseWord(); }
  }, { capture: true });
  window.addEventListener('blur', () => {
    ignoreChordMenu = false;
    if (!drag) return;
    claimedTouch = false;
    finishDrag();
    releaseWord();
  });
  gallery.addEventListener('touchend', event => {
    if (!claimedTouch) return;
    // The wheel can appear on pointerup, before the browser sends its touch click.
    if (event.cancelable) event.preventDefault();
    if (!event.touches.length) claimedTouch = false;
  }, { capture: true, passive: false });
  gallery.addEventListener('touchcancel', event => { if (!event.touches.length) claimedTouch = false; });
  gallery.addEventListener('contextmenu', event => {
    if (!enabled || !visible) return;
    if (!drag && !ignoreChordMenu) {
      if (!background(event.target)) return;
      const word = hitWord(pointOnWall(event), false);
      if (!word) return;
      takeWord(word);
      requestPaint();
      openMenu({ x: event.clientX, y: event.clientY });
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });
  gallery.addEventListener('keydown', event => {
    if (event.target !== gallery || event.isComposing || !enabled || !visible
      || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
    if (!held && released) takeWord(released);
    if (!openMenu()) { releaseWord(); return; }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });

  function setVisible(active: boolean) {
    visible = active;
    if (active) { paletteAt = 0; requestPaint(); }
    else { ignoreChordMenu = false; finishDrag(); releaseWord(); stop(); }
  }

  reduceMotion.addEventListener('change', requestPaint);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else requestPaint();
  });
  viewport.addEventListener('scroll', requestPaint, { passive: true });
  new ResizeObserver(requestPaint).observe(gallery);

  return {
    get enabled() { return enabled; },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(ENABLED_KEY, enabled ? 'on' : 'off'); } catch { /* use this session's choice */ }
      canvas.hidden = !enabled || !context;
      if (enabled) requestPaint();
      else { finishDrag(); releaseWord(); stop(); }
    },
    setVisible,
  };
}
