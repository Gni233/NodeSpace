import './workbench-gallery.css';
import type { WorkbenchCover } from './workbench-cover';
import { bindContextMenuTrigger } from './context-menu-trigger';
import type { WorkbenchSpace, WorkbenchSpaceMenu } from './workbench-home';

export interface WorkbenchCoverAnchor {
  rect: DOMRectReadOnly;
  artwork: HTMLElement;
  cover?: WorkbenchCover;
  palette?: WorkbenchCoverPalette;
}

export interface WorkbenchCoverPalette {
  background: string;
  ink: string;
  accent: string;
  edge: string;
  levels: readonly string[];
}

export interface WorkbenchPrintCover {
  id: string;
  svg: string;
  motion: WorkbenchCover;
  palette: WorkbenchCoverPalette;
}

export type WorkbenchGalleryEntry = WorkbenchSpace & { back?: true };

const PREVIEW_LIMIT = 28;
const PREVIEW_GUTTER = 160;
const FEATURED_ROW_WEIGHT = 1.45;
const RECENT_LOCATION_LIMIT = 3;
const RECENT_CARD_BUDGET = 1600;
const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12h14m-5-5 5 5-5 5"/></svg>';
const emptyMark = '<svg viewBox="0 0 100 100" class="ns-home-cover-mark" focusable="false"><circle cx="50" cy="50" r="6" fill="currentColor"/><circle cx="50" cy="50" r="15" fill="none" stroke="currentColor" opacity=".25"/></svg>';
const locationMarks = {
  library: 'M10 12h5v28h-5zM16 16h6v24h-6zM24 10l6-1 5 30-6 1zM8 41h31',
  folder: 'M9 17v-4a3 3 0 0 1 3-3h9l5 5h11a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V17h31',
  resource: 'M16 9h11l8 8v22H16a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3zM27 9v9h8M19 24h10m-10 5h10',
  back: 'M34 24H14m7-7-7 7 7 7',
};

interface CardContent {
  title: HTMLElement;
  badge: HTMLElement;
  visual: HTMLElement;
  detail: HTMLElement;
}

interface CardView {
  item: HTMLElement;
  button: HTMLButtonElement;
  content?: CardContent;
}

interface Card {
  space: WorkbenchGalleryEntry;
  index: number;
  cover?: WorkbenchCover;
  palette?: WorkbenchCoverPalette;
  print?: WorkbenchPrintCover;
  view?: CardView;
}

interface SavedGalleryPosition {
  scrollLeft: number;
  anchor?: { id: string; offset: number; visibleWidth: number };
}

function createGalleryPage(rows = 3) {
  const list = document.createElement('div');
  list.className = 'ns-home-exhibits';
  list.setAttribute('role', 'list');
  return { list, cards: new Map<string, Card>(), painted: new Set<Card>(), order: [] as Card[], currentId: undefined as string | undefined, rows };
}

