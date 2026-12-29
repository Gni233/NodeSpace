import './media-drop.css';
import { mediaTypeForFile, planMediaDropPositions, type MediaImportPlacement } from './media-import';
import { applyThemeVars, getTheme } from './theme';
import { showToast } from './toast';

interface Point { x: number; y: number }
interface DropViewport {
  screenWidth: number;
  screenHeight: number;
  toWorld: (x: number, y: number) => Point;
  toScreen: (x: number, y: number) => Point;
}

interface DropSurface<Owner> {
  owner: Owner;
  canvas: HTMLCanvasElement;
  viewport: DropViewport;
  theme: string;
  exact: boolean;
  drawsCards?: boolean;
  chromeInsets: (canvas: DOMRect) => { top: number; bottom: number };
  gridStep?: number;
  blocked?: string;
}

const MEDIA_NAMES = { image: '图片', audio: '音频', video: '视频', pdf: 'PDF', md: '文档' };
const MAX_PREVIEW_MARKS = 12;
const MARK_RADIUS = 12;

function canvasDropPoint(viewport: DropViewport, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  clientX: number, clientY: number, gridStep = 0) {
  if (rect.width <= 0 || rect.height <= 0 || viewport.screenWidth <= 0 || viewport.screenHeight <= 0) return null;
  const x = clientX - rect.left, y = clientY - rect.top;
  if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) return null;
  const sx = viewport.screenWidth / rect.width, sy = viewport.screenHeight / rect.height;
  const toWorld = (point: Point) => viewport.toWorld(point.x * sx, point.y * sy);
  const toCanvas = (point: Point) => {
    const screen = viewport.toScreen(point.x, point.y);
    return { x: screen.x / sx, y: screen.y / sy };
  };
  const world = toWorld({ x, y });
  const placement = gridStep ? {
    x: Math.round(world.x / gridStep) * gridStep,
    y: Math.round(world.y / gridStep) * gridStep,
  } : world;
  if (!Number.isFinite(placement.x) || !Number.isFinite(placement.y)) return null;
  return { placement, toCanvas, toWorld, pointer: { x, y } };
}

