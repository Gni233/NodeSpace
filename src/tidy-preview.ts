import './tidy-preview.css';
import type { Graphics } from 'pixi.js';
import type { TidyNode } from './layouts/tidy-selection';
import type { EdgePoint, SemanticEdgeRoute } from './semantic-edge-grammar';

export type TidyPreviewMode = 'nearby' | 'branches';
export type TidyPreviewView = 'overlay' | 'before' | 'after';

interface PreviewEdge {
  source: string;
  target: string;
  route: SemanticEdgeRoute;
}

export function paintTidyPreview(layer: Graphics, bodies: ReadonlyMap<string, TidyNode>, edges: readonly PreviewEdge[],
  positions: ReadonlyMap<string, EdgePoint>, accent: number, scale: number) {
  layer.clear();
  const pixel = 1 / Math.max(.05, scale);
  const displacement = (id: string): EdgePoint => {
    const body = bodies.get(id), next = positions.get(id);
    return body && next ? { x: next.x - body.x, y: next.y - body.y } : { x: 0, y: 0 };
  };
  for (const { source, target, route } of edges) {
    if (!positions.has(source) && !positions.has(target)) continue;
    const from = displacement(source), to = displacement(target);
    const shifted = (point: EdgePoint, progress: number) => ({
      x: point.x + from.x * (1 - progress) + to.x * progress,
      y: point.y + from.y * (1 - progress) + to.y * progress,
    });
    const start = shifted(route.start, 0), end = shifted(route.end, 1);
    layer.moveTo(start.x, start.y);
    if (route.kind === 'quadratic') {
      const control = shifted(route.control, .5);
      layer.quadraticCurveTo(control.x, control.y, end.x, end.y);
    } else if (route.kind === 'cubic') {
      const first = shifted(route.control1, 1 / 3), second = shifted(route.control2, 2 / 3);
      layer.bezierCurveTo(first.x, first.y, second.x, second.y, end.x, end.y);
    } else layer.lineTo(end.x, end.y);
  }
  layer.stroke({ color: accent, width: 1.2 * pixel, alpha: .45 });
  for (const [id, next] of positions) {
    const body = bodies.get(id);
    if (!body) continue;
    const dx = next.x - body.x, dy = next.y - body.y;
    const distance = Math.hypot(dx, dy);
    const segment = Math.max(8 * pixel, distance / 20);
    for (let offset = 0; offset < distance; offset += segment) {
      const start = offset / distance, end = Math.min(distance, offset + segment * .54) / distance;
      layer.moveTo(body.x + dx * start, body.y + dy * start).lineTo(body.x + dx * end, body.y + dy * end);
    }
  }
  layer.stroke({ color: accent, width: pixel, alpha: .76 });
  for (const [id, point] of positions) {
    const footprint = bodies.get(id)?.footprints[0];
    if (!footprint) continue;
    const width = footprint.right - footprint.left, height = footprint.bottom - footprint.top;
    const radius = Math.min(width / 2, height / 2, 9 * pixel);
    layer.roundRect(point.x + footprint.left, point.y + footprint.top, width, height, radius)
      .fill({ color: accent, alpha: .22 }).stroke({ color: accent, width: 1.5 * pixel, alpha: .9 });
  }
}

export function createTidyPreviewPanel(host: HTMLElement, actions: {
  mode: (mode: TidyPreviewMode) => void;
  view: (view: TidyPreviewView) => void;
  cancel: () => void;
  apply: () => void;
}) {
  const element = document.createElement('section');
  element.className = 'ns-tidy-preview';
  element.tabIndex = -1;
  element.hidden = true;
  element.setAttribute('aria-labelledby', 'ns-tidy-heading');
  element.innerHTML = `
    <header><h2 id="ns-tidy-heading">整理预览</h2><p role="status"></p></header>
    <div class="ns-tidy-mode" role="group" aria-label="整理方式">
      <button type="button" data-tidy-mode="nearby">就近分开</button>
      <button type="button" data-tidy-mode="branches">围绕主节点</button>
    </div>
    <div class="ns-tidy-footer">
      <div class="ns-tidy-view" role="group" aria-label="对照视图">
        <button type="button" data-tidy-view="overlay">叠加</button>
        <button type="button" data-tidy-view="before">整理前</button>
        <button type="button" data-tidy-view="after">整理后</button>
      </div>
      <div class="ns-tidy-actions">
        <button type="button" data-tidy-action="cancel">取消</button>
        <button type="button" data-tidy-action="apply">应用</button>
      </div>
    </div>`;
  host.append(element);
  const status = element.querySelector<HTMLElement>('[role=status]')!;
  const modes = [...element.querySelectorAll<HTMLButtonElement>('[data-tidy-mode]')];
  const modeRow = element.querySelector<HTMLElement>('.ns-tidy-mode')!;
  const views = [...element.querySelectorAll<HTMLButtonElement>('[data-tidy-view]')];
  const branch = modes[1];
  const cancel = element.querySelector<HTMLButtonElement>('[data-tidy-action=cancel]')!;
  const apply = element.querySelector<HTMLButtonElement>('[data-tidy-action=apply]')!;
  for (const button of modes) button.onclick = () => actions.mode(button.dataset.tidyMode as TidyPreviewMode);
  for (const button of views) button.onclick = () => actions.view(button.dataset.tidyView as TidyPreviewView);
  cancel.onclick = actions.cancel;
  apply.onclick = actions.apply;
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      actions.cancel();
    } else if (event.key === 'Enter' && event.target === element) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !apply.disabled) actions.apply();
    }
  });
  return {
    element,
    show() { element.hidden = false; element.focus({ preventScroll: true }); },
    hide() { element.hidden = true; },
    sync(mode: TidyPreviewMode, view: TidyPreviewView, count: number, remaining: number, center?: string) {
      modeRow.hidden = !center;
      branch.hidden = !center;
      for (const button of modes) button.setAttribute('aria-pressed', String(button.dataset.tidyMode === mode));
      for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.tidyView === view));
      status.textContent = [mode === 'branches' && center ? `围绕「${center}」` : '',
        count ? `移动 ${count} 个` : '', remaining ? `还有 ${remaining} 个较挤` : count ? '' : '间距足够'].filter(Boolean).join(' · ');
      apply.disabled = count === 0;
    },
  };
}
