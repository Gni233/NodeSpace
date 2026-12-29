import './canvas-overview-panel.css';
import { bindOverviewHold } from './canvas-overview-hold';
import { createOverviewProjection, isOverviewViewpointCurrent, overviewCameraMarks, placeOverviewLandmarks, projectOverviewViewpoints,
  separateOverviewCompanionMark, type OverviewBounds, type OverviewCameraMark, type OverviewLandmark, type OverviewNode,
  type OverviewProjection, type OverviewViewpointDisplay } from './canvas-overview';
import type { EdgePoint, SemanticEdgeRoute } from './semantic-edge-grammar';

export interface CanvasOverviewScene<Owner> {
  readonly owner: Owner;
  readonly nodes: readonly OverviewNode[];
  readonly routes: readonly SemanticEdgeRoute[];
  readonly landmarks: readonly OverviewLandmark[];
  readonly paper: string;
  readonly edgeColor: string;
  readonly fontFamily: string;
  readonly viewpointDocument?: object;
  readonly viewpoints?: readonly OverviewViewpointDisplay[];
  readonly canEditViewpoints?: boolean;
  readonly viewpointSplit?: { label: string; busy: boolean };
}

export type OverviewTravel = 'jump' | 'peek' | 'scrub';
export interface OverviewComparison {
  readonly active: string;
  readonly peers: readonly { label: string; bounds: OverviewBounds }[];
}

