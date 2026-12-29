type Horizontal = { left: number; right: number };
type Frame = Horizontal & { top: number; bottom: number };
type Align = 'start' | 'end';

interface PlacementInput {
  trigger: Horizontal;
  dockBottom: number;
  viewport: Frame;
  pane?: Horizontal;
  obstacles?: readonly Frame[];
  width: number;
  height: number;
  align?: Align;
  editing?: boolean;
}

const gap = 8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function calculateToolbarPopoverPosition({
  trigger, dockBottom, viewport, pane, obstacles = [], width, height, align = 'start', editing,
}: PlacementInput) {
  const availableWidth = Math.max(1, viewport.right - viewport.left);
  const minimumWidth = Math.min(width, availableWidth, 256);
  const neededHeight = Math.min(height, 176);
  const openingRoom = editing ? Math.min(height, 224) : Math.min(height, 48);
  const firstTop = clamp(dockBottom + 6, viewport.top, viewport.bottom - openingRoom);
  const occupied = obstacles
    .filter(box => box.right > box.left && box.bottom > box.top && box.bottom + gap > firstTop)
    .slice().sort((a, b) => a.top - b.top);

  function fit(columns: Horizontal, avoid: readonly Frame[]) {
    const fitWidth = Math.max(1, Math.min(width, columns.right - columns.left));
    const within = (left: number) => clamp(left, columns.left, columns.right - fitWidth);
    const preferred = align === 'end' ? trigger.right - fitWidth : trigger.left;
    const positions = new Set([
      within(preferred),
      ...avoid.flatMap(box => [within(box.left - gap - fitWidth), within(box.right + gap)]),
    ]);
    let best: { left: number; top: number; width: number; room: number } | undefined;
    let closest = Infinity;
    for (const left of positions) {
      let top = firstTop;
      const consider = (bottom: number) => {
        const room = Math.max(0, bottom - top);
        if (!room) return;
        const distance = Math.abs(left - preferred) + 2 * (top - firstTop);
        const usable = Math.min(room, neededHeight);
        const bestUsable = best ? Math.min(best.room, neededHeight) : -1;
        if (!best || usable > bestUsable || (usable === bestUsable && distance < closest)) {
          best = { left, top, width: fitWidth, room };
          closest = distance;
        }
      };
      for (const box of avoid) {
        if (left >= box.right + gap || left + fitWidth <= box.left - gap || box.bottom + gap <= top) continue;
        consider(Math.min(viewport.bottom, box.top - gap));
        top = box.bottom + gap;
      }
      consider(viewport.bottom);
    }
    return best;
  }

  const paneColumns = pane && {
    left: Math.max(viewport.left, pane.left + gap),
    right: Math.min(viewport.right, pane.right - gap),
  };

  if (paneColumns && paneColumns.right - paneColumns.left >= minimumWidth) {
    const local = fit(paneColumns, occupied);
    if (local && local.room >= neededHeight) return local;
    // Make the shelf a little narrower beside an editor before entering a different pane.
    const beside = occupied.flatMap(box => [
      { left: paneColumns.left, right: Math.min(paneColumns.right, box.left - gap) },
      { left: Math.max(paneColumns.left, box.right + gap), right: paneColumns.right },
    ]).filter(columns => columns.right - columns.left >= minimumWidth)
      .sort((a, b) => (b.right - b.left) - (a.right - a.left));
    for (const columns of beside) {
      const position = fit(columns, occupied);
      if (position && position.room >= neededHeight) return position;
    }
  }
  const full = fit(viewport, occupied);
  if (full && full.room >= Math.min(neededHeight, 72)) return full;
  return fit(viewport, []) ?? { left: viewport.left, top: viewport.top, width: availableWidth, room: 1 };
}

export interface ToolbarDropdownPanel {
  details: HTMLDetailsElement;
  summary: HTMLElement;
  popover?: HTMLElement;
  align?: Align;
  anchor?: () => HTMLElement;
}

interface ToolbarDropdownOptions {
  getPane?: () => HTMLElement | undefined;
  avoid?: readonly (HTMLElement | null | undefined)[];
  keyboardOpen?: () => boolean;
  focusCanvas?: (target: EventTarget | null) => void;
}

type EventRoot = Pick<Document, 'activeElement' | 'body' | 'addEventListener' | 'removeEventListener'>;

