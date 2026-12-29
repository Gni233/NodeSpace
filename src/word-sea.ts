import './word-sea.css';
import { Container, Graphics, GraphicsContext, Text, TextStyle } from 'pixi.js';
import { bindContextMenuTrigger } from './context-menu-trigger';
import { pauseTouchViewportPan } from './canvas-gesture-state';
import { closeContextMenu, showActionWheel, type ContextMenuItem } from './ui-contextmenu';
import type { PixiLayers } from './pixi-app';
import { layoutWordSeaEdgeHints, wordSeaLanding, type WordSeaFrame } from './word-sea-edge-hints';
import { wordSeaBands, wordSeaTile, wordSeaTileBounds, type WordSeaView } from './word-sea-motion';
import { createWordSeaCurrent, openWaterVelocity, traceWordSeaCurrent, type WordSeaCurrent, type WordSeaReef } from './word-sea-current';
import { WORD_SEA_WORDS, type WordSeaEntry } from './word-sea-vocabulary';

interface Point { x: number; y: number }

export interface ParkedWordSeaEntry {
  entry: WordSeaEntry;
  position: Point;
}

const PARKED_LIMIT = 3;
const DOT_LIFT = 11.5;
const DOT_RADIUS = 1.45;

export interface WordSeaTarget extends Point {
  id: string;
  label: string;
  halfWidth: number;
  halfHeight: number;
}

export interface WordSeaScene {
  layers: PixiLayers;
  graph: object;
  ink: string;
  accent: string;
  fontFamily: string;
  local: readonly WordSeaEntry[];
  online: readonly WordSeaEntry[];
  parked: ParkedWordSeaEntry[];
  reefs: () => WordSeaReef[];
  markerFrame: (rect: DOMRect) => WordSeaFrame;
  recover: (world: Point, landing: Point, arrived: () => void) => (() => void) | undefined;
  active: () => boolean;
  interactive: () => boolean;
  occupied: (world: Point, alreadyHeld: boolean) => boolean;
  targetAt: (world: Point) => WordSeaTarget | undefined;
  targetById: (id: string) => WordSeaTarget | undefined;
  linkPlacement: (world: Point) => Point | undefined;
  keep: (entry: WordSeaEntry, world: Point, targetId?: string) => boolean;
  focusCanvas: () => void;
}

