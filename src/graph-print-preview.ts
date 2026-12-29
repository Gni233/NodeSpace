import './graph-print-preview.css';
import { composeGraphPrint, cropGraphPrintScene, drawGraphPrint, graphPrintSize, type GraphPrintComposition, type GraphPrintFormat, type GraphPrintFormulaArtwork, type GraphPrintScene } from './graph-print';
import { graphPrintFile, graphPrintFormulaUrls, loadGraphPrintFormulaImages, type GraphPrintFileType } from './graph-print-export';
import { graphPrintTargets, hitGraphPrintTarget, stepGraphPrintTarget, type GraphPrintTarget } from './graph-print-targets';
import { nodeTitleMathHtml } from './node-title-math';
import { safIsAvailable, safSaveGraphPrint } from './saf-bridge';
import { backupFileStem } from './space-backup-ui';
import type { SavedGraphPrint } from './graph-print-store';
import type { GraphPrintOpening, GraphPrintOpeningResult } from './graph-print-workbench';

export interface GraphPrintRetake {
  scene: GraphPrintScene;
  retained: ReadonlySet<string>;
  missing: number;
  hidden: number;
  keepPage: (page: GraphPrintComposition) => Promise<void>;
}

interface SavedPrintActions {
  coverSelected: boolean;
  setCover: () => Promise<boolean>;
  openGraph: (view: GraphPrintOpening, bounds: () => DOMRectReadOnly, current: () => boolean) => Promise<GraphPrintOpeningResult>;
  retake: (current: () => boolean) => Promise<GraphPrintRetake | Exclude<GraphPrintOpeningResult, 'opened'>>;
}

type ReadingSession = { mode: 'read'; page: SavedGraphPrint; actions: SavedPrintActions;
  formulaImages?: ReadonlyMap<string, HTMLImageElement> };
type PrintSession =
  | { mode: 'compose'; scene: GraphPrintScene; keepPage: (page: GraphPrintComposition) => Promise<void>; kept?: string;
      retake?: { source: ReadingSession; capture: GraphPrintRetake; selected: Set<string> } }
  | ReadingSession;