export function bindCanvasMediaDrop<Owner>(
  host: HTMLElement,
  surfaceFor: (target: EventTarget | null) => DropSurface<Owner> | undefined,
  onDrop: (owner: Owner, files: File[], placement: MediaImportPlacement) => void,
) {
  const overlay = document.createElement('div');
  overlay.className = 'ns-media-drop';
  overlay.hidden = true;
  const markers: HTMLElement[] = [];
  const hint = document.createElement('span');
  hint.className = 'ns-media-drop-hint';
  hint.setAttribute('role', 'status');
  overlay.append(hint);
  host.appendChild(overlay);

  let activeCanvas: HTMLCanvasElement | null = null;
  let theme: string | undefined;
  function clear() {
    activeCanvas = null;
    overlay.hidden = true;
  }

  const isFileDrag = (data: DataTransfer) => data.types.includes('Files') || data.files.length > 0;
  function targetAt(event: DragEvent) {
    const surface = surfaceFor(event.target);
    if (!surface) return null;
    const rect = surface.canvas.getBoundingClientRect();
    const point = canvasDropPoint(surface.viewport, rect, event.clientX, event.clientY, surface.gridStep);
    return point && { surface, rect, point };
  }

  function batchPositions({ surface, rect, point }: NonNullable<ReturnType<typeof targetAt>>, count: number) {
    if (count < 2 || !surface.exact || surface.blocked) return;
    const start = point.toWorld({ x: 0, y: 0 });
    const end = point.toWorld({ x: rect.width, y: rect.height });
    const unitsX = (end.x - start.x) / rect.width, unitsY = (end.y - start.y) / rect.height;
    if (!(unitsX > 0 && unitsY > 0)) return;
    const halfWidth = surface.drawsCards ? 130 : 76;
    const halfHeight = surface.drawsCards ? 75 : 42;
    const side = Math.min(rect.width / 4, Math.max(26, halfWidth / unitsX));
    const insets = surface.chromeInsets(rect);
    const top = Math.min(rect.height * .48, insets.top + Math.max(56, halfHeight / unitsY));
    const bottomGap = Math.max(62, insets.bottom + Math.max(22, halfHeight / unitsY));
    const bottom = Math.max(top, rect.height - Math.min(rect.height * .44, bottomGap));
    const low = point.toWorld({ x: side, y: top });
    const high = point.toWorld({ x: rect.width - side, y: bottom });
    return planMediaDropPositions({
      count, anchor: point.placement, frame: { left: low.x, right: high.x, top: low.y, bottom: high.y },
      spacing: {
        x: Math.max(2 * halfWidth + 16, 172 * unitsX),
        y: Math.max(2 * halfHeight + 8, 72 * unitsY),
      },
      gridStep: surface.gridStep, allowTwoColumns: rect.width >= 520,
    });
  }

  function paintMarkers(points: readonly (Point & { label?: string })[], rect: DOMRect) {
    while (markers.length < points.length) {
      const marker = document.createElement('i');
      marker.className = 'ns-media-drop-mark';
      marker.setAttribute('aria-hidden', 'true');
      overlay.insertBefore(marker, hint);
      markers.push(marker);
    }
    const insetX = Math.min(MARK_RADIUS, rect.width / 2);
    const insetY = Math.min(MARK_RADIUS, rect.height / 2);
    markers.forEach((marker, index) => {
      const point = points[index];
      marker.hidden = !point;
      if (!point) return;
      marker.classList.toggle('is-numbered', Boolean(point.label));
      marker.style.left = `${Math.max(insetX, Math.min(rect.width - insetX, point.x))}px`;
      marker.style.top = `${Math.max(insetY, Math.min(rect.height - insetY, point.y))}px`;
      const label = point.label ?? '';
      if (marker.textContent !== label) marker.textContent = label;
    });
  }

  function indicate(event: DragEvent) {
    const data = event.dataTransfer;
    if (!data || !isFileDrag(data)) return;
    event.preventDefault();
    const target = targetAt(event);
    data.dropEffect = target && !target.surface.blocked ? 'copy' : 'none';
    if (!target) { clear(); return; }
    const { surface, rect, point } = target;
    activeCanvas = surface.canvas;
    if (theme !== surface.theme) {
      theme = surface.theme;
      applyThemeVars(overlay, getTheme(theme));
    }
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    const items = Array.from(data.items).filter(item => item.kind === 'file');
    const count = items.length || data.files.length;
    const batch = batchPositions(target, count);
    const batchPoints = batch?.map((position, index) => ({ ...point.toCanvas(position), label: String(index + 1) }));
    const inView = batchPoints?.filter(({ x, y }) =>
      x >= MARK_RADIUS && x <= rect.width - MARK_RADIUS && y >= MARK_RADIUS && y <= rect.height - MARK_RADIUS);
    const outside = (batchPoints?.length ?? 0) - (inView?.length ?? 0);
    const positions = surface.exact && !surface.blocked
      ? inView?.slice(0, MAX_PREVIEW_MARKS) ?? [point.toCanvas(point.placement)] : [];
    paintMarkers(positions, rect);
    const hintPoint = inView?.[0] ?? point.pointer;
    const centered = Math.max(hintPoint.x, rect.width - hintPoint.x) < (outside ? 220 : 182);
    hint.style.left = `${centered ? rect.width / 2 : hintPoint.x}px`;
    hint.style.top = `${hintPoint.y}px`;
    overlay.classList.toggle('is-blocked', Boolean(surface.blocked));
    hint.classList.toggle('is-on-left', hintPoint.x > rect.width / 2);
    hint.classList.toggle('is-centered', centered);
    hint.classList.toggle('is-above', (Boolean(batch) && hintPoint.y > (outside ? 80 : 45)) || hintPoint.y > rect.height - 52);
    hint.classList.toggle('is-wrapping', outside > 0);
    const type = items.length === 1 ? mediaTypeForFile('', items[0].type) : null;
    const description = count > 1 ? ` ${count} 个文件` : type ? MEDIA_NAMES[type] : '附件';
    const message = surface.blocked || (outside ? `添加${description} · ${outside} 个位置在视野外`
      : `松手添加${description}${surface.exact ? '' : ' · 按视图排列'}`);
    if (hint.textContent !== message) hint.textContent = message;
    overlay.hidden = false;
  }

  host.addEventListener('dragenter', indicate);
  host.addEventListener('dragover', event => {
    event.preventDefault();
    indicate(event);
  });
  host.addEventListener('dragleave', event => { if (event.target === activeCanvas) clear(); });
  host.addEventListener('drop', event => {
    event.preventDefault();
    const data = event.dataTransfer;
    clear();
    if (!data || !isFileDrag(data)) return;
    const target = targetAt(event);
    const files = Array.from(data.files);
    if (!target || target.surface.blocked || !files.length) return;
    const fileItems = Array.from(data.items).filter(item => item.kind === 'file');
    const folders = new Set(fileItems.flatMap((item, index) => item.webkitGetAsEntry?.()?.isDirectory ? [index] : []));
    const attachments = files.filter((_file, index) => !folders.has(index));
    if (folders.size) showToast(attachments.length ? '已跳过文件夹' : '请拖入文件夹里的附件', 'info');
    if (!attachments.length) return;
    const { owner, exact, gridStep } = target.surface;
    const positions = batchPositions(target, files.length)?.filter((_point, index) => !folders.has(index));
    onDrop(owner, attachments, { ...target.point.placement, fixed: exact, gridStep, positions });
  });
  window.addEventListener('dragend', clear);
  // Pointer input resumes when an external drag ends, even if the window missed dragleave.
  window.addEventListener('pointermove', () => { if (activeCanvas) clear(); }, { passive: true });
  window.addEventListener('keydown', event => { if (activeCanvas && event.key === 'Escape') clear(); });
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
}