export function setupToolbarDropdowns(
  panels: ToolbarDropdownPanel[],
  options: ToolbarDropdownOptions = {},
  root: EventRoot = document,
) {
  const browser = typeof window === 'undefined' ? undefined : window;
  const avoid = (options.avoid ?? []).filter((element): element is HTMLElement => Boolean(element));
  let frame: number | undefined;
  let focusFrame: number | undefined;
  const anchor = (panel: ToolbarDropdownPanel) => panel.anchor?.() ?? panel.summary;
  const setLength = (target: HTMLElement, name: string, value: number) => target.style.setProperty(name, `${value}px`);

  const positionPanel = (panel: ToolbarDropdownPanel) => {
    const { details, popover } = panel;
    if (!browser || !details.open || !popover) return;
    const css = browser.getComputedStyle(popover);
    const visual = browser.visualViewport;
    const left = visual?.offsetLeft ?? 0;
    const top = visual?.offsetTop ?? 0;
    const inset = (edge: string) => Math.max(gap, parseFloat(css.getPropertyValue(`--fg-toolbar-safe-${edge}`)) || 0);
    const viewport = {
      left: left + inset('left'), top: top + inset('top'),
      right: left + (visual?.width ?? browser.innerWidth) - inset('right'),
      bottom: top + (visual?.height ?? browser.innerHeight) - inset('bottom'),
    };
    if (viewport.right <= viewport.left || viewport.bottom <= viewport.top) return;
    const trigger = anchor(panel).getBoundingClientRect();
    const focused = root.activeElement;
    const control = focused !== popover && popover.contains(focused) ? focused : null;
    const editing = Boolean(control && options.keyboardOpen?.());
    const cap = Math.min(680, viewport.bottom - viewport.top, editing ? Infinity : (visual?.height ?? browser.innerHeight) * .7);
    const scrollTop = popover.scrollTop;
    popover.style.removeProperty('--fg-toolbar-popover-max-width');
    const position = calculateToolbarPopoverPosition({
      trigger, viewport, width: popover.offsetWidth, align: panel.align, editing,
      dockBottom: details.parentElement?.getBoundingClientRect().bottom ?? trigger.bottom,
      height: Math.min(cap, popover.scrollHeight + popover.offsetHeight - popover.clientHeight),
      pane: options.getPane?.()?.getBoundingClientRect(),
      obstacles: avoid.filter(item => browser.getComputedStyle(item).visibility !== 'hidden')
        .map(item => item.getBoundingClientRect()),
    });
    popover.style.left = `${position.left}px`;
    setLength(popover, '--fg-toolbar-popover-top', position.top);
    setLength(popover, '--fg-toolbar-popover-max-width', position.width);
    setLength(popover, '--fg-toolbar-popover-max-height', Math.min(cap, position.room));
    popover.scrollTop = scrollTop;
    if (control) {
      // Scroll within the shelf. Scrolling the document also moves the canvas on mobile.
      const start = popover.getBoundingClientRect().top + popover.clientTop + 3;
      const end = start + popover.clientHeight - 6;
      const rect = control.getBoundingClientRect();
      if (rect.top < start) popover.scrollTop += rect.top - start;
      else if (rect.bottom > end) popover.scrollTop += rect.bottom - end;
    }
  };
  const schedulePosition = () => {
    if (!browser || frame !== undefined || !panels.some(panel => panel.details.open && panel.popover)) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      for (const panel of panels) positionPanel(panel);
    });
  };
  const syncPanel = ({ details, summary }: ToolbarDropdownPanel) => {
    summary.classList.toggle('is-active', details.open);
    summary.setAttribute('aria-expanded', String(details.open));
  };
  const closePanel = (panel: ToolbarDropdownPanel) => {
    if (!panel.details.open) return;
    panel.details.open = false;
    syncPanel(panel);
  };
  // Position the shelf before it can paint at its previous location.
  const openings = browser && typeof MutationObserver !== 'undefined'
    ? new MutationObserver(changes => {
      for (const panel of panels) {
        if (changes.some(change => change.target === panel.details)) positionPanel(panel);
      }
    })
    : undefined;
  const toggleHandlers = panels.map(panel => {
    const handler = () => {
      if (panel.details.open) {
        for (const other of panels) {
          if (other !== panel) closePanel(other);
        }
        if (!openings) schedulePosition();
      }
      syncPanel(panel);
    };
    openings?.observe(panel.details, { attributes: true, attributeFilter: ['open'] });
    panel.details.addEventListener('toggle', handler);
    panel.popover?.addEventListener('toggle', schedulePosition, true);
    syncPanel(panel);
    return handler;
  });
  const closeOutside = (event: Event) => {
    for (const panel of panels) {
      const target = event.target;
      if (!panel.details.open || panel.details.contains(target as Node)) continue;
      const trigger = anchor(panel);
      const focused = root.activeElement;
      const ownsFocus = panel.details.contains(focused) || focused === root.body || focused === trigger;
      closePanel(panel);
      if (browser && options.focusCanvas && ownsFocus) {
        if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
        focusFrame = requestAnimationFrame(() => {
          focusFrame = undefined;
          const active = root.activeElement;
          if (!active || active === root.body || panel.details.contains(active) || active === trigger) {
            options.focusCanvas?.(target);
          }
        });
      }
    }
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    const panel = panels.find(candidate => candidate.details.open);
    if (!panel || root.activeElement?.closest('dialog[open], [aria-modal="true"]')) return;
    event.preventDefault();
    closePanel(panel);
    anchor(panel).focus({ preventScroll: true });
  };
  const geometryEvents = ['resize', 'sidebar-toggle', 'toolbar-layout', 'pane-resize', 'toolbar-pane-focus', 'mobile-viewport-change'];
  const sizes = browser && typeof ResizeObserver !== 'undefined' && avoid.length ? new ResizeObserver(schedulePosition) : undefined;
  for (const item of avoid) sizes?.observe(item);
  root.addEventListener('pointerdown', closeOutside as EventListener);
  root.addEventListener('touchstart', closeOutside as EventListener);
  root.addEventListener('keydown', closeOnEscape as EventListener);
  root.addEventListener('focusin', schedulePosition);
  for (const event of geometryEvents) browser?.addEventListener(event, schedulePosition);
  browser?.visualViewport?.addEventListener('resize', schedulePosition);
  browser?.visualViewport?.addEventListener('scroll', schedulePosition);

  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    panels.forEach((panel, index) => {
      panel.details.removeEventListener('toggle', toggleHandlers[index]);
      panel.popover?.removeEventListener('toggle', schedulePosition, true);
    });
    root.removeEventListener('pointerdown', closeOutside as EventListener);
    root.removeEventListener('touchstart', closeOutside as EventListener);
    root.removeEventListener('keydown', closeOnEscape as EventListener);
    root.removeEventListener('focusin', schedulePosition);
    for (const event of geometryEvents) browser?.removeEventListener(event, schedulePosition);
    browser?.visualViewport?.removeEventListener('resize', schedulePosition);
    browser?.visualViewport?.removeEventListener('scroll', schedulePosition);
    sizes?.disconnect();
    openings?.disconnect();
  };
}