export function createGraphPrintPreview(host: HTMLElement) {
  const element = document.createElement('dialog');
  element.className = 'ns-print-preview';
  element.setAttribute('aria-labelledby', 'ns-print-title');
  const header = document.createElement('header');
  const heading = document.createElement('div');
  const title = document.createElement('h2');
  title.id = 'ns-print-title';
  title.textContent = '取图预览';
  const count = document.createElement('small');
  count.setAttribute('aria-live', 'polite');
  heading.append(title, count);

  const formats = document.createElement('div');
  formats.className = 'ns-print-formats';
  formats.setAttribute('role', 'group');
  formats.setAttribute('aria-label', '构图比例');
  const formatButtons = new Map<GraphPrintFormat, HTMLButtonElement>();
  for (const [value, label] of [['landscape', '横幅'], ['square', '方幅']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => {
      if (format === value) return;
      format = value;
      changed();
      refresh();
    };
    formats.append(button);
    formatButtons.set(value, button);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'ns-print-close';
  close.onclick = closePrint;
  header.append(heading, formats, close);

  const figure = document.createElement('figure');
  const sheet = document.createElement('div');
  sheet.className = 'ns-print-sheet';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  const nodeTargets = document.createElement('div');
  nodeTargets.className = 'ns-print-node-targets';
  nodeTargets.setAttribute('role', 'group');
  nodeTargets.setAttribute('aria-label', '图页节点，可用方向键选择');
  nodeTargets.hidden = true;
  sheet.append(canvas, nodeTargets);
  figure.append(sheet);
  const field = document.createElement('label');
  field.className = 'ns-print-caption';
  const label = document.createElement('span');
  label.textContent = '题注';
  const caption = document.createElement('input');
  caption.type = 'text';
  caption.maxLength = 140;
  caption.placeholder = '给这部分图加一句说明';
  field.append(label, caption);
  const neighbors = document.createElement('details');
  neighbors.className = 'ns-print-neighbors';
  const neighborSummary = document.createElement('summary');
  const neighborChoices = document.createElement('fieldset');
  neighborChoices.setAttribute('aria-label', '要纳入图页的相连节点');
  neighbors.append(neighborSummary, neighborChoices);
  const returnActions = document.createElement('div');
  returnActions.className = 'ns-print-return-actions';
  returnActions.setAttribute('role', 'group');
  returnActions.setAttribute('aria-label', '回到原图');
  const viewButtons = new Map<GraphPrintOpening, HTMLButtonElement>();
  for (const [view, title] of [['saved', '按原取景打开'], ['current', '按当前节点打开'], ['full', '打开整图']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.onclick = () => { void returnToGraph(view); };
    returnActions.append(button);
    viewButtons.set(view, button);
  }
  const retake = document.createElement('button');
  retake.type = 'button';
  retake.className = 'ns-print-retake';
  retake.textContent = '再次取图';
  retake.onclick = () => { void retakePage(); };
  returnActions.append(retake);
  const footer = document.createElement('footer');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const keep = document.createElement('button');
  keep.type = 'button';
  keep.className = 'ns-print-keep';
  keep.textContent = '留在主界面';
  keep.onclick = () => { void leavePage(); };
  const cover = document.createElement('button');
  cover.type = 'button';
  cover.className = 'ns-print-set-cover';
  cover.onclick = () => { void setCover(); };
  const png = document.createElement('button');
  png.type = 'button';
  png.textContent = '保存 PNG';
  png.onclick = () => { void save('png'); };
  const html = document.createElement('button');
  html.type = 'button';
  html.textContent = '保存离线页';
  html.onclick = () => { void save('html'); };
  footer.append(status, keep, cover, png, html);
  element.append(header, figure, neighbors, field, returnActions, footer);
  host.append(element);

  let session: PrintSession | null = null;
  let format: GraphPrintFormat = 'landscape';
  let returnFocus: HTMLElement | null = null;
  let frame: number | undefined;
  let resolutionQuery: MediaQueryList | undefined;
  let observedPixelRatio = 0;
  let saving = false;
  let returning = false;
  let preparing = false;
  let formulaArtwork: ReadonlyMap<string, GraphPrintFormulaArtwork> | undefined;
  let formulaImages: ReadonlyMap<string, HTMLImageElement> | undefined;
  let targets: GraphPrintTarget[] = [];
  const targetButtons = new Map<GraphPrintTarget, HTMLButtonElement>();
  let activeTarget: GraphPrintTarget | undefined;
  let pointed: HTMLButtonElement | undefined;
  let pointerType = 'mouse';
  const nodeHint = '点图中的节点回到原图';
  const compositionKey = () => JSON.stringify([format, caption.value.trim(),
    session?.mode === 'compose' && session.retake ? [...session.retake.selected].sort() : []]);
  const syncButtons = () => {
    const kept = session?.mode === 'compose' && session.kept === compositionKey();
    png.disabled = html.disabled = preparing || saving || returning;
    keep.disabled = preparing || saving || returning || kept;
    keep.textContent = kept ? '已留在主界面' : '留在主界面';
    const chosen = session?.mode === 'read' && session.actions.coverSelected;
    cover.disabled = preparing || saving || returning || chosen;
    cover.textContent = chosen ? '已设为封面' : '设为封面';
    for (const button of viewButtons.values()) button.disabled = saving || returning;
    retake.disabled = preparing || saving || returning;
    neighborChoices.disabled = preparing || saving || returning;
    nodeTargets.hidden = preparing || targets.length === 0;
    nodeTargets.setAttribute('aria-disabled', String(saving || returning));
  };
  const changed = () => { if (!saving && !preparing) status.textContent = ''; syncButtons(); };
  const refresh = () => {
    if (!session) return;
    for (const [value, button] of formatButtons) button.setAttribute('aria-pressed', String(format === value));
    const { width, height } = session.mode === 'read' ? session.page.composition : graphPrintSize(format);
    const resolution = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(width * resolution);
    canvas.height = Math.round(height * resolution);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (preparing) {
      ctx.fillStyle = (session.mode === 'read' ? session.page.composition : session.scene).palette.paper;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const page = session.mode === 'read' ? session.page.composition
      : composeGraphPrint(session.scene, caption.value, format, (text, font) => {
        if (ctx.font !== font) ctx.font = font;
        return ctx.measureText(text).width;
      }, formulaArtwork, session.retake?.source.page.composition);
    ctx.scale(canvas.width / width, canvas.height / height);
    drawGraphPrint(ctx, page, formulaImages);
    const description = page.caption;
    canvas.setAttribute('aria-label', description ? `${description}，${count.textContent}` : `图的局部，${count.textContent}`);
    return page;
  };
  const queueRefresh = () => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => { frame = undefined; refresh(); });
  };

  function syncDisplayResolution() {
    if (!element.open) return;
    const ratio = window.devicePixelRatio || 1;
    if (resolutionQuery && observedPixelRatio === ratio) return;
    if (resolutionQuery) {
      resolutionQuery.removeEventListener('change', syncDisplayResolution);
      queueRefresh();
    }
    observedPixelRatio = ratio;
    resolutionQuery = window.matchMedia(`(resolution: ${ratio}dppx)`);
    resolutionQuery.addEventListener('change', syncDisplayResolution);
  }

  function activateTarget(target: GraphPrintTarget) {
    if (activeTarget) targetButtons.get(activeTarget)!.tabIndex = -1;
    activeTarget = target;
    targetButtons.get(target)!.tabIndex = 0;
  }

  function installTargets(page?: GraphPrintComposition) {
    nodeTargets.replaceChildren();
    targetButtons.clear();
    activeTarget = undefined;
    pointed = undefined;
    nodeTargets.classList.remove('is-pointing');
    targets = page ? graphPrintTargets(page).sort((a, b) => a.y - b.y || a.x - b.x) : [];
    if (!page) return;
    nodeTargets.style.setProperty('--ns-print-accent', page.palette.accent);
    for (const [index, target] of targets.entries()) {
      const button = document.createElement('button');
      const { body } = target;
      const width = body.kind === 'circle' ? body.radius * 2 : body.width;
      const height = body.kind === 'circle' ? body.radius * 2 : body.height;
      button.className = 'ns-print-node-target';
      button.type = 'button';
      button.tabIndex = -1;
      button.setAttribute('aria-label', `打开「${target.label?.trim() || `节点 ${index + 1}`}」`);
      button.classList.toggle('is-circle', body.kind === 'circle');
      button.style.left = `${target.x / page.width * 100}%`;
      button.style.top = `${target.y / page.height * 100}%`;
      button.style.width = `${width / page.width * 100}%`;
      button.style.height = `${height / page.height * 100}%`;
      button.onfocus = () => activateTarget(target);
      button.onclick = () => { void returnToGraph({ nodeId: target.nodeId }); };
      targetButtons.set(target, button);
      nodeTargets.append(button);
    }
    if (targets[0]) activateTarget(targets[0]);
  }

  const targetAt = (event: MouseEvent, type: string) => {
    if (session?.mode !== 'read' || preparing || saving || returning) return;
    const { width, height } = session.page.composition;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom) return;
    const x = (event.clientX - rect.left) * width / rect.width;
    const y = (event.clientY - rect.top) * height / rect.height;
    return hitGraphPrintTarget(targets, x, y, (type === 'touch' ? 16 : 4) * width / rect.width);
  };
  const pointTarget = (target?: GraphPrintTarget) => {
    const button = target && targetButtons.get(target);
    if (pointed === button) return;
    pointed?.classList.remove('is-pointed');
    pointed = button;
    pointed?.classList.add('is-pointed');
    nodeTargets.classList.toggle('is-pointing', Boolean(pointed));
  };
  nodeTargets.onpointermove = event => {
    if (event.pointerType !== 'touch') pointTarget(targetAt(event, event.pointerType));
  };
  nodeTargets.onpointerleave = () => pointTarget();
  nodeTargets.onpointerdown = event => { pointerType = event.pointerType; };
  nodeTargets.onclick = event => {
    if (event.target !== nodeTargets) return;
    const target = targetAt(event, pointerType);
    const button = target && targetButtons.get(target);
    if (!button) return;
    pointTarget(target);
    button.focus({ preventScroll: true });
    button.click();
  };
  nodeTargets.onkeydown = event => {
    if (!activeTarget || saving || returning) return;
    let target: GraphPrintTarget | undefined;
    switch (event.key) {
      case 'ArrowLeft': target = stepGraphPrintTarget(targets, activeTarget, -1, 0); break;
      case 'ArrowRight': target = stepGraphPrintTarget(targets, activeTarget, 1, 0); break;
      case 'ArrowUp': target = stepGraphPrintTarget(targets, activeTarget, 0, -1); break;
      case 'ArrowDown': target = stepGraphPrintTarget(targets, activeTarget, 0, 1); break;
      case 'Home': target = targets[0]; break;
      case 'End': target = targets[targets.length - 1]; break;
      default: return;
    }
    event.preventDefault();
    if (target) targetButtons.get(target)!.focus({ preventScroll: true });
  };

  async function withPage(waiting: string, action: (page: GraphPrintComposition) => Promise<string>) {
    if (!element.open || !session || preparing || saving || returning) return;
    const source = session;
    const page = refresh();
    if (!page) { status.textContent = '当前图页无法保存'; return; }
    const report = (message: string) => { if (element.open && session === source) status.textContent = message; };
    saving = true;
    syncButtons();
    report(waiting);
    try {
      report(await action(page));
    } catch (error) {
      console.warn('Unable to save graph print', error);
      report('保存失败，请重试');
    } finally {
      saving = false;
      syncButtons();
    }
  }

  async function save(type: GraphPrintFileType) {
    await withPage('正在准备文件…', async page => {
      const fileName = `${page.caption ? backupFileStem(page.caption) : 'NodeSpace 图页'}.${type}`;
      const file = await graphPrintFile(page, type);
      if (safIsAvailable()) return await safSaveGraphPrint(fileName, file, type) ? '图页已保存' : '';
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      element.append(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
      return '已开始下载';
    });
  }

  async function leavePage() {
    const current = session;
    const key = compositionKey();
    if (current?.mode !== 'compose' || current.kept === key) return;
    await withPage('正在留存图页…', async page => {
      await current.keepPage(page);
      current.kept = key;
      return compositionKey() === key ? '可从原卡片的轮盘打开' : '';
    });
  }

  async function setCover() {
    const current = session;
    if (current?.mode !== 'read' || current.actions.coverSelected) return;
    await withPage('正在设置封面…', async () => {
      if (!await current.actions.setCover()) return '无法设置封面';
      current.actions.coverSelected = true;
      return '已更新原卡片的封面';
    });
  }

  async function returnToGraph(view: GraphPrintOpening) {
    const source = session;
    if (!element.open || source?.mode !== 'read' || saving || returning) return;
    const current = () => element.open && session === source;
    const nodeOpening = typeof view === 'object';
    returning = true;
    syncButtons();
    status.textContent = '正在打开原图…';
    try {
      const outcome = await source.actions.openGraph(view, () => canvas.getBoundingClientRect(), current);
      if (!current() || outcome === 'opened') return;
      if (outcome === 'missing' || outcome === 'hidden') {
        viewButtons.get('full')!.hidden = false;
        status.textContent = outcome === 'hidden' ? '这个节点目前在原图中隐藏'
          : nodeOpening ? '原图中已找不到这个节点' : '原图中找不到这一页的节点';
      } else status.textContent = '原图暂时无法打开';
    } catch (error) {
      if (current()) status.textContent = error instanceof Error ? error.message : '原图暂时无法打开';
    } finally {
      returning = false;
      syncButtons();
      if (!nodeOpening && current() && !viewButtons.get('full')!.hidden) viewButtons.get('full')!.focus({ preventScroll: true });
    }
  }

  async function retakePage() {
    const source = session;
    if (!element.open || source?.mode !== 'read' || preparing || saving || returning) return;
    const current = () => element.open && session === source;
    returning = true;
    syncButtons();
    status.textContent = '正在读取原图…';
    try {
      const captured = await source.actions.retake(current);
      if (!current()) return;
      if (typeof captured === 'string') {
        status.textContent = captured === 'missing' ? '旧图页中的节点都已不在原图'
          : captured === 'hidden' ? '旧图页中的节点当前不可见' : '原图暂时无法取图';
        return;
      }
      present({
        mode: 'compose',
        scene: cropGraphPrintScene(captured.scene, { ids: captured.retained }),
        keepPage: captured.keepPage,
        retake: { source, capture: captured, selected: new Set() },
      });
    } catch (error) {
      if (current()) status.textContent = error instanceof Error ? error.message : '原图暂时无法取图';
    } finally {
      returning = false;
      syncButtons();
    }
  }

  function syncCount(next: PrintSession) {
    if (next.mode === 'read') {
      count.textContent = `${next.page.composition.anchors.length} 个节点 · ${next.page.edgeCount} 条连线`;
      return;
    }
    const counts = [`${next.scene.nodes.length} 个节点`, `${next.scene.edges.length} 条连线`];
    const capture = next.retake?.capture;
    if (capture?.missing) counts.push(`已少 ${capture.missing} 个节点`);
    if (capture?.hidden) counts.push(`${capture.hidden} 个节点不可见`);
    count.replaceChildren(...counts.flatMap((value, index) => {
      const part = document.createElement('span');
      part.textContent = value;
      return index ? [' · ', part] : [part];
    }));
  }

  function installNeighbors(next: PrintSession) {
    neighborChoices.replaceChildren();
    neighbors.open = false;
    neighbors.hidden = true;
    const revision = next.mode === 'compose' ? next.retake : undefined;
    if (!revision || next.mode !== 'compose') return;
    const { capture, selected } = revision;
    const available = capture.scene.nodes.filter(node => !capture.retained.has(node.id));
    if (!available.length) return;
    neighbors.hidden = false;
    const describe = () => { neighborSummary.textContent = selected.size ? `邻近节点 · 已选 ${selected.size}` : `邻近节点 · ${available.length}`; };
    describe();
    for (const node of available) {
      const row = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = selected.has(node.id);
      input.onchange = () => {
        if (session !== next) return;
        if (input.checked) selected.add(node.id);
        else selected.delete(node.id);
        next.scene = cropGraphPrintScene(capture.scene, { ids: new Set([...capture.retained, ...selected]) });
        describe();
        syncCount(next);
        changed();
        refresh();
      };
      const text = document.createElement('span');
      const formula = node.formula ? nodeTitleMathHtml(node.label) : undefined;
      if (formula) text.innerHTML = formula;
      else text.textContent = node.label || '未命名节点';
      row.append(input, text);
      neighborChoices.append(row);
    }
  }

  async function prepareFormulas(next: PrintSession, savedUrls: string[]) {
    try {
      const artwork = next.mode === 'compose'
        ? await (await import('./graph-print-math')).prepareGraphPrintFormulas(next.retake?.capture.scene ?? next.scene)
        : undefined;
      const images = await loadGraphPrintFormulaImages(artwork ? [...artwork.values()].map(item => item.dataUrl) : savedUrls);
      if (session !== next) return;
      formulaArtwork = artwork;
      formulaImages = images;
      if (next.mode === 'read') next.formulaImages = images;
      if (!returning) status.textContent = next.mode === 'read' ? nodeHint : '';
    } catch (error) {
      if (session !== next) return;
      console.warn('Unable to prepare print formulas', error);
      if (!returning) status.textContent = next.mode === 'compose' ? '公式排版失败，已显示原文' : '部分公式图形无法显示';
    } finally {
      if (session === next) {
        preparing = false;
        syncButtons();
        refresh();
      }
    }
  }

  function present(next: PrintSession, focus = close) {
    session = next;
    const revision = next.mode === 'compose' ? next.retake : undefined;
    const prior = revision?.source.page.composition;
    caption.value = prior?.caption ?? '';
    format = prior ? prior.width === prior.height ? 'square' : 'landscape' : window.innerWidth <= 600 ? 'square' : 'landscape';
    const read = next.mode === 'read';
    installTargets(read ? next.page.composition : undefined);
    installNeighbors(next);
    status.textContent = targets.length ? nodeHint : '';
    const savedUrls = next.mode === 'read' ? graphPrintFormulaUrls(next.page.composition) : [];
    formulaArtwork = undefined;
    formulaImages = next.mode === 'read' ? next.formulaImages : undefined;
    preparing = (savedUrls.length > 0 && !formulaImages) || (next.mode === 'compose'
      && (revision?.capture.scene ?? next.scene).nodes.some(node => Boolean(node.formula)));
    if (preparing) status.textContent = '正在排版公式…';
    field.hidden = keep.hidden = formats.hidden = read;
    returnActions.hidden = cover.hidden = !read;
    viewButtons.get('full')!.hidden = true;
    title.textContent = read ? next.page.title : revision ? '再次取图' : '取图预览';
    title.title = title.textContent;
    close.textContent = read ? '返回主界面' : revision ? '返回原图页' : '返回画布';
    syncCount(next);
    syncButtons();
    refresh();
    if (!element.open) {
      element.showModal();
      syncDisplayResolution();
      window.addEventListener('resize', syncDisplayResolution);
    }
    (focus.disabled ? close : focus).focus({ preventScroll: true });
    if (preparing) void prepareFormulas(next, savedUrls);
    const family = read ? next.page.composition.fontFamily : next.scene.fontFamily;
    void document.fonts?.load(`16px ${family || 'system-ui'}`, '节点Aa')
      .then(() => { if (session === next) queueRefresh(); }).catch(() => {});
  }

  function show(next: PrintSession, focus: HTMLElement) {
    if (element.open) return;
    returnFocus = focus;
    present(next);
  }

  function closePrint() {
    const revision = session?.mode === 'compose' ? session.retake : undefined;
    if (revision) present(revision.source, retake);
    else element.close();
  }

  element.addEventListener('cancel', event => {
    if (session?.mode === 'compose' && session.retake) {
      event.preventDefault();
      closePrint();
    }
  });
  caption.addEventListener('input', () => { changed(); queueRefresh(); });
  element.addEventListener('close', () => {
    if (element.open) return;
    window.removeEventListener('resize', syncDisplayResolution);
    resolutionQuery?.removeEventListener('change', syncDisplayResolution);
    resolutionQuery = undefined;
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    session = null;
    installTargets();
    neighborChoices.replaceChildren();
    preparing = false;
    formulaArtwork = formulaImages = undefined;
    caption.value = '';
    canvas.width = canvas.height = 1;
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  });

  return {
    element,
    open(scene: GraphPrintScene, focusCanvas: HTMLElement, keepPage: (page: GraphPrintComposition) => Promise<void>) {
      if (scene.nodes.length) show({ mode: 'compose', scene, keepPage }, focusCanvas);
    },
    openSaved(page: SavedGraphPrint, focusCard: HTMLElement, actions: SavedPrintActions) { show({ mode: 'read', page, actions }, focusCard); },
  };
}