export function createCanvasOverviewPanel<Owner>(host: HTMLElement, trigger: HTMLButtonElement,
  actions: {
    move: (owner: Owner, point: EdgePoint, travel: OverviewTravel, focus: HTMLElement | null) => boolean;
    finishPeek: (restoreFocus: boolean) => void;
    returnToOrigin: () => void;
    goToViewpoint: (owner: Owner, id: string, focus: HTMLElement | null) => boolean;
    openViewpointBeside: (owner: Owner, id: string) => Promise<void>;
    nameViewpoint: (owner: Owner, id?: string) => Promise<void>;
    removeViewpoint: (owner: Owner, id: string) => Promise<void>;
    didClose: () => void;
  }) {
  const panel = document.createElement('section');
  panel.id = 'ns-canvas-overview';
  panel.className = 'ns-canvas-overview';
  panel.setAttribute('aria-labelledby', 'ns-canvas-overview-heading');
  panel.hidden = true;
  panel.innerHTML = `
    <header>
      <h2 id="ns-canvas-overview-heading">全局视图</h2>
      <span class="ns-canvas-overview-peeking" role="status" hidden>松开回原位</span>
      <button class="ns-canvas-overview-return" type="button" aria-keyshortcuts="Backspace" hidden>回刚才的位置</button>
      <button class="ns-canvas-overview-labels" type="button" aria-pressed="true" hidden>地标</button>
      <button class="ns-canvas-overview-close" type="button" aria-label="关闭全局视图">×</button>
    </header>
    <div class="ns-canvas-overview-map" tabindex="0" role="group" aria-label="图的地图，方向键移动视野，Home 回到图中央，退格键回刚才的位置">
      <canvas aria-hidden="true"></canvas>
      <div class="ns-canvas-overview-camera ns-canvas-overview-origin" aria-hidden="true" hidden></div>
      <div class="ns-canvas-overview-camera" aria-hidden="true" hidden></div>
      <div class="ns-overview-comparison-marks" aria-hidden="true"></div>
      <div class="ns-canvas-overview-landmarks"></div>
      <p class="ns-canvas-overview-empty" hidden>这张图还没有可定位的节点</p>
      <div class="ns-overview-pins" aria-hidden="true"></div>
    </div>
    <ul class="ns-overview-comparison-key" aria-label="分屏视野" hidden></ul>
    <div class="ns-overview-viewpoints" hidden>
      <ul class="ns-overview-viewpoints-list" aria-label="观察点" hidden></ul>
      <div class="ns-overview-viewpoints-tools">
        <button class="ns-overview-viewpoint-add" type="button">记下取景</button>
        <button class="ns-overview-viewpoint-manage" type="button" aria-pressed="false" hidden>管理</button>
      </div>
    </div>`;
  host.append(panel);
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');
  const labels = panel.querySelector<HTMLButtonElement>('.ns-canvas-overview-labels')!;
  const close = panel.querySelector<HTMLButtonElement>('.ns-canvas-overview-close')!;
  const returnButton = panel.querySelector<HTMLButtonElement>('.ns-canvas-overview-return')!;
  const peekHint = panel.querySelector<HTMLElement>('.ns-canvas-overview-peeking')!;
  const map = panel.querySelector<HTMLElement>('.ns-canvas-overview-map')!;
  const cameraMark = panel.querySelector<HTMLElement>('.ns-canvas-overview-camera:not(.ns-canvas-overview-origin)')!;
  const originMark = panel.querySelector<HTMLElement>('.ns-canvas-overview-origin')!;
  const peerMarks = panel.querySelector<HTMLElement>('.ns-overview-comparison-marks')!;
  const comparisonKey = panel.querySelector<HTMLUListElement>('.ns-overview-comparison-key')!;
  const markers = panel.querySelector<HTMLElement>('.ns-canvas-overview-landmarks')!;
  const empty = panel.querySelector<HTMLElement>('.ns-canvas-overview-empty')!;
  const viewpoints = panel.querySelector<HTMLElement>('.ns-overview-viewpoints')!;
  const viewList = panel.querySelector<HTMLUListElement>('.ns-overview-viewpoints-list')!;
  const addView = panel.querySelector<HTMLButtonElement>('.ns-overview-viewpoint-add')!;
  const manageViews = panel.querySelector<HTMLButtonElement>('.ns-overview-viewpoint-manage')!;
  const pins = panel.querySelector<HTMLElement>('.ns-overview-pins')!;
  const canvas = panel.querySelector('canvas')!;
  const context = canvas.getContext('2d')!;

  let returnFocus: HTMLElement = trigger;
  let showLabels = true;
  let scene: CanvasOverviewScene<Owner> | null = null;
  let camera: OverviewBounds | undefined;
  let cameraScale = 1;
  let origin: OverviewBounds | undefined;
  let comparison: OverviewComparison | undefined;
  let keyLabels = '';
  const peerElements = new Map<string, HTMLElement>();
  let painted: { scene: CanvasOverviewScene<Owner>; projection: OverviewProjection } | null = null;
  let frame = 0;
  let size = { width: 0, height: 0 };
  const landmarkButtons = new Map<string, HTMLButtonElement>();
  const viewButtons = new Map<string, { row: HTMLLIElement; jump: HTMLButtonElement; rename: HTMLButtonElement;
    remove: HTMLButtonElement; beside: HTMLButtonElement; pin: HTMLElement }>();
  let projectedViews: ReturnType<typeof projectOverviewViewpoints> = [];
  let managing = false;

  function renderViewpoints() {
    const items = scene?.viewpoints ?? [];
    const canEdit = scene?.canEditViewpoints === true;
    const split = scene?.viewpointSplit;
    if ((!canEdit && !split) || !items.length) managing = false;
    const hasFocus = viewpoints.contains(document.activeElement);
    viewpoints.hidden = !canEdit && !items.length;
    viewpoints.classList.toggle('is-managing', managing);
    addView.hidden = !canEdit;
    manageViews.hidden = (!canEdit && !split) || !items.length;
    const managementLabel = managing ? '完成' : '管理';
    if (manageViews.textContent !== managementLabel) {
      manageViews.textContent = managementLabel;
      manageViews.setAttribute('aria-pressed', String(managing));
    }
    viewList.hidden = !items.length;
    const retained = new Set(items.map(view => view.id));
    for (const [id, entry] of viewButtons) {
      if (retained.has(id)) continue;
      entry.row.remove();
      entry.pin.remove();
      viewButtons.delete(id);
    }
    let nextRow = viewList.firstElementChild;
    for (const view of items) {
      const id = view.id;
      let entry = viewButtons.get(id);
      if (!entry) {
        const row = document.createElement('li');
        const jump = document.createElement('button');
        const rename = document.createElement('button');
        const remove = document.createElement('button');
        const beside = document.createElement('button');
        const pin = document.createElement('span');
        jump.type = rename.type = remove.type = beside.type = 'button';
        jump.className = 'ns-overview-viewpoint-jump';
        rename.className = remove.className = 'ns-overview-viewpoint-edit';
        beside.className = 'ns-overview-viewpoint-beside';
        rename.textContent = '改名';
        remove.textContent = '删除';
        pin.dataset.viewpoint = id;
        jump.onclick = () => { if (scene) actions.goToViewpoint(scene.owner, id, jump); };
        rename.onclick = () => { if (scene) void actions.nameViewpoint(scene.owner, id); };
        remove.onclick = () => { if (scene) void actions.removeViewpoint(scene.owner, id); };
        beside.onclick = () => { if (scene) void actions.openViewpointBeside(scene.owner, id); };
        jump.addEventListener('focus', () => pin.classList.add('is-focused'));
        jump.addEventListener('blur', () => pin.classList.remove('is-focused'));
        jump.addEventListener('pointerenter', () => pin.classList.add('is-hovered'));
        jump.addEventListener('pointerleave', () => pin.classList.remove('is-hovered'));
        row.append(jump, beside, rename, remove);
        pins.append(pin);
        entry = { row, jump, rename, remove, beside, pin };
        viewButtons.set(id, entry);
      }
      const { row, jump, rename, remove, beside, pin } = entry;
      if (row !== nextRow) viewList.insertBefore(row, nextRow);
      nextRow = row.nextElementSibling;
      if (jump.textContent !== view.name) {
        jump.textContent = jump.title = view.name;
        rename.setAttribute('aria-label', `给「${view.name}」改名`);
        remove.setAttribute('aria-label', `删除「${view.name}」`);
      }
      const following = Boolean(view.anchorName);
      const missing = Boolean(view.anchor && !following);
      const description = following ? `${view.name}，随「${view.anchorName}」移动`
        : missing ? `${view.name}，使用最近保存的位置` : view.name;
      if (jump.getAttribute('aria-label') !== description) jump.setAttribute('aria-label', description);
      jump.classList.toggle('is-following', following);
      jump.classList.toggle('is-missing-anchor', missing);
      pin.classList.toggle('is-following', following);
      pin.classList.toggle('is-missing-anchor', missing);
      rename.hidden = remove.hidden = !managing || !canEdit;
      beside.hidden = !managing || !split;
      if (split) {
        const label = `${split.label}打开`;
        const description = `在${split.label}打开「${view.name}」`;
        if (beside.textContent !== label) beside.textContent = label;
        if (beside.getAttribute('aria-label') !== description) beside.setAttribute('aria-label', description);
        beside.setAttribute('aria-disabled', String(split.busy));
      }
      const current = Boolean(camera && isOverviewViewpointCurrent(view, camera, cameraScale));
      if (current && !jump.hasAttribute('aria-current')) jump.setAttribute('aria-current', 'location');
      else if (!current && jump.hasAttribute('aria-current')) jump.removeAttribute('aria-current');
      pin.classList.toggle('is-current', current);
    }
    if (hasFocus && (!viewpoints.contains(document.activeElement) || (document.activeElement as HTMLElement).hidden) && !panel.hidden) {
      (addView.hidden ? map : addView).focus({ preventScroll: true });
    }
  }

  function mapPosition(point: EdgePoint, clamp = false) {
    if (!painted) return null;
    const { left, top, width, height } = map.getBoundingClientRect();
    if (!width || !height) return null;
    const projection = painted.projection;
    let x = (point.x - left) * projection.width / width;
    let y = (point.y - top) * projection.height / height;
    if (clamp) {
      x = Math.max(0, Math.min(projection.width, x));
      y = Math.max(0, Math.min(projection.height, y));
    }
    return { owner: painted.scene.owner, point: projection.toWorld({ x, y }) };
  }

  const hold = bindOverviewHold(map, {
    preview: (point, focus, dragging) => {
      const target = mapPosition(point, dragging);
      return Boolean(target && actions.move(target.owner, target.point, dragging ? 'scrub' : 'peek', focus));
    },
    finish: actions.finishPeek,
  });

  function renderLabels() {
    const boxes = painted && showLabels ? placeOverviewLandmarks(painted.scene.landmarks, painted.scene.nodes,
      painted.projection, name => context.measureText(name).width, projectedViews) : [];
    const retained = new Set<string>();
    for (const { landmark, left, top, right } of boxes) {
      retained.add(landmark.id);
      let button = landmarkButtons.get(landmark.id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        landmarkButtons.set(landmark.id, button);
        markers.append(button);
      }
      const owner = painted!.scene.owner;
      if (button.textContent !== landmark.name) button.textContent = button.title = landmark.name;
      button.style.left = `${left}px`;
      button.style.top = `${top}px`;
      button.style.width = `${right - left}px`;
      button.onclick = event => actions.move(owner, landmark, 'jump', hold.originFocus(Boolean(event.detail)));
    }
    for (const [id, button] of landmarkButtons) {
      if (retained.has(id)) continue;
      if (document.activeElement === button && !panel.hidden) map.focus({ preventScroll: true });
      button.remove();
      landmarkButtons.delete(id);
    }
  }

  function renderGraph(width: number, height: number, dpr: number) {
    const pixelsWide = Math.max(1, Math.round(width * dpr)), pixelsHigh = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    context.resetTransform();
    context.clearRect(0, 0, pixelsWide, pixelsHigh);
    canvas.dataset.dpr = String(dpr);
    const geometry = scene?.nodes.length ? scene.nodes : (scene?.viewpoints ?? []).map(view => ({
      x: view.centerX, y: view.centerY, radius: 0, color: scene!.edgeColor,
    }));
    const projection = scene && createOverviewProjection(geometry, scene.routes, width, height);
    painted = scene && projection ? { scene, projection } : null;
    projectedViews = painted ? projectOverviewViewpoints(painted.scene.viewpoints ?? [], painted.projection) : [];
    for (const entry of viewButtons.values()) entry.pin.hidden = !painted;
    for (const { view, x, y } of projectedViews) {
      const pin = viewButtons.get(view.id)?.pin;
      if (!pin) continue;
      pin.style.left = `${x.toFixed(2)}px`;
      pin.style.top = `${y.toFixed(2)}px`;
    }
    empty.hidden = Boolean(painted);
    labels.hidden = !scene?.landmarks.length;
    const paper = scene?.paper ?? 'var(--ns-panel)';
    if (map.style.getPropertyValue('--ns-map-paper') !== paper) map.style.setProperty('--ns-map-paper', paper);
    if (painted) {
      const project = painted.projection.toMap;
      const { nodes, routes, edgeColor } = painted.scene;
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.lineWidth = .8;
      context.strokeStyle = edgeColor;
      context.globalAlpha = .62;
      context.beginPath();
      for (const route of routes) {
        const start = project(route.start), end = project(route.end);
        context.moveTo(start.x, start.y);
        if (route.kind === 'quadratic') {
          const control = project(route.control);
          context.quadraticCurveTo(control.x, control.y, end.x, end.y);
        } else if (route.kind === 'cubic') {
          const first = project(route.control1), second = project(route.control2);
          context.bezierCurveTo(first.x, first.y, second.x, second.y, end.x, end.y);
        } else context.lineTo(end.x, end.y);
      }
      context.stroke();
      context.globalAlpha = 1;
      for (const node of nodes) {
        const point = project(node);
        const radius = Math.max(1.7, Math.min(4.1, node.radius * painted.projection.scale));
        context.fillStyle = node.color;
        context.beginPath();
        context.arc(point.x, point.y, radius, 0, Math.PI * 2);
        context.fill();
      }
      context.font = `500 11px ${painted.scene.fontFamily}`;
    }
    renderLabels();
  }

  function renderCameraMark(element: HTMLElement, marks?: OverviewCameraMark) {
    element.hidden = !marks;
    if (!marks) return;
    element.classList.toggle('is-off-map', Boolean(marks.point));
    if (marks.point) {
      Object.assign(element.style, { left: `${marks.point.x - 3}px`, top: `${marks.point.y - 3}px`, width: '6px', height: '6px' });
    } else if (marks.bounds) {
      const { left, top, right, bottom } = marks.bounds;
      Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    }
  }

  function renderComparison(active?: OverviewCameraMark, previous?: OverviewCameraMark) {
    const mapProjection = painted?.projection;
    const peers = mapProjection ? comparison?.peers ?? [] : [];
    const seen = [active, previous].filter((mark): mark is OverviewCameraMark => Boolean(mark));
    const present = new Set<string>();
    if (mapProjection) for (const peer of peers) {
      present.add(peer.label);
      let element = peerElements.get(peer.label);
      if (!element) {
        element = document.createElement('span');
        element.className = 'ns-canvas-overview-camera ns-overview-peer';
        element.dataset.pane = peer.label;
        peerMarks.append(element);
        peerElements.set(peer.label, element);
      }
      const mark = overviewCameraMarks(peer.bounds, mapProjection);
      renderCameraMark(element, separateOverviewCompanionMark(mark, seen, mapProjection));
      seen.push(mark);
    }
    for (const [label, element] of peerElements) {
      if (present.has(label)) continue;
      element.remove();
      peerElements.delete(label);
    }
    comparisonKey.hidden = !peers.length;
    const entries = peers.length ? [comparison!.active + '（当前）', ...peers.map(peer => peer.label)] : [];
    const labels = entries.join('\n');
    if (labels !== keyLabels) {
      keyLabels = labels;
      comparisonKey.replaceChildren(...entries.map((label, index) => {
        const item = document.createElement('li');
        item.textContent = label;
        if (!index) item.setAttribute('aria-current', 'true');
        return item;
      }));
    }
  }

  function requestPaint() {
    if (!frame && !panel.hidden) frame = requestAnimationFrame(() => {
      frame = 0;
      const { width, height } = size;
      const dpr = window.devicePixelRatio || 1;
      renderViewpoints();
      if (!painted || scene !== painted.scene || painted.projection.width !== width || painted.projection.height !== height
        || canvas.dataset.dpr !== String(dpr)) renderGraph(width, height, dpr);
      const originShape = painted && origin ? overviewCameraMarks(origin, painted.projection) : undefined;
      const activeShape = painted && camera ? overviewCameraMarks(camera, painted.projection) : undefined;
      renderCameraMark(originMark, originShape);
      renderCameraMark(cameraMark, activeShape);
      renderComparison(activeShape, originShape);
    });
  }

  function hide(restoreFocus = false) {
    if (panel.hidden) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    hold.cancel();
    trigger.setAttribute('aria-expanded', 'false');
    cancelAnimationFrame(frame);
    frame = 0;
    scene = painted = null;
    camera = origin = undefined;
    comparison = undefined;
    returnButton.hidden = peekHint.hidden = true;
    context.clearRect(0, 0, canvas.width, canvas.height);
    projectedViews = [];
    renderViewpoints();
    renderLabels();
    renderComparison();
    actions.didClose();
    if (restoreFocus && hadFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
  }

  close.onclick = () => hide(true);
  addView.onclick = () => { if (scene) void actions.nameViewpoint(scene.owner); };
  manageViews.onclick = () => { managing = !managing; renderViewpoints(); };
  returnButton.onclick = actions.returnToOrigin;
  labels.onclick = () => {
    showLabels = !showLabels;
    labels.setAttribute('aria-pressed', String(showLabels));
    renderLabels();
  };
  map.addEventListener('click', event => {
    if (!event.detail || (event.target as HTMLElement).closest('button')) return;
    const target = mapPosition({ x: event.clientX, y: event.clientY });
    if (!target || !painted) return;
    const point = painted.projection.toMap(target.point);
    const hits = projectedViews.map(pin => ({ id: pin.view.id, distance: Math.hypot(pin.x - point.x, pin.y - point.y) }))
      .filter(pin => pin.distance <= 9).sort((a, b) => a.distance - b.distance);
    if (hits[0] && (!hits[1] || hits[1].distance - hits[0].distance > 2)) {
      actions.goToViewpoint(target.owner, hits[0].id, hold.originFocus(true));
    } else if (hits[0]) viewButtons.get(hits[0].id)?.jump.focus({ preventScroll: true });
    else actions.move(target.owner, target.point, 'jump', hold.originFocus(true));
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (managing) { managing = false; renderViewpoints(); manageViews.focus({ preventScroll: true }); return; }
      if (!hold.cancel(true)) hide(true);
      return;
    }
    if (event.target !== map || !painted || !camera) return;
    if (event.key === 'Backspace' && !returnButton.hidden) {
      event.preventDefault();
      actions.returnToOrigin();
      return;
    }
    const step = event.shiftKey ? 32 : 12;
    const offsets: Record<string, EdgePoint> = {
      ArrowLeft: { x: -step, y: 0 }, ArrowUp: { x: 0, y: -step },
      ArrowRight: { x: step, y: 0 }, ArrowDown: { x: 0, y: step },
    };
    const offset = offsets[event.key];
    if (!offset && event.key !== 'Home') return;
    event.preventDefault();
    const projection = painted.projection;
    const center = projection.toMap({ x: (camera.left + camera.right) / 2, y: (camera.top + camera.bottom) / 2 });
    const point = offset ? { x: Math.max(1, Math.min(projection.width - 1, center.x + offset.x)),
      y: Math.max(1, Math.min(projection.height - 1, center.y + offset.y)) } : { x: projection.width / 2, y: projection.height / 2 };
    actions.move(painted.scene.owner, projection.toWorld(point), 'jump', map);
  });
  new ResizeObserver(([entry]) => {
    size = entry.contentRect;
    requestPaint();
  }).observe(map);

  return {
    element: panel,
    get open() { return !panel.hidden; },
    show(origin: HTMLElement) {
      returnFocus = origin;
      panel.hidden = false;
      size = map.getBoundingClientRect();
      trigger.setAttribute('aria-expanded', 'true');
      map.focus({ preventScroll: true });
      requestPaint();
    },
    hide,
    cancelHold: () => hold.cancel(),
    setOrigin(next: OverviewBounds | undefined, peeking: boolean) {
      const returnHadFocus = document.activeElement === returnButton;
      origin = next;
      peekHint.hidden = !peeking;
      returnButton.hidden = !origin || peeking;
      addView.disabled = peeking;
      if (returnHadFocus && returnButton.hidden && !panel.hidden) map.focus({ preventScroll: true });
      requestPaint();
    },
    present(next: CanvasOverviewScene<Owner>, nextCamera: OverviewBounds, scale: number, nextComparison?: OverviewComparison) {
      if (scene?.viewpointDocument !== next.viewpointDocument) managing = false;
      scene = next; camera = nextCamera; cameraScale = scale; comparison = nextComparison; requestPaint();
    },
    updateCamera(nextCamera: OverviewBounds, scale: number) { camera = nextCamera; cameraScale = scale; requestPaint(); },
    updateComparison(nextComparison?: OverviewComparison) {
      if (!comparison && !nextComparison) return;
      comparison = nextComparison;
      requestPaint();
    },
  };
}
