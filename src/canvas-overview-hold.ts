import type { EdgePoint } from './semantic-edge-grammar';

interface OverviewHoldActions {
  preview: (point: EdgePoint, focus: HTMLElement | null, dragging: boolean) => boolean;
  finish: (restoreFocus: boolean) => void;
}

const HOLD_TIME = 280;
const DRAG_SLOP = 7;

export function bindOverviewHold(map: HTMLElement, actions: OverviewHoldActions) {
  let press: { id: number; point: EdgePoint; focus: HTMLElement | null; previewing: boolean; timer: ReturnType<typeof setTimeout> } | undefined;
  let suppressClick = false;
  let pointerFocus: HTMLElement | null = null;

  function cancel(restoreFocus = false, allowClick = false): boolean {
    const current = press;
    if (!current) return false;
    press = undefined;
    clearTimeout(current.timer);
    if (!allowClick) suppressClick = true;
    if (map.hasPointerCapture(current.id)) map.releasePointerCapture(current.id);
    if (current.previewing) actions.finish(restoreFocus);
    return current.previewing;
  }

  map.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    cancel();
    suppressClick = false;
    pointerFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (event.pointerType !== 'mouse' || (event.target as Element)?.closest('button')) return;
    const id = event.pointerId;
    const point = { x: event.clientX, y: event.clientY };
    const timer = setTimeout(() => {
      if (!press || press.id !== id) return;
      try { map.setPointerCapture(id); } catch { cancel(); return; }
      if (!actions.preview(press.point, press.focus, false)) { cancel(); return; }
      press.previewing = true;
      suppressClick = true;
    }, HOLD_TIME);
    press = { id, point, focus: pointerFocus, previewing: false, timer };
  });

  window.addEventListener('pointermove', event => {
    if (!press || event.pointerId !== press.id) return;
    const point = { x: event.clientX, y: event.clientY };
    if (press.previewing) actions.preview(point, press.focus, true);
    else if (Math.hypot(point.x - press.point.x, point.y - press.point.y) > DRAG_SLOP) cancel();
  });
  window.addEventListener('pointerup', event => { if (press?.id === event.pointerId) cancel(true, true); });
  window.addEventListener('pointercancel', event => { if (press?.id === event.pointerId) cancel(); });
  map.addEventListener('lostpointercapture', event => { if (press?.id === event.pointerId) cancel(); });
  map.addEventListener('pointerleave', () => {
    if (press && !press.previewing) cancel();
  });
  map.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressClick = false;
  }, true);
  window.addEventListener('blur', () => { cancel(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

  return {
    cancel,
    originFocus: (usesPointer: boolean) => usesPointer ? pointerFocus : document.activeElement instanceof HTMLElement ? document.activeElement : null,
  };
}