export function createWorkbenchGallery(
  open: (space: WorkbenchGalleryEntry, anchor?: WorkbenchCoverAnchor) => void,
  onVisibleSpaces: (spaces: readonly WorkbenchSpace[]) => void,
  showSpaceMenu: WorkbenchSpaceMenu,
) {
  const element = document.createElement('section');
  element.className = 'ns-gallery';
  element.tabIndex = 0;
  element.setAttribute('aria-label', '浏览空间');
  element.innerHTML = '<div class="ns-gallery-viewport" tabindex="-1" hidden>' +
    '<div class="ns-gallery-track"></div></div>' +
    '<p class="ns-gallery-empty"><span class="ns-gallery-empty-pointer">右键新建空间或记录想法</span>' +
    '<span class="ns-gallery-empty-touch">长按空白处新建空间或记录想法</span></p>';

  const viewport = element.querySelector<HTMLDivElement>('.ns-gallery-viewport')!;
  const track = element.querySelector<HTMLDivElement>('.ns-gallery-track')!;
  const empty = element.querySelector<HTMLElement>('.ns-gallery-empty')!;
  let page = createGalleryPage();
  track.append(page.list);
  const recentPages = new Map<string | undefined, ReturnType<typeof createGalleryPage>>();
  const columnCards = new WeakMap<HTMLElement, Card[]>();
  const positionsByLocation = new Map<string | undefined, SavedGalleryPosition>();
  let location: string | undefined;
  let position = 0;
  let pendingLocationPosition: SavedGalleryPosition | undefined;
  let visibleKey = '';
  let previewRange: { from: number; to: number } | undefined;
  let frame = 0;

  function applyCoverPalette(element: HTMLElement, palette?: WorkbenchCoverPalette): void {
    if (!palette) return;
    element.style.setProperty('--ns-cover-surface', palette.background);
    element.style.setProperty('--ns-cover-ink', palette.ink);
    element.style.setProperty('--ns-cover-accent', palette.accent);
    element.style.setProperty('--ns-cover-edge', palette.edge);
    palette.levels.forEach((color, index) => element.style.setProperty(`--ns-wall-h${index + 1}`, color));
  }

  function renderBadge(card: Card, view: CardView): void {
    const badge = view.content?.badge;
    if (badge) {
      badge.hidden = Boolean(card.space.back);
      badge.textContent = String(card.index + 1).padStart(2, '0');
    }
    if (card.space.id === page.currentId) view.button.setAttribute('aria-current', 'true');
    else view.button.removeAttribute('aria-current');
  }

  function renderCard(card: Card, view: CardView): void {
    const { space, cover, palette } = card;
    const { content } = view;
    view.button.dataset.entryKind = space.back ? 'back' : space.kind || 'space';
    const count = cover ? cover.nodeCount ? `${cover.nodeCount.toLocaleString()} 节点` : '空白画布' : '';
    const detail = [count, space.detail].filter(Boolean).join(' · ');
    view.button.setAttribute('aria-label', detail ? `${space.title}，${detail}` : space.title);
    if (content) {
      content.title.textContent = space.title;
      content.title.title = space.title;
      content.detail.textContent = detail;
      content.detail.hidden = !detail;
    }
    renderBadge(card, view);
    applyCoverPalette(view.button, card.print?.palette ?? palette);
  }

  function mountCardContent(card: Card, view: CardView): CardContent {
    if (view.content) return view.content;
    const { button } = view;
    button.innerHTML = '<div class="ns-home-cover"><div class="ns-home-cover-visual" aria-hidden="true"></div>' +
      '<span class="ns-home-cover-badge" aria-hidden="true"></span></div><div class="ns-home-plaque">' +
      '<div><span class="ns-home-space-title"></span><small class="ns-home-space-detail" hidden></small></div>' + arrow + '</div>';
    view.content = {
      title: button.querySelector<HTMLElement>('.ns-home-space-title')!,
      badge: button.querySelector<HTMLElement>('.ns-home-cover-badge')!,
      visual: button.querySelector<HTMLElement>('.ns-home-cover-visual')!,
      detail: button.querySelector<HTMLElement>('.ns-home-space-detail')!,
    };
    renderCard(card, view);
    return view.content;
  }

  function paintCover(card: Card, view: CardView): void {
    const { visual } = mountCardContent(card, view);
    if (card.print) {
      visual.innerHTML = card.print.svg;
      return;
    }
    const { cover, space } = card;
    if (!cover?.points.length) {
      const mark = space.back ? locationMarks.back : space.kind && locationMarks[space.kind];
      visual.innerHTML = mark
        ? `<svg viewBox="0 0 48 48" class="ns-home-location-mark" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="${mark}"/></svg>`
        : emptyMark;
      return;
    }
    const links = cover.links.map(({ x1, y1, x2, y2 }) => `M${x1 * 100} ${y1 * 100}L${x2 * 100} ${y2 * 100}`).join(' ');
    const points = cover.points.map(({ x, y, level }) =>
      `<circle cx="${x * 100}" cy="${y * 100}" r="${level <= 2 ? 2.35 : 1.5}" fill="var(--ns-wall-h${level},currentColor)"/>`).join('');
    visual.innerHTML = `<svg class="ns-home-cover-map" viewBox="0 0 100 100" focusable="false"><path d="${links}" fill="none"/><g>${points}</g></svg>`;
  }

  function cardAnchor(card: Card, view: CardView): WorkbenchCoverAnchor | undefined {
    const artwork = view.content?.visual;
    if (artwork) return { rect: artwork.getBoundingClientRect(), artwork,
      cover: card.print?.motion ?? card.cover, palette: card.print?.palette };
  }

  function createCard(card: Card): HTMLElement {
    const item = document.createElement('div');
    item.className = 'ns-home-exhibit';
    item.setAttribute('role', 'listitem');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.spaceId = card.space.id;
    const view: CardView = { item, button };
    card.view = view;
    renderCard(card, view);
    const activate = () => open(card.space, cardAnchor(card, view));
    button.addEventListener('click', activate);
    bindContextMenuTrigger(button, (x, y) => showSpaceMenu(x, y, button, card.space, activate), { touch: true });
    item.append(button);
    return item;
  }

  function render(): void {
    previewRange = undefined;
    const { list, order, rows } = page;
    list.dataset.compactBack = String(order[0]?.space.back === true && order.length > 1 && order.length <= 3);
    const usedRows = Math.min(rows, order.length);
    let columnHeight = '100%';
    if (usedRows > 0 && usedRows < rows) {
      // Center a short wall at its usual row heights, including the gap between its cards.
      const extra = FEATURED_ROW_WEIGHT - 1;
      const share = (usedRows + extra) / (rows + extra);
      const unusedGap = (rows - 1) * share - (usedRows - 1);
      columnHeight = `calc(${share * 100}% - ${unusedGap} * var(--ns-gallery-gap))`;
    }
    list.style.setProperty('--ns-gallery-column-height', columnHeight);
    let index = 0;
    for (let offset = 0; offset < order.length; index++) {
      const group = order.slice(offset, offset + rows);
      const existing = list.children.item(index) as HTMLElement | null;
      const column = existing ?? document.createElement('div');
      if (!existing) {
        column.className = 'ns-gallery-column';
        column.setAttribute('role', 'presentation');
        list.append(column);
      }
      const largerRow = index % rows;
      const tracks = Array.from({ length: usedRows }, (_, row) => `minmax(0, ${row === largerRow ? FEATURED_ROW_WEIGHT : 1}fr)`);
      column.style.setProperty('--ns-gallery-row-tracks', tracks.join(' '));
      columnCards.set(column, group);
      group.forEach((card, cell) => {
        const item = card.view?.item ?? createCard(card);
        const replaced = column.children.item(cell);
        if (replaced !== item) column.insertBefore(item, replaced);
      });
      while (column.childElementCount > group.length) column.lastElementChild!.remove();
      offset += group.length;
    }
    while (list.childElementCount > index) list.lastElementChild!.remove();
    empty.hidden = order.length > 0;
    viewport.hidden = order.length === 0;
  }

  function rememberPosition(): void {
    if (viewport.clientWidth && !pendingLocationPosition) position = viewport.scrollLeft;
  }

  function firstColumnAfter(x: number) {
    const columns = page.list.children;
    let low = 0;
    let high = columns.length;
    let previousRight = -Infinity;
    while (low < high) {
      const index = (low + high) >>> 1;
      const { right } = columns[index].getBoundingClientRect();
      if (right <= x) {
        previousRight = right;
        low = index + 1;
      } else high = index;
    }
    return { index: low, previousRight };
  }

  function captureLayoutAnchor(retained?: ReadonlySet<string>, preferredId?: string) {
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && page.list.contains(active) ? active : undefined;
    rememberPosition();
    if (!viewport.clientWidth || position <= 0 && preferredId === undefined) return { focused };

    const { left, right } = viewport.getBoundingClientRect();
    const visibleOffset = (card: Card | undefined) => {
      if (!card || retained && !retained.has(card.space.id)) return undefined;
      const bounds = card.view?.item.parentElement?.getBoundingClientRect();
      if (bounds && bounds.right > left && bounds.left < right) {
        return { card, offset: bounds.left - left, visibleWidth: Math.min(right, bounds.right) - Math.max(left, bounds.left) };
      }
    };
    const preferredAnchor = visibleOffset(preferredId === undefined ? undefined : page.cards.get(preferredId));
    if (preferredAnchor || position <= 0) return { focused, anchor: preferredAnchor };
    const focusedId = focused?.dataset.spaceId;
    const focusedAnchor = visibleOffset(focusedId === undefined ? undefined : page.cards.get(focusedId));
    if (focusedAnchor) return { focused, anchor: focusedAnchor };
    const columns = page.list.children;
    for (let index = firstColumnAfter(left).index; index < columns.length; index++) {
      const column = columns[index] as HTMLElement;
      if (column.getBoundingClientRect().left >= right) break;
      for (const card of columnCards.get(column) ?? []) {
        const anchor = visibleOffset(card);
        if (anchor) return { focused, anchor };
      }
    }
    return { focused };
  }

  function saveLocationPosition(preferredId?: string): void {
    if (pendingLocationPosition || !viewport.clientWidth) return;
    const { anchor } = captureLayoutAnchor(undefined, preferredId);
    positionsByLocation.set(location, { scrollLeft: position,
      anchor: anchor && { id: anchor.card.space.id, offset: anchor.offset, visibleWidth: anchor.visibleWidth } });
  }

  function scrollToAnchor(card: Card | undefined, offset: number, previousVisibleWidth?: number): void {
    const column = card?.view?.item.parentElement;
    if (!column?.isConnected) return;
    const bounds = column.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    if (previousVisibleWidth !== undefined) {
      const hidden = offset + bounds.width <= 1 || offset >= view.width - 1;
      const edge = Math.min(44, bounds.width, view.width, hidden ? Infinity : previousVisibleWidth);
      offset = Math.max(edge - bounds.width, Math.min(offset, view.width - edge));
    }
    viewport.scrollLeft += bounds.left - view.left - offset;
  }

  function restoreLayoutAnchor({ anchor, focused }: ReturnType<typeof captureLayoutAnchor>): void {
    if (anchor) scrollToAnchor(anchor.card, anchor.offset);
    rememberPosition();
    if (focused && document.activeElement !== focused) {
      const target = focused.isConnected ? focused : anchor?.card.view?.button ?? element;
      target.focus({ preventScroll: true });
    }
  }

  function syncDensity(): void {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    let nextRows = 3;
    if (height < 510 || width < 540 && height < 670) nextRows = 2;
    else if (width >= 1000 && height >= 705) nextRows = 4;
    if (nextRows === page.rows) return;

    const snapshot = pendingLocationPosition ? undefined : captureLayoutAnchor();
    page.rows = nextRows;
    render();
    if (snapshot) restoreLayoutAnchor(snapshot);
  }

  function syncViewport(restoreScroll = false): void {
    if (!viewport.clientWidth) return;
    if (restoreScroll && !pendingLocationPosition) viewport.scrollLeft = position;
    syncDensity();
    if (pendingLocationPosition) {
      const { scrollLeft, anchor } = pendingLocationPosition;
      pendingLocationPosition = undefined;
      viewport.scrollLeft = scrollLeft;
      if (anchor) scrollToAnchor(page.cards.get(anchor.id), anchor.offset, anchor.visibleWidth);
    }
    rememberPosition();
  }

  function refreshPreviews(force = false): void {
    const scrollLeft = viewport.scrollLeft;
    if (!force && previewRange && scrollLeft >= previewRange.from && scrollLeft < previewRange.to) return;
    previewRange = undefined;
    const frameRect = viewport.getBoundingClientRect();
    if (frameRect.width === 0) return;
    const left = frameRect.left - PREVIEW_GUTTER;
    const right = frameRect.right + PREVIEW_GUTTER;
    const middle = (frameRect.left + frameRect.right) / 2;
    const candidates: { card: Card; distance: number }[] = [];
    const { list, painted } = page;
    const columns = list.children;
    const { index: first, previousRight } = firstColumnAfter(left);
    let firstRight = Infinity;
    let lastLeft = -Infinity;
    let nextLeft = Infinity;
    for (let index = first; index < columns.length; index++) {
      const column = columns[index] as HTMLElement;
      const rect = column.getBoundingClientRect();
      if (rect.left > right) {
        nextLeft = rect.left;
        break;
      }
      if (index === first) firstRight = rect.right;
      lastLeft = rect.left;
      const distance = Math.abs((rect.left + rect.right) / 2 - middle);
      for (const card of columnCards.get(column) ?? []) candidates.push({ card, distance });
    }
    if (candidates.length > 0 && candidates.length <= PREVIEW_LIMIT) {
      // Leave a pixel around each boundary for fractional scroll positions.
      // Above the preview limit, a nearer column can replace another inside the gutter.
      previewRange = {
        from: scrollLeft + Math.max(previousRight - left, lastLeft - right) + 1,
        to: scrollLeft + Math.min(firstRight - left, nextLeft - right) - 1,
      };
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const near = candidates.slice(0, PREVIEW_LIMIT).map(({ card }) => card);
    const nearSet = new Set(near);
    for (const card of painted) {
      if (nearSet.has(card)) continue;
      if (card.view?.content) {
        card.view.button.replaceChildren();
        card.view.content = undefined;
      }
      painted.delete(card);
    }
    for (const card of near) {
      if (painted.has(card) || !card.view) continue;
      paintCover(card, card.view);
      painted.add(card);
    }
    const visible = near.map(card => card.space).filter(space => !space.back && space.kind !== 'library' && space.kind !== 'folder');
    const key = JSON.stringify(visible.map(space => space.id).sort());
    if (force || key !== visibleKey) {
      visibleKey = key;
      onVisibleSpaces(visible);
    }
  }

  function queueRefresh(): void {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      syncViewport();
      refreshPreviews();
    });
  }

  viewport.addEventListener('scroll', () => {
    rememberPosition();
    queueRefresh();
  }, { passive: true });
  new ResizeObserver(() => {
    previewRange = undefined;
    queueRefresh();
  }).observe(viewport);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let glide = 0;
  function stopGlide(): void {
    if (glide) cancelAnimationFrame(glide);
    glide = 0;
  }
  function glideFrom(velocity: number): void {
    if (reducedMotion.matches || Math.abs(velocity) < .1) return;
    let lastFrame = performance.now();
    const move = (time: number) => {
      glide = 0;
      if (!viewport.clientWidth || reducedMotion.matches) return;
      const duration = Math.min(32, time - lastFrame);
      lastFrame = time;
      const end = viewport.scrollWidth - viewport.clientWidth;
      viewport.scrollLeft = Math.min(end, Math.max(0, viewport.scrollLeft + velocity * duration));
      rememberPosition();
      velocity *= Math.exp(-duration / 135);
      if (viewport.scrollLeft > 0 && viewport.scrollLeft < end && Math.abs(velocity) >= .045) {
        glide = requestAnimationFrame(move);
      }
    };
    glide = requestAnimationFrame(move);
  }
  viewport.addEventListener('wheel', event => {
    stopGlide();
    // Keep the browser's horizontal gesture when the same event has a vertical component.
    if (event.ctrlKey || event.deltaX !== 0 || event.deltaY === 0 || viewport.scrollWidth <= viewport.clientWidth) return;
    event.preventDefault();
    const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientWidth : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 17 : 1;
    viewport.scrollLeft += event.deltaY * multiplier;
  }, { passive: false });

  let drag: { id: number; x: number; canScroll: boolean; moved: boolean; time: number; velocity: number } | null = null;
  let suppressClick = false;
  viewport.addEventListener('pointerdown', event => {
    stopGlide();
    suppressClick = false;
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    drag = {
      id: event.pointerId, x: event.clientX, canScroll: viewport.scrollWidth > viewport.clientWidth,
      moved: false, time: performance.now(), velocity: 0,
    };
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const delta = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(delta) < 6) return;
      drag.moved = true;
      viewport.setPointerCapture(event.pointerId);
      if (drag.canScroll) {
        viewport.focus({ preventScroll: true });
        viewport.classList.add('is-dragging');
      }
    }
    if (!drag.canScroll) return;
    const now = performance.now();
    const speed = -(delta / Math.max(8, now - drag.time));
    drag.velocity = Math.max(-2.4, Math.min(2.4, drag.velocity * .35 + speed * .65));
    drag.time = now;
    drag.x = event.clientX;
    viewport.scrollLeft -= delta;
    rememberPosition();
  });
  function finishDrag(event: PointerEvent): void {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moved;
    if (event.type === 'pointerup' && drag.moved && performance.now() - drag.time < 75) glideFrom(drag.velocity);
    drag = null;
    viewport.classList.remove('is-dragging');
  }
  viewport.addEventListener('pointerup', finishDrag);
  viewport.addEventListener('pointercancel', finishDrag);
  viewport.addEventListener('lostpointercapture', finishDrag);
  viewport.addEventListener('pointerleave', () => { if (drag && !drag.moved) drag = null; });
  viewport.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function arrowNeighbor(card: Card, key: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'): Card | undefined {
    const view = card.view;
    const column = view?.item.parentElement;
    if (!column || !view) return;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const group = columnCards.get(column) ?? [];
      return group[group.indexOf(card) + (key === 'ArrowUp' ? -1 : 1)];
    }
    const adjacent = key === 'ArrowLeft' ? column.previousElementSibling : column.nextElementSibling;
    if (!(adjacent instanceof HTMLElement)) return;
    const current = view.button.getBoundingClientRect();
    const center = (current.top + current.bottom) / 2;
    let nearest: Card | undefined;
    let distance = Infinity;
    for (const candidate of columnCards.get(adjacent) ?? []) {
      const bounds = candidate.view?.button.getBoundingClientRect();
      if (!bounds) continue;
      const shift = Math.abs((bounds.top + bounds.bottom) / 2 - center);
      if (shift < distance) {
        nearest = candidate;
        distance = shift;
      }
    }
    return nearest;
  }

  element.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key, target } = event;
    const id = target instanceof HTMLElement ? target.dataset.spaceId : undefined;
    const card = id === undefined ? undefined : page.cards.get(id);
    if (card?.view?.button === target && (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight')) {
      stopGlide();
      event.preventDefault();
      const next = arrowNeighbor(card, key)?.view?.button;
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      return;
    }
    if (viewport.scrollWidth <= viewport.clientWidth) return;
    const behavior = reducedMotion.matches ? 'instant' : 'smooth';
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      stopGlide();
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      viewport.scrollBy({ left: viewport.clientWidth * (event.key === 'ArrowLeft' ? -.55 : .55), behavior });
    } else if (event.key === 'Home' || event.key === 'End') {
      stopGlide();
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      viewport.scrollTo({ left: event.key === 'Home' ? 0 : viewport.scrollWidth - viewport.clientWidth, behavior });
    }
  });

  function focusCard(id?: string): boolean {
    const button = id === undefined ? undefined : page.cards.get(id)?.view?.button;
    if (!button || !viewport.clientWidth) return false;
    const bounds = button.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    if (!bounds.width || bounds.right <= view.left || bounds.left >= view.right) return false;
    button.focus({ preventScroll: true });
    return true;
  }

  return {
    element,
    desktopFrame() {
      stopGlide();
      const tiles = document.createDocumentFragment();
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return tiles;
      for (const card of page.painted) {
        const { space, view } = card;
        if (space.back || space.kind === 'library' || space.kind === 'folder') continue;
        const artwork = view?.content?.visual.querySelector(space.kind === 'resource' ? '.ns-home-cover-map' : 'svg');
        if (!view || !artwork) continue;
        const rect = view.button.getBoundingClientRect();
        if (!rect.width || rect.right <= bounds.left || rect.left >= bounds.right) continue;
        const tile = document.createElement('span');
        tile.className = 'ns-home-desktop-tile';
        tile.setAttribute('aria-hidden', 'true');
        tile.style.left = `${(rect.left - bounds.left) / bounds.width * 100}%`;
        tile.style.top = `${(rect.top - bounds.top) / bounds.height * 100}%`;
        tile.style.width = `${rect.width / bounds.width * 100}%`;
        tile.style.height = `${rect.height / bounds.height * 100}%`;
        applyCoverPalette(tile, card.print?.palette ?? card.palette);
        const visual = document.createElement('span');
        visual.className = 'ns-home-cover-visual';
        visual.append(artwork.cloneNode(true));
        tile.append(visual);
        tiles.append(tile);
      }
      return tiles;
    },
    update(nextSpaces: readonly WorkbenchGalleryEntry[], nextCurrent?: string, nextLocation?: string) {
      const locationChanged = nextLocation !== location;
      if (locationChanged) {
        saveLocationPosition(nextLocation);
        stopGlide();
        if (drag) {
          const { id } = drag;
          drag = null;
          if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
          viewport.classList.remove('is-dragging');
        }
        suppressClick = false;
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        const nextPage = recentPages.get(nextLocation) ?? createGalleryPage(page.rows);
        recentPages.delete(nextLocation);
        recentPages.set(location, page);
        let storedCards = 0;
        for (const stored of recentPages.values()) storedCards += stored.cards.size;
        for (const [key, stored] of recentPages) {
          if (recentPages.size <= RECENT_LOCATION_LIMIT && (storedCards <= RECENT_CARD_BUDGET || recentPages.size === 1)) break;
          storedCards -= stored.cards.size;
          recentPages.delete(key);
        }
        page = nextPage;
        track.replaceChildren(page.list);
        location = nextLocation;
        pendingLocationPosition = positionsByLocation.get(location) ?? { scrollLeft: 0 };
        visibleKey = '';
        previewRange = undefined;
      }
      const seen = new Set<string>();
      const next = nextSpaces.filter(space => {
        if (seen.has(space.id)) return false;
        seen.add(space.id);
        return true;
      });
      const { cards, painted } = page;
      const orderChanged = next.length !== page.order.length || next.some((space, index) => page.order[index].space.id !== space.id);
      const snapshot = orderChanged && !pendingLocationPosition ? captureLayoutAnchor(seen) : undefined;
      const previousCurrent = page.currentId;
      page.currentId = nextCurrent;
      const metadataChanged = new Set<Card>();
      const firstIndex = next[0]?.back ? -1 : 0;
      const updated = next.map((space, row) => {
        const index = firstIndex + row;
        const old = cards.get(space.id);
        if (!old) {
          const card = { space, index };
          cards.set(space.id, card);
          return card;
        }
        if (old.index !== index || old.space.title !== space.title || old.space.detail !== space.detail
          || old.space.kind !== space.kind || old.space.back !== space.back) {
          metadataChanged.add(old);
        }
        old.space = space;
        old.index = index;
        return old;
      });
      page.order = updated;
      if (orderChanged) {
        for (const [id, card] of cards) {
          if (seen.has(id)) continue;
          painted.delete(card);
          cards.delete(id);
        }
        visibleKey = '';
        render();
        if (snapshot) restoreLayoutAnchor(snapshot);
      } else if (locationChanged) {
        empty.hidden = updated.length > 0;
        viewport.hidden = updated.length === 0;
      }
      for (const card of metadataChanged) if (card.view) {
        renderCard(card, card.view);
        if (painted.has(card)) paintCover(card, card.view);
      }
      if (metadataChanged.size) previewRange = undefined;
      if (previousCurrent !== nextCurrent) {
        for (const id of [previousCurrent, nextCurrent]) {
          const card = id === undefined ? undefined : cards.get(id);
          if (card?.view && !metadataChanged.has(card)) renderBadge(card, card.view);
        }
      }
      return locationChanged || orderChanged || metadataChanged.size > 0;
    },
    focusCard,
    focusAfterNavigation(previousLocation?: string): boolean {
      return focusCard(previousLocation) || focusCard(positionsByLocation.get(location)?.anchor?.id);
    },
    visibleCover(id: string): WorkbenchCoverAnchor | undefined {
      const card = page.cards.get(id);
      if (!card?.view || !page.painted.has(card)) return undefined;
      const anchor = cardAnchor(card, card.view);
      if (!anchor) return undefined;
      const { rect } = anchor;
      const bounds = viewport.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.right <= bounds.left || rect.left >= bounds.right) return undefined;
      return anchor;
    },
    stopScrolling() {
      stopGlide();
      viewport.scrollTo({ left: viewport.scrollLeft, behavior: 'instant' });
      rememberPosition();
    },
    savePosition(preferredId?: string) {
      stopGlide();
      saveLocationPosition(preferredId);
    },
    restorePosition() {
      pendingLocationPosition ??= positionsByLocation.get(location);
    },
    refreshCovers() {
      if (viewport.clientWidth) {
        syncViewport(true);
        refreshPreviews(true);
      } else if (!page.order.length) onVisibleSpaces([]);
    },
    setCover(id: string, cover: WorkbenchCover, palette: WorkbenchCoverPalette) {
      const card = page.cards.get(id);
      if (!card || (card.cover === cover && card.palette === palette)) return;
      card.cover = cover;
      card.palette = palette;
      if (card.view) {
        if (page.painted.has(card)) paintCover(card, card.view);
        renderCard(card, card.view);
      }
    },
    setPrintCover(id: string, print?: WorkbenchPrintCover) {
      const card = page.cards.get(id);
      if (!card || card.print === print) return;
      card.print = print;
      if (!card.view) return;
      if (!print && !card.palette) {
        for (const property of ['--ns-cover-surface', '--ns-cover-ink', '--ns-cover-accent', '--ns-cover-edge']) {
          card.view.button.style.removeProperty(property);
        }
      }
      if (page.painted.has(card)) paintCover(card, card.view);
      renderCard(card, card.view);
    },
  };
}
