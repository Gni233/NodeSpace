import { imagePreviewSource, readImageFileRevision, type ReadImageFileStat } from './image-preview-cache';

const DEFAULT_MAX_ZOOM = 8;
const ZOOM_STEP = Math.SQRT2;

interface Point { x: number; y: number; }
interface ImageNeighbor { id: string; label: string; }
export type ImageReaderDirection = 'previous' | 'next';

interface ImageReaderBatchNavigation {
  read: () => { index: number; count: number; previous?: ImageNeighbor; next?: ImageNeighbor } | undefined;
  open: (id: string, direction: ImageReaderDirection) => void;
  focus?: ImageReaderDirection;
}

export interface ImageReaderNavigation {
  neighbors: readonly ImageNeighbor[];
  open: (id: string) => void;
  continuing?: boolean;
  batch?: ImageReaderBatchNavigation;
}

function readerButton(parent: HTMLElement, text: string, name: string, action: () => void) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'fg-media-reader-action';
  control.setAttribute('aria-label', name);
  control.textContent = text;
  control.addEventListener('click', action);
  parent.appendChild(control);
  return control;
}

function createBatchControls(navigation: ImageReaderBatchNavigation) {
  const controls = document.createElement('div');
  controls.className = 'fg-image-batch-navigation';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', '这批导入的图片');
  controls.addEventListener('keydown', event => event.stopPropagation());

  const step = (direction: ImageReaderDirection) => {
    const target = navigation.read()?.[direction];
    if (target) navigation.open(target.id, direction);
    else refresh();
  };
  const previous = readerButton(controls, '‹', '上一张导入图片', () => step('previous'));
  const progress = document.createElement('span');
  progress.className = 'fg-image-batch-progress';
  controls.appendChild(progress);
  const next = readerButton(controls, '›', '下一张导入图片', () => step('next'));

  function refresh() {
    const batch = navigation.read();
    controls.hidden = !batch?.previous && !batch?.next;
    previous.disabled = !batch?.previous;
    next.disabled = !batch?.next;
    progress.textContent = batch ? `${batch.index + 1} / ${batch.count}` : '';
  }

  refresh();
  return {
    controls,
    refresh,
    focus() {
      const requested = navigation.focus === 'previous' ? previous : navigation.focus === 'next' ? next : undefined;
      if (!requested || requested.disabled || controls.hidden) return false;
      requested.focus({ preventScroll: true });
      return true;
    },
  };
}