interface Slot {
  entry: WordSeaEntry;
  glyph: Text;
  dot: Graphics;
  anchor: Point;
  unit: number;
  index: number;
  born: number;
  duration: number;
  tile?: { level: number; x: number; y: number; key: string };
  linkTargetId?: string;
  replaceAt?: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function createWordSea(host: HTMLElement) {
  const createLayer = () => new Container({ label: 'word-sea', eventMode: 'none', interactiveChildren: false });
  let layer = createLayer();
  const createDots = () => new Container({ label: 'word-sea-dots', eventMode: 'none', interactiveChildren: false });
  let dots = createDots();
  const createCurrents = () => new Container({ label: 'word-sea-currents', eventMode: 'none', interactiveChildren: false });
  let currents = createCurrents();
  const dotShape = new GraphicsContext().circle(0, -DOT_LIFT, DOT_RADIUS).fill(0xffffff);
  const createGuide = () => new Graphics({ label: 'word-sea-link', eventMode: 'none', visible: false });
  let guide = createGuide();
  const style = new TextStyle({ fontSize: 11, letterSpacing: .25 });
  const markers = document.createElement('div');
  markers.className = 'ns-word-sea-markers';
  markers.setAttribute('role', 'group');
  markers.setAttribute('aria-label', '暂放的词');
  markers.hidden = true;
  host.append(markers);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = matchMedia('(any-pointer: coarse)');
  let scene: WordSeaScene | undefined;
  let attachedCanvas: HTMLCanvasElement | undefined;
  const fields = new Map<number, Map<string, Slot>>();
  const released = new Set<Slot>();
  const usedWords = new Map<string, number>();
  let held: { slot: Slot; position: Point; parked?: ParkedWordSeaEntry; targetId?: string; approach?: { from: Point; at: number } } | undefined;
  let drag: { id: number; start: Point; screen: Point; offset: Point; moved: boolean } | undefined;
  let resumeTouchViewport: (() => void) | undefined;
  let touchMenuReady = false;
  let wordWheel: HTMLElement | undefined;
  let touchHold: ReturnType<typeof setTimeout> | undefined;
  let rightPress: { id: number; point: Point } | undefined;
  let rightMenu: { point: Point; until: number } | undefined;
  let ignoreChordMenu = false;
  let frame = 0, lastPaint = 0;
  let releaseWake: ReturnType<typeof setTimeout> | undefined;
  let paintedView: WordSeaView | undefined;
  let waterField: WordSeaCurrent | undefined;
  let reefs: WordSeaReef[] = [];
  let sampleAt = 0, flowFrame = 0, nextTrace = 0;
  const traces: { line: Graphics; born: number; duration: number; accent: boolean }[] = [];
  let guidePath = '';
  const markerButtons = new Map<ParkedWordSeaEntry, HTMLButtonElement>();
  let recall: { cancel?: () => void } | undefined;

  function* fieldSlots() {
    for (const field of fields.values()) yield* field.values();
  }

  function untrackWord(text: string) {
    const count = usedWords.get(text) ?? 0;
    if (count > 1) usedWords.set(text, count - 1);
    else usedWords.delete(text);
  }

  function setWord(slot: Slot, entry: WordSeaEntry) {
    untrackWord(slot.entry.text);
    slot.entry = entry;
    usedWords.set(entry.text, (usedWords.get(entry.text) ?? 0) + 1);
    const text = Array.from(entry.text);
    slot.glyph.text = text.length > 14 ? `${text.slice(0, 13).join('')}…` : entry.text;
    slot.glyph.label = entry.url ? 'word-sea-online' : 'word-sea-word';
  }

  function makeSlot(anchor: Point, unit: number, index = 0): Slot {
    const glyph = new Text({ text: '', style, label: 'word-sea-word' });
    glyph.anchor.set(.5);
    glyph.position.copyFrom(anchor);
    glyph.scale.set(unit);
    layer.addChild(glyph);
    const dot = new Graphics({ context: dotShape, eventMode: 'none', tint: scene?.ink });
    dots.addChild(dot);
    return { entry: { text: '' }, glyph, dot, anchor, unit, index, born: 0, duration: 0 };
  }

  function dropSlot(slot: Slot) {
    untrackWord(slot.entry.text);
    if (!slot.glyph.destroyed) slot.glyph.destroy();
    if (!slot.dot.destroyed) slot.dot.destroy();
  }

  function alignDot({ glyph, dot }: Slot) {
    dot.position.copyFrom(glyph.position);
    dot.scale.copyFrom(glyph.scale);
    dot.alpha = Math.min(.55, glyph.alpha * 1.25);
  }

  function refill(slot: Slot, now: number, stagger = false) {
    if (!scene) return;
    const { index } = slot;
    const online = index % 6 === 0 && scene.online.length;
    const local = index % 4 === 1 && scene.local.length;
    const first = online ? scene.online : local ? scene.local : WORD_SEA_WORDS;
    const unused = (entry: WordSeaEntry) => (usedWords.get(entry.text) ?? 0) <= Number(entry.text === slot.entry.text)
      && !scene!.parked.some(word => word.entry.text === entry.text);
    const available = first.filter(unused);
    const fallback = available.length ? available : WORD_SEA_WORDS.filter(unused);
    const choices = fallback.length ? fallback : WORD_SEA_WORDS;
    setWord(slot, choices[Math.floor(Math.random() * choices.length)]);
    slot.duration = 11000 + Math.random() * 11000;
    slot.born = stagger ? now - (.14 + Math.random() * .72) * slot.duration : now;
    slot.glyph.position.copyFrom(slot.anchor);
    slot.replaceAt = undefined;
  }

  function syncMarkerButtons() {
    const parked = scene?.parked ?? [];
    for (const [word, button] of markerButtons) {
      if (parked.includes(word)) continue;
      button.remove();
      markerButtons.delete(word);
    }
    for (const word of parked) {
      if (markerButtons.has(word)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ns-word-sea-marker';
      button.setAttribute('aria-label', `取回暂放的「${word.entry.text}」`);
      const label = document.createElement('span');
      label.textContent = word.entry.text;
      button.appendChild(label);
      button.hidden = true;
      button.onclick = () => activateMarker(word, button);
      bindContextMenuTrigger(button, () => activateMarker(word, button, true), { touch: true });
      button.onkeydown = event => {
        if (event.isComposing || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        if (!event.repeat) button.click();
      };
      markers.appendChild(button);
      markerButtons.set(word, button);
    }
    markers.hidden = !parked.length;
  }

  function placeMarkers(rect: DOMRect, width: number, height: number, interactive: boolean) {
    if (!rect.width || !rect.height) { markers.hidden = true; return; }
    const current = scene!;
    const viewport = current.layers.viewport;
    markers.style.width = `${rect.width}px`;
    markers.style.height = `${rect.height}px`;
    markers.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
    let anyVisible = false;
    const outside: { word: ParkedWordSeaEntry; button: HTMLButtonElement; x: number; y: number }[] = [];
    for (const [word, button] of markerButtons) {
      const { x, y } = viewport.toScreen(word.position.x, word.position.y);
      button.hidden = word === held?.parked;
      if (button.hidden) continue;
      anyVisible = true;
      button.disabled = !interactive || !!drag;
      const localX = x * rect.width / width, localY = y * rect.height / height;
      if (x < 0 || x >= width || y < 0 || y >= height) {
        outside.push({ word, button, x: localX, y: localY });
      } else {
        if (button.dataset.edge) {
          delete button.dataset.edge;
          button.style.maxWidth = '';
          button.setAttribute('aria-label', `取回暂放的「${word.entry.text}」`);
        }
        positionMarker(button, localX, localY);
      }
    }
    if (outside.length) for (const hint of layoutWordSeaEdgeHints(outside, current.markerFrame(rect), coarsePointer.matches ? 44 : 28)) {
      const { word, button } = outside[hint.index];
      if (button.dataset.edge !== hint.edge) {
        button.dataset.edge = hint.edge;
        button.setAttribute('aria-label', `找回视野外的「${word.entry.text}」`);
      }
      button.style.maxWidth = `${hint.width.toFixed(1)}px`;
      if (hint.edge === 'left') positionMarker(button, hint.x - hint.width / 2, hint.y, '0%');
      else if (hint.edge === 'right') positionMarker(button, hint.x + hint.width / 2, hint.y, '-100%');
      else positionMarker(button, hint.x, hint.y);
    }
    markers.hidden = !anyVisible;
  }

  function positionMarker(button: HTMLButtonElement, x: number, y: number, align = '-50%') {
    const transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${align}, -50%)`;
    if (button.style.transform !== transform) button.style.transform = transform;
  }

  function parkedAt({ clientX, clientY, pointerType }: PointerEvent): ParkedWordSeaEntry | undefined {
    if (markers.hidden) return;
    const padding = pointerType === 'touch' ? 12 : 2;
    for (const [word, button] of markerButtons) {
      if (button.hidden || button.disabled || button.dataset.edge) continue;
      const rect = button.getBoundingClientRect();
      if (clientX >= rect.left - padding && clientX <= rect.right + padding
        && clientY >= rect.top - padding && clientY <= rect.bottom + padding) return word;
    }
  }

  function nearTarget(target: WordSeaTarget, from: Point, glyph: Text): Point | undefined {
    const { viewport } = scene!.layers;
    const anchor = viewport.toScreen(target.x, target.y);
    const wordWidth = glyph.width * viewport.scale.x / 2;
    const bodyWidth = target.halfWidth * viewport.scale.x;
    const bodyHeight = target.halfHeight * viewport.scale.y;
    const dx = bodyWidth + wordWidth + 32;
    const candidates = [
      { x: anchor.x - dx, y: anchor.y }, { x: anchor.x + dx, y: anchor.y },
      { x: anchor.x, y: anchor.y - bodyHeight - 37 }, { x: anchor.x, y: anchor.y + bodyHeight + 55 },
    ];
    const distance = (point: Point) => (point.x - from.x) ** 2 + (point.y - from.y) ** 2;
    candidates.sort((a, b) => distance(a) - distance(b));
    for (const { x, y } of candidates) {
      const position = scene!.linkPlacement(viewport.toWorld(x, y));
      if (!position) continue;
      const point = viewport.toScreen(position.x, position.y);
      const gapX = Math.abs(point.x - anchor.x) - bodyWidth - wordWidth;
      const gapY = Math.abs(point.y - anchor.y) - bodyHeight - 8;
      if ((gapX >= 10 || gapY >= 14) && point.x >= wordWidth + 8 && point.x <= viewport.screenWidth - wordWidth - 8
        && point.y >= 36 && point.y <= viewport.screenHeight - 36) return position;
    }
  }

  function paintGuide(point: Point, target: WordSeaTarget, glyph: Text) {
    const { viewport } = scene!.layers;
    const end = viewport.toScreen(target.x, target.y);
    const dx = end.x - point.x, dy = end.y - point.y;
    const distance = Math.hypot(dx, dy);
    if (!Number.isFinite(distance) || distance === 0) { guide.visible = false; return; }
    const ux = dx / distance, uy = dy / distance;
    const startInset = Math.min((glyph.width * viewport.scale.x / 2 + 4) / Math.abs(ux), 9 / Math.abs(uy));
    const endInset = Math.min(target.halfWidth * viewport.scale.x / Math.abs(ux), target.halfHeight * viewport.scale.y / Math.abs(uy)) + 3;
    if (distance <= startInset + endInset) { guide.visible = false; return; }
    guide.position.copyFrom(viewport.toWorld(0, 0));
    guide.scale.set(1 / viewport.scale.x, 1 / viewport.scale.y);
    guide.visible = true;
    const x1 = point.x + ux * startInset, y1 = point.y + uy * startInset;
    const x2 = end.x - ux * endInset, y2 = end.y - uy * endInset;
    const path = `${x1}:${y1}:${x2}:${y2}:${scene!.accent}`;
    if (path !== guidePath) {
      guidePath = path;
      guide.clear().moveTo(x1, y1).lineTo(x2, y2).stroke({ color: scene!.accent, width: 1.15, alpha: .58, cap: 'round' });
    }
  }

  function alignToViewport() {
    if (!scene || !attachedCanvas) return;
    const { viewport } = scene.layers;
    const width = viewport.screenWidth, height = viewport.screenHeight;
    const now = performance.now();
    if (reducedMotion.matches && paintedView) {
      const origin = viewport.toWorld(0, 0);
      if (paintedView.x !== origin.x || paintedView.y !== origin.y || paintedView.zoom !== viewport.scale.x
        || paintedView.width !== width || paintedView.height !== height) start();
    }
    if (!layer.visible || (!held && !markerButtons.size)) { guide.visible = false; return; }
    const interactive = scene.interactive();
    const rect = attachedCanvas.getBoundingClientRect();
    if (markerButtons.size) placeMarkers(rect, width, height, interactive);
    if (!held) { guide.visible = false; return; }
    const { glyph } = held.slot;
    if (drag && !held.targetId) held.position = viewport.toWorld(drag.screen.x, drag.screen.y);
    let { x, y } = held.position;
    if (held.approach) {
      const t = reducedMotion.matches ? 1 : clamp((now - held.approach.at) / 105, 0, 1);
      const remaining = (1 - t) ** 2;
      x += (held.approach.from.x - x) * remaining;
      y += (held.approach.from.y - y) * remaining;
      if (t === 1) held.approach = undefined;
    }
    const point = viewport.toScreen(x, y);
    glyph.position.set(x, y);
    glyph.scale.set(1 / viewport.scale.x);
    alignDot(held.slot);
    const target = held.targetId && (interactive || wordWheel?.isConnected) ? scene.targetById(held.targetId) : undefined;
    if (target) paintGuide(point, target, glyph);
    else guide.visible = false;
  }

  function paintSlot(slot: Slot, now: number, alpha: number, elapsed: number) {
    const { anchor, glyph } = slot;
    if (waterField) {
      const { x, y } = glyph.position;
      const flow = waterField.sample({ x, y }, now, (anchor.x - x) * .19, (anchor.y - y) * .19);
      glyph.position.set(x + flow.x * elapsed, y + flow.y * elapsed);
      glyph.alpha = alpha * flow.clarity;
    } else {
      glyph.position.copyFrom(anchor);
      glyph.alpha = alpha;
    }
    alignDot(slot);
  }

  function clearCurrents() {
    for (const { line } of traces) if (!line.destroyed) line.destroy();
    traces.length = 0;
    nextTrace = sampleAt = flowFrame = 0;
    waterField = undefined;
    reefs = [];
  }

  function strokeCurrent(line: Graphics, points: readonly Point[], unit: number, width: number, alpha: number, segmented: boolean) {
    for (let i = 1; i < points.length - 1; i++) {
      if (segmented && (i % 9 === 0 || i % 9 === 1)) continue;
      const before = points[i - 1], bend = points[i], after = points[i + 1];
      const taper = Math.sin(Math.PI * i / (points.length - 1)) ** .65;
      line.moveTo((before.x + bend.x) / 2, (before.y + bend.y) / 2)
        .quadraticCurveTo(bend.x, bend.y, (bend.x + after.x) / 2, (bend.y + after.y) / 2)
        .stroke({ color: 0xffffff, width: unit * width * (.48 + .52 * taper), alpha: alpha * taper, cap: 'round' });
    }
  }

  function paintCurrents(view: WordSeaView, now: number) {
    const { zoom, width, height } = view;
    const unit = 1 / zoom;
    if (!waterField || now >= sampleAt) {
      reefs = scene!.reefs();
      waterField = createWordSeaCurrent(reefs, unit);
      sampleAt = now + 185;
    }
    for (let i = traces.length - 1; i >= 0; i--) {
      const { line, born, duration, accent } = traces[i];
      const age = (now - born) / duration;
      if (age >= 1) { line.destroy(); traces.splice(i, 1); continue; }
      const fade = Math.min(1, age / .28, (1 - age) / .34);
      line.alpha = .24 * fade * fade * (3 - 2 * fade);
      line.tint = accent ? scene!.accent : scene!.ink;
    }

    nextTrace ||= now + 760 + Math.random() * 510;
    const limit = clamp(Math.round(width * height / 335000), 1, 4);
    if (now < nextTrace || traces.length >= limit) return;
    nextTrace = now + 1350 + Math.random() * 2650;
    const style = Math.random(), pair = style < .29, segmented = style > .80;
    const available = reefs.filter(reef => {
      const sx = (reef.x - view.x) * zoom, sy = (reef.y - view.y) * zoom;
      return reef.radius * zoom < 85 && sx > width * .16 && sx < width * .84 && sy > height * .16 && sy < height * .84;
    });
    const reef = Math.random() < .58 ? available[Math.floor(Math.random() * available.length)] : undefined;
    let seed: Point = reef ?? { x: view.x + width * (.10 + Math.random() * .80) * unit, y: view.y + height * (.10 + Math.random() * .80) * unit };
    const heading = openWaterVelocity(seed, now, unit);
    const speed = Math.hypot(heading.x, heading.y);
    const side = Math.random() < .5 ? -1 : 1;
    const nx = -heading.y / speed * side, ny = heading.x / speed * side;
    if (reef) {
      const distance = reef.radius + (16 + Math.random() * 18) * unit;
      seed = { x: reef.x + nx * distance, y: reef.y + ny * distance };
    }
    const steps = (segmented ? 10 : 14) + Math.floor(Math.random() * 10);
    const spacing = 5.2 * unit;
    const points = traceWordSeaCurrent(seed, waterField, now, steps, spacing);
    if (points.length < 10) return;
    const line = new Graphics({ eventMode: 'none', alpha: 0 });
    strokeCurrent(line, points, unit, segmented ? .68 : 1.02, .65, segmented);
    if (pair) {
      const nearby = { x: seed.x + nx * 7.5 * unit, y: seed.y + ny * 7.5 * unit };
      strokeCurrent(line, traceWordSeaCurrent(nearby, waterField, now, Math.max(7, steps - 4), spacing), unit, .65, .45, false);
    }
    currents.addChild(line);
    traces.push({ line, born: now, duration: 4350 + Math.random() * 3150, accent: Math.random() < .46 });
  }

  function paint(now: number) {
    cancelReleaseWake();
    if (!scene) return;
    const { app, viewport } = scene.layers;
    const width = viewport.screenWidth, height = viewport.screenHeight;
    const zoom = viewport.scale.x;
    const visible = !document.hidden && scene.active() && attachedCanvas?.isConnected && width > 0 && height > 0
      && Number.isFinite(zoom) && zoom > 0;
    if (!visible) {
      cancelRecall();
      closeWordWheel();
      markers.hidden = true;
      if (!layer.destroyed && layer.visible) {
        layer.visible = false;
        dots.visible = false;
        currents.visible = false;
        guide.visible = false;
        if (attachedCanvas?.isConnected) app.render();
      }
      return;
    }
    layer.visible = true;
    dots.visible = true;
    const view = paintedView = { ...viewport.toWorld(0, 0), zoom, width, height };
    const bands = wordSeaBands(view);
    const paused = reducedMotion.matches;
    const elapsed = flowFrame ? clamp((now - flowFrame) / 1000, 0, .065) : 0;
    if (paused) clearCurrents();
    else { paintCurrents(view, now); flowFrame = now; }
    currents.visible = !paused;
    for (const [level, field] of fields) {
      if (bands.some(band => band.level === level)) continue;
      for (const slot of field.values()) dropSlot(slot);
      fields.delete(level);
    }
    for (const { level, unit, glyphUnit, alpha } of bands) {
      const bounds = wordSeaTileBounds(view, unit);
      let field = fields.get(level);
      if (!field) fields.set(level, field = new Map());
      for (const [key, slot] of field) {
        const tile = slot.tile!;
        if (bounds && tile.x >= bounds.left && tile.x <= bounds.right && tile.y >= bounds.top && tile.y <= bounds.bottom) continue;
        field.delete(key);
        dropSlot(slot);
      }
      if (bounds) for (let y = bounds.top; y <= bounds.bottom; y++) for (let x = bounds.left; x <= bounds.right; x++) {
        const key = `${x}:${y}`;
        let slot = field.get(key);
        if (!slot) {
          const tile = wordSeaTile(level, x, y, unit);
          slot = makeSlot(tile, glyphUnit, tile.index);
          slot.tile = { level, x, y, key };
          refill(slot, now, true);
          field.set(key, slot);
        }
        if (slot.unit !== glyphUnit) {
          slot.unit = glyphUnit;
          slot.glyph.scale.set(glyphUnit);
        }
        if ((slot.replaceAt !== undefined && (paused || now >= slot.replaceAt))
          || (!paused && now - slot.born >= slot.duration)) refill(slot, now, paused);
        const t = paused ? .48 : clamp((now - slot.born) / slot.duration, 0, 1);
        const replacementFade = slot.replaceAt === undefined ? 1 : clamp((slot.replaceAt - now) / 500, 0, 1);
        paintSlot(slot, now, alpha * (.26 + (slot.index % 101) * .0015) * Math.min(1, t * 5, (1 - t) * 5, replacementFade), elapsed);
      }
    }
    for (const slot of released) {
      const remaining = 1 - (now - slot.born) / slot.duration;
      if (remaining <= 0) { released.delete(slot); dropSlot(slot); continue; }
      paintSlot(slot, now, paused ? .4 : .4 * Math.min(1, remaining * 2.5), elapsed);
    }
    if (held) held.slot.glyph.alpha = .94;
    app.render();
    if (paused) scheduleReleaseWake();
  }

  function cancelReleaseWake() {
    if (releaseWake === undefined) return;
    clearTimeout(releaseWake);
    releaseWake = undefined;
  }

  function scheduleReleaseWake() {
    cancelReleaseWake();
    if (!released.size || !reducedMotion.matches || document.hidden || !scene?.active()) return;
    let deadline = Infinity;
    for (const slot of released) deadline = Math.min(deadline, slot.born + slot.duration);
    const delay = Math.max(0, Math.ceil(deadline - performance.now()));
    releaseWake = setTimeout(() => {
      releaseWake = undefined;
      if (!frame && reducedMotion.matches && !document.hidden && scene?.active()) paint(performance.now());
    }, delay);
  }

  function tick(now: number) {
    frame = 0;
    if (!scene || document.hidden) return;
    if (reducedMotion.matches || now - lastPaint >= 32) { lastPaint = now; paint(now); }
    else if (held?.approach) scene.layers.app.render();
    if (scene && !reducedMotion.matches) start();
  }

  function start() {
    if (!frame && scene && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function pointer(event: PointerEvent): Point {
    const { viewport } = scene!.layers;
    const rect = attachedCanvas!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * viewport.screenWidth / rect.width,
      y: (event.clientY - rect.top) * viewport.screenHeight / rect.height };
  }

  function clearTouchHold() {
    clearTimeout(touchHold);
    touchHold = undefined;
    touchMenuReady = false;
  }

  function closeWordWheel() {
    if (wordWheel?.isConnected) closeContextMenu();
    wordWheel = undefined;
  }

  function finishDrag() {
    const pointerId = drag?.id;
    drag = undefined;
    clearTouchHold();
    if (pointerId !== undefined && attachedCanvas?.hasPointerCapture?.(pointerId)) attachedCanvas.releasePointerCapture(pointerId);
    resumeTouchViewport?.();
    resumeTouchViewport = undefined;
  }

  function letGo(focus = false, disposition: 'return' | 'release' | 'keep' = 'return') {
    if (!held || !scene) return;
    const { slot, parked } = held;
    const now = performance.now();
    if (parked && disposition !== 'return') {
      const index = scene.parked.indexOf(parked);
      if (index >= 0) scene.parked.splice(index, 1);
      syncMarkerButtons();
    }
    if (disposition === 'keep' || (parked && disposition === 'return')) dropSlot(slot);
    else {
      slot.anchor = { ...held.position };
      slot.linkTargetId = disposition === 'release' ? held.targetId : undefined;
      slot.glyph.position.copyFrom(slot.anchor);
      slot.unit = 1 / scene.layers.viewport.scale.x;
      slot.glyph.scale.set(slot.unit);
      slot.born = now;
      slot.duration = 4200;
      released.add(slot);
    }
    held = undefined;
    guide.visible = false;
    finishDrag();
    if (focus) scene.focusCanvas();
    paint(now);
  }

  function takeParked(word: ParkedWordSeaEntry): boolean {
    if (!scene?.interactive() || !scene.parked.includes(word) || drag || held?.parked === word) return false;
    letGo();
    const slot = makeSlot(word.position, 1 / scene.layers.viewport.scale.x);
    setWord(slot, word.entry);
    held = { slot, position: word.position, parked: word };
    return true;
  }

  function cancelRecall() {
    const pending = recall;
    recall = undefined;
    pending?.cancel?.();
  }

  function activateMarker(word: ParkedWordSeaEntry, button: HTMLButtonElement, showActions = false) {
    if (!scene?.interactive() || !attachedCanvas || drag || button.hidden) return;
    cancelRecall();
    const take = () => {
      if (!takeParked(word)) return;
      paint(performance.now());
      if (!showActions || !showWordActions()) letGo(true, 'release');
    };
    if (!button.dataset.edge) { take(); return; }

    const { viewport } = scene.layers;
    const rect = attachedCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const sx = viewport.screenWidth / rect.width, sy = viewport.screenHeight / rect.height;
    const point = viewport.toScreen(word.position.x, word.position.y);
    const landing = wordSeaLanding({ x: point.x / sx, y: point.y / sy }, scene.markerFrame(rect));
    letGo();
    const pending: NonNullable<typeof recall> = {};
    recall = pending;
    pending.cancel = scene.recover(word.position, { x: landing.x * sx, y: landing.y * sy }, () => {
      if (recall !== pending) return;
      recall = undefined;
      take();
    });
  }

  function park() {
    if (!scene?.interactive() || !held || drag) return;
    let word = held.parked;
    if (!word) {
      if (scene.parked.length >= PARKED_LIMIT) return;
      word = { entry: held.slot.entry, position: held.position };
      scene.parked.push(word);
      held.parked = word;
    }
    word.position = held.position;
    syncMarkerButtons();
    letGo(true);
  }

  function keep() {
    if (!scene || !held || !scene.interactive()) return;
    const slot = held.slot;
    let position = held.position;
    if (held.targetId) {
      const target = scene.targetById(held.targetId);
      if (!target) {
        held.targetId = undefined;
        paint(performance.now());
        return;
      }
      if (!scene.linkPlacement(position)) {
        const { viewport } = scene.layers;
        const next = nearTarget(target, viewport.toScreen(position.x, position.y), slot.glyph);
        if (!next) return;
        position = next;
      }
    }
    if (!scene.keep(slot.entry, position, held.targetId)) return;
    letGo(true, 'keep');
  }
  function slotAt(world: Point, touch: boolean): Slot | undefined {
    const zoom = scene!.layers.viewport.scale.x;
    const padding = (touch ? 9 : 4) / zoom;
    const hit = ({ glyph }: Slot) => {
      if (glyph.alpha <= .14) return false;
      const dx = Math.abs(glyph.x - world.x);
      return (Math.abs(glyph.y - world.y) <= glyph.height / 2 + padding && dx <= glyph.width / 2 + padding)
        || (dx <= DOT_RADIUS * glyph.scale.x + padding
          && Math.abs(glyph.y - DOT_LIFT * glyph.scale.y - world.y) <= DOT_RADIUS * glyph.scale.y + padding);
    };
    if (held && hit(held.slot)) return held.slot;
    let best: Slot | undefined;
    for (const items of [released, fieldSlots()]) for (const slot of items) {
      if (slot.glyph.alpha <= (best?.glyph.alpha ?? 0) || !hit(slot)) continue;
      best = slot;
    }
    return best;
  }

  function takeSlot(slot: Slot, fromMenu = false) {
    if (held?.slot === slot) return;
    const position = { x: slot.glyph.x, y: slot.glyph.y };
    if (released.delete(slot)) scheduleReleaseWake();
    if (slot.tile) fields.get(slot.tile.level)?.delete(slot.tile.key);
    slot.tile = undefined;
    letGo();
    const targetId = fromMenu && slot.linkTargetId && scene?.targetById(slot.linkTargetId) ? slot.linkTargetId : undefined;
    held = { slot, position, targetId };
  }

  function consume(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function showWordActions(): boolean {
    if (!scene?.interactive() || !held || !attachedCanvas) return false;
    const word = held;
    const { viewport } = scene.layers;
    const position = viewport.toScreen(held.position.x, held.position.y);
    if (position.x < 0 || position.x >= viewport.screenWidth || position.y < 0 || position.y >= viewport.screenHeight) return false;
    const rect = attachedCanvas.getBoundingClientRect();
    const bounds = host.getBoundingClientRect();
    const { text, url } = held.slot.entry;
    const target = held.targetId && scene.targetById(held.targetId);
    const full = !held.parked && scene.parked.length >= PARKED_LIMIT;
    const items: ContextMenuItem[] = [
      { id: 'word-keep', icon: target ? 'link' : 'child', label: target ? '连线并保留' : '保留', action: keep },
      { id: 'word-release', icon: 'back', label: '放开', action: () => letGo(true, 'release') },
      { id: 'word-park', icon: 'pin', label: full ? '暂放已满' : '暂放', disabled: full, action: park },
    ];
    if (url) items.push({
      id: 'word-source', icon: 'open', label: '来源', action: () => {
        const external = (window as Window & { electronAPI?: { openExternal?: (url: string) => void } }).electronAPI?.openExternal;
        if (external) external(url);
        else window.open(url, '_blank', 'noopener,noreferrer');
      },
    });
    const x = rect.left - bounds.left + position.x * rect.width / viewport.screenWidth;
    const y = rect.top - bounds.top + position.y * rect.height / viewport.screenHeight;
    showActionWheel(host, x, y, items, {
      label: `词点操作 · ${text}`, scope: '词点操作', clearSelection: false,
      returnFocus: () => attachedCanvas?.closest<HTMLElement>('[data-pane-index]'),
      onDismiss: () => {
        wordWheel = undefined;
        if (held === word) letGo();
      },
    });
    wordWheel = host.querySelector<HTMLElement>('[data-menu="context"][aria-label^="词点操作 ·"]') ?? undefined;
    return Boolean(wordWheel);
  }

  window.addEventListener('pointerdown', event => {
    cancelRecall();
    if (wordWheel?.contains(event.target as Node)) return;
    if (event.button === 2 && event.target === attachedCanvas) closeWordWheel();
    if (event.button === 2) { rightPress = undefined; rightMenu = undefined; ignoreChordMenu = false; }
    if (!scene || !layer.visible || !scene.active() || event.target !== attachedCanvas || !scene.interactive()
      || (event.button !== 0 && event.button !== 2)) return;
    const touch = event.pointerType === 'touch';
    if (touch && !event.isPrimary) {
      if (resumeTouchViewport) releaseDrag(false);
      return;
    }
    if (drag) { if (event.button === 0) consume(event); return; }
    const point = pointer(event), viewport = scene.layers.viewport;
    const world = viewport.toWorld(point.x, point.y);
    const slot = slotAt(world, event.pointerType === 'touch');
    const word = slot === held?.slot && held ? undefined : parkedAt(event);
    if ((!slot && !word) || scene.occupied(world, Boolean(word || (slot && slot === held?.slot)))) return;
    if (word) { if (!takeParked(word)) return; }
    else if (slot) takeSlot(slot, event.button === 2);
    if (!held) return;
    if (touch) {
      event.preventDefault();
      resumeTouchViewport = pauseTouchViewportPan(viewport);
    } else consume(event);
    if (event.button === 2) {
      rightPress = { id: event.pointerId, point };
      rightMenu = { point, until: performance.now() + 650 };
      paint(performance.now());
      return;
    }
    const center = viewport.toScreen(held.position.x, held.position.y);
    drag = { id: event.pointerId, start: point, screen: center, moved: false, offset: { x: center.x - point.x, y: center.y - point.y } };
    scene.layers.app.canvas.setPointerCapture?.(event.pointerId);
    if (touch) {
      touchHold = setTimeout(() => {
        if (drag?.id !== event.pointerId || drag.moved) return;
        touchMenuReady = true;
      }, 500);
    }
    paint(performance.now());
  }, { capture: true, passive: false });

  window.addEventListener('contextmenu', event => {
    if (!scene || event.target !== attachedCanvas) return;
    const point = pointer(event as PointerEvent);
    if (drag || ignoreChordMenu
      || (rightMenu && performance.now() < rightMenu.until && Math.hypot(point.x - rightMenu.point.x, point.y - rightMenu.point.y) < 20)) consume(event);
  }, { capture: true });

  function moveWord(event: PointerEvent) {
    if (!scene || !held || !drag || !scene.interactive()) return;
    const point = pointer(event), { viewport } = scene.layers;
    drag.moved ||= Math.hypot(point.x - drag.start.x, point.y - drag.start.y) >= 5;
    if (drag.moved) clearTouchHold();
    if (!drag.moved && held.targetId) return;
    const target = drag.moved && document.elementFromPoint(event.clientX, event.clientY) === attachedCanvas
      ? scene.targetAt(viewport.toWorld(point.x, point.y)) : undefined;
    if (target) {
      if (held.targetId === target.id) return;
      const center = viewport.toScreen(held.slot.glyph.x, held.slot.glyph.y);
      const near = nearTarget(target, center, held.slot.glyph);
      if (near) {
        const landing = viewport.toScreen(near.x, near.y);
        const dx = center.x - landing.x, dy = center.y - landing.y;
        const fraction = Math.min(1, 54 / Math.max(1, Math.hypot(dx, dy)));
        held.approach = { from: viewport.toWorld(landing.x + dx * fraction, landing.y + dy * fraction), at: performance.now() };
        held.targetId = target.id;
        held.position = near;
        return;
      }
    }
    held.targetId = undefined;
    held.approach = undefined;
    const margin = Math.min(viewport.screenWidth / 3, held.slot.glyph.width * viewport.scale.x / 2 + 8);
    drag.screen = { x: clamp(point.x + drag.offset.x, margin, viewport.screenWidth - margin),
      y: clamp(point.y + drag.offset.y, 14, viewport.screenHeight - 14) };
    held.position = viewport.toWorld(drag.screen.x, drag.screen.y);
  }

  function releaseDrag(focus = true) {
    if (!held) return;
    // Continue from what was drawn, including when a word is moving around a node.
    held.position = { x: held.slot.glyph.x, y: held.slot.glyph.y };
    letGo(focus, 'release');
  }

  window.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    event.stopImmediatePropagation();
    // A mouse can report the first button's release as a move if another is down.
    if (!(event.buttons & 1)) {
      ignoreChordMenu = Boolean(event.buttons & 2);
      releaseDrag();
      return;
    }
    moveWord(event);
    paint(performance.now());
  }, { capture: true });

  window.addEventListener('pointerup', event => {
    if (rightPress?.id === event.pointerId && event.button === 2 && scene) {
      const point = pointer(event);
      const origin = rightPress.point;
      rightPress = undefined;
      rightMenu = { point, until: performance.now() + 450 };
      consume(event);
      if (Math.hypot(point.x - origin.x, point.y - origin.y) > 8 || !showWordActions()) letGo(true, 'release');
      return;
    }
    if (drag?.id !== event.pointerId || !held || !scene || (event.buttons & 1)) return;
    if (event.pointerType === 'touch') event.preventDefault();
    else consume(event);
    const point = pointer(event);
    const open = event.pointerType === 'touch' && touchMenuReady && !drag.moved
      && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < 5;
    if (open) {
      finishDrag();
      if (showWordActions()) { paint(performance.now()); return; }
    }
    releaseDrag();
  }, { capture: true });

  for (const type of ['pointercancel', 'lostpointercapture'] as const) window.addEventListener(type, event => {
    if (rightPress?.id === event.pointerId) { rightPress = undefined; letGo(); }
    if (drag?.id === event.pointerId) letGo();
  }, { capture: true });
  window.addEventListener('keydown', event => {
    if (recall && !event.isComposing) {
      cancelRecall();
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        scene?.focusCanvas();
        return;
      }
    }
    if (!scene?.interactive() || event.isComposing) return;
    const target = event.target;
    const onCanvas = target === attachedCanvas || (target instanceof HTMLElement && target.hasAttribute('data-pane-index')
      && attachedCanvas && target.contains(attachedCanvas));
    if (held && event.key === 'Escape' && (drag || onCanvas)) {
      consume(event);
      letGo(true);
    } else if (onCanvas && !drag
      && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      if (!held) {
        const recent = [...released].pop();
        if (recent) takeSlot(recent, true);
      }
      if (showWordActions()) consume(event);
      else letGo();
    }
  }, { capture: true });
  window.addEventListener('wheel', () => { cancelRecall(); closeWordWheel(); }, { capture: true, passive: true });
  window.addEventListener('blur', () => {
    cancelRecall();
    if (drag || rightPress) letGo();
    rightPress = undefined;
    rightMenu = undefined;
    ignoreChordMenu = false;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelReleaseWake(); cancelRecall(); }
    else if (scene) { paint(performance.now()); start(); }
  });
  reducedMotion.addEventListener('change', () => { if (scene) { paint(performance.now()); start(); } });

  return {
    sync(next?: WordSeaScene) {
      const prior = scene;
      const priorCanvas = attachedCanvas;
      const changed = next?.layers !== prior?.layers || next?.graph !== prior?.graph;
      if (changed) {
        cancelReleaseWake();
        cancelRecall();
        clearTouchHold();
        rightPress = undefined;
        rightMenu = undefined;
        ignoreChordMenu = false;
        closeWordWheel();
        if (held) dropSlot(held.slot);
        held = undefined;
        finishDrag();
        markers.hidden = true;
        paintedView = undefined;
        guide.visible = false;
        guide.removeFromParent();
        layer.removeFromParent();
        dots.removeFromParent();
        clearCurrents();
        currents.removeFromParent();
        for (const slot of fieldSlots()) dropSlot(slot);
        for (const slot of released) dropSlot(slot);
        fields.clear();
        released.clear();
        usedWords.clear();
        if (prior && priorCanvas?.isConnected) prior.layers.app.render();
      }
      scene = next;
      attachedCanvas = scene?.layers.app.canvas;
      if (changed || prior?.parked !== next?.parked) syncMarkerButtons();
      if (!scene) { if (frame) cancelAnimationFrame(frame); frame = 0; return; }
      if (prior?.ink !== scene.ink) {
        style.fill = scene.ink;
        for (const dot of dots.children) dot.tint = scene.ink;
      }
      if (prior?.fontFamily !== scene.fontFamily) style.fontFamily = scene.fontFamily;
      if (layer.destroyed) layer = createLayer();
      if (dots.destroyed) dots = createDots();
      if (currents.destroyed) currents = createCurrents();
      if (guide.destroyed) { guide = createGuide(); guidePath = ''; }
      if (!layer.parent) {
        const { viewport, gridLayer } = scene.layers;
        viewport.addChildAt(layer, viewport.getChildIndex(gridLayer) + 1);
        viewport.addChildAt(dots, viewport.getChildIndex(layer) + 1);
        viewport.addChildAt(currents, viewport.getChildIndex(dots) + 1);
        viewport.addChildAt(guide, viewport.getChildIndex(currents) + 1);
        layer.onRender = alignToViewport;
      }
      if (!changed && prior?.online !== next?.online) {
        let delay = 0;
        const now = performance.now();
        for (const slot of fieldSlots()) {
          if (!slot.entry.url && (slot.index % 6 !== 0 || !scene.online.length)) continue;
          slot.replaceAt ??= now + 500 + delay;
          delay += 105;
        }
      }
      start();
    },
    repaint() { if (scene && reducedMotion.matches) paint(performance.now()); },
  };
}