export function createImageReaderView(body: HTMLElement, label: string, navigation?: ImageReaderNavigation) {
  const stage = document.createElement('div');
  stage.className = 'fg-image-stage';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', '图片浏览区域');
  const image = document.createElement('img');
  image.alt = label;
  image.draggable = false;
  const status = document.createElement('p');
  status.className = 'fg-media-status';
  status.setAttribute('role', 'status');
  status.textContent = '正在加载图片…';
  stage.append(image, status);
  body.appendChild(stage);

  const tools = document.createElement('div');
  tools.className = 'fg-image-toolbar';
  const zoomControls = document.createElement('div');
  zoomControls.className = 'fg-image-zoom';
  zoomControls.setAttribute('role', 'group');
  zoomControls.setAttribute('aria-label', '图片缩放');
  const out = readerButton(zoomControls, '−', '缩小图片', () => magnify(zoom / ZOOM_STEP));
  const fit = readerButton(zoomControls, '适合', '适合窗口', resetFit);
  const into = readerButton(zoomControls, '+', '放大图片', () => magnify(zoom * ZOOM_STEP));
  tools.appendChild(zoomControls);
  const batch = navigation?.batch && createBatchControls(navigation.batch);

  if (navigation?.neighbors.length) {
    const connected = document.createElement('select');
    connected.className = 'fg-media-reader-action fg-image-neighbors';
    connected.setAttribute('aria-label', '相连图片');
    const prompt = new Option('相连图片', '', true, true);
    prompt.disabled = true;
    connected.add(prompt);
    for (const neighbor of navigation.neighbors) connected.add(new Option(neighbor.label, neighbor.id));
    connected.addEventListener('change', () => {
      const id = connected.value;
      connected.value = '';
      if (id) navigation.open(id);
    });
    tools.appendChild(connected);
  }

  let zoom = 1, maxZoom = DEFAULT_MAX_ZOOM, naturalWidth = 0, naturalHeight = 0;
  let fittedScale = 0;
  let offset: Point = { x: 0, y: 0 };
  // Keep the requested pan in source pixels, even if a new viewport temporarily fits the whole image.
  let readingView: { scale: number; pan: Point } | null = null;
  let disposed = false;
  const pointers = new Map<number, Point>();
  const observer = new ResizeObserver(render);
  observer.observe(stage);
  updateControls();

  function updateControls() {
    out.disabled = !naturalWidth || zoom === 1;
    into.disabled = !naturalWidth || zoom === maxZoom;
    fit.disabled = !readingView;
    const value = zoom === 1 ? '适合' : `${Math.round(100 * zoom)}%`;
    if (fit.textContent !== value) fit.textContent = value;
  }

  function render() {
    if (!naturalWidth || !stage.clientWidth || !stage.clientHeight) return;
    const width = stage.clientWidth, height = stage.clientHeight;
    fittedScale = Math.min(width / naturalWidth, height / naturalHeight, 1);
    // A long scan should reach its original pixel size even when fitted very small.
    maxZoom = Math.max(DEFAULT_MAX_ZOOM, 1 / fittedScale);
    zoom = readingView ? Math.max(1, Math.min(maxZoom, readingView.scale / fittedScale)) : 1;
    const scale = fittedScale * zoom;
    const fittedWidth = naturalWidth * fittedScale, fittedHeight = naturalHeight * fittedScale;
    const bound = (fitLength: number, length: number) => Math.max(0, (fitLength * zoom - length) / 2);
    const clamp = (value: number, max: number) => Math.max(-max, Math.min(max, value));
    offset = {
      x: clamp((readingView?.pan.x ?? 0) * scale, bound(fittedWidth, width)),
      y: clamp((readingView?.pan.y ?? 0) * scale, bound(fittedHeight, height)),
    };
    image.style.width = `${fittedWidth}px`;
    image.style.height = `${fittedHeight}px`;
    image.style.transform = `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${zoom})`;
    stage.classList.toggle('is-zoomed', zoom > 1);
    updateControls();
  }

  function resetFit() {
    readingView = null;
    render();
  }

  function magnify(next: number, from: Point = { x: 0, y: 0 }, to = from) {
    if (!fittedScale) return;
    const clamped = Math.max(1, Math.min(maxZoom, next));
    if (clamped === 1) {
      if (zoom > 1) resetFit();
      return;
    }
    const scale = fittedScale * clamped;
    const ratio = clamped / zoom;
    readingView = {
      scale,
      pan: { x: (to.x + (offset.x - from.x) * ratio) / scale, y: (to.y + (offset.y - from.y) * ratio) / scale },
    };
    render();
    readingView.pan = { x: offset.x / scale, y: offset.y / scale };
  }

  function point(event: MouseEvent): Point {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }

  function gesture() {
    const [a, b] = pointers.values();
    return b ? { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.hypot(a.x - b.x, a.y - b.y) }
      : { center: a, distance: 0 };
  }

  stage.addEventListener('wheel', event => {
    event.preventDefault();
    event.stopPropagation();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    magnify(zoom * Math.exp(-Math.max(-240, Math.min(240, delta)) * 0.003), point(event));
  }, { passive: false });
  stage.addEventListener('dblclick', event => {
    if (zoom > 1) resetFit();
    else magnify(2, point(event));
  });
  stage.addEventListener('pointerdown', event => {
    if (!naturalWidth || event.button !== 0 || pointers.size === 2) return;
    pointers.set(event.pointerId, point(event));
    stage.setPointerCapture?.(event.pointerId);
    stage.classList.add('is-grabbing');
  });
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, point(event));
    const after = gesture();
    const ratio = before.distance > 1 ? after.distance / before.distance : 1;
    magnify(zoom * ratio, before.center, after.center);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave'] as const) {
    stage.addEventListener(type, event => {
      if (type === 'pointerleave' && stage.hasPointerCapture?.(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (!pointers.size) stage.classList.remove('is-grabbing');
    });
  }
  stage.addEventListener('keydown', event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === '+' || event.key === '=') magnify(zoom * ZOOM_STEP);
    else if (event.key === '-') magnify(zoom / ZOOM_STEP);
    else if (event.key === '0') resetFit();
    else if (event.key === 'ArrowLeft') magnify(zoom, undefined, { x: 60, y: 0 });
    else if (event.key === 'ArrowRight') magnify(zoom, undefined, { x: -60, y: 0 });
    else if (event.key === 'ArrowUp') magnify(zoom, undefined, { x: 0, y: 60 });
    else if (event.key === 'ArrowDown') magnify(zoom, undefined, { x: 0, y: -60 });
    else return;
    event.preventDefault();
    event.stopPropagation();
  });

  const setStatus = (message: string) => { status.hidden = false; status.textContent = message; };
  image.addEventListener('error', () => setStatus('无法加载图像。'), { once: true });
  image.addEventListener('load', () => {
    naturalWidth = image.naturalWidth;
    naturalHeight = image.naturalHeight;
    status.hidden = true;
    stage.classList.add('is-ready');
    render();
  }, { once: true });

  function load(source: string) {
    if (disposed) return;
    const stat = (window as Window & { electronAPI?: { stat?: ReadImageFileStat } }).electronAPI?.stat;
    const file = stat && imagePreviewSource(source);
    if (!file?.path) {
      image.src = source;
      return;
    }
    void readImageFileRevision(file, stat).then(revision => {
      if (disposed) return;
      if (revision) image.src = revision.url;
      else setStatus('无法加载图像。');
    });
  }

  return {
    tools, setStatus, batchControls: batch?.controls, refreshNavigation: batch?.refresh,
    load,
    focus: () => { if (!batch?.focus()) stage.focus({ preventScroll: true }); },
    dispose: () => { disposed = true; observer.disconnect(); pointers.clear(); },
  };
}
