import './workbench-search.css';
import type { WorkspaceSearchIndex, WorkspaceSearchResult } from './workspace-search';
import type { WorkbenchCoverAnchor } from './workbench-gallery';
import { createWorkspaceRelationArtwork, type WorkspaceRelationPreview } from './workspace-search-preview';

export type OpenSearchResult = (
  result: WorkspaceSearchResult, index: WorkspaceSearchIndex, current: () => boolean, anchor?: WorkbenchCoverAnchor,
) => Promise<string | void>;
export type OpenSearchComparison = (
  pair: readonly [WorkspaceSearchResult, WorkspaceSearchResult], index: WorkspaceSearchIndex, current: () => boolean,
) => Promise<string | void>;
type PreviewResult = (
  result: WorkspaceSearchResult, index: WorkspaceSearchIndex, version: object,
) => Promise<WorkspaceRelationPreview | null>;

const sameResult = (left: WorkspaceSearchResult, right: WorkspaceSearchResult) =>
  left.file === right.file && left.nodeId === right.nodeId;
const displayPath = (row: WorkspaceSearchResult) => row.file.replace(/\.json$/i, '').split('/').join(' / ');
type Comparison = [WorkspaceSearchResult?, WorkspaceSearchResult?];
type ResultScroll = { top: number; rowOffset?: number };

export function createWorkbenchSearch(openResult: OpenSearchResult, fallbackFocus: HTMLElement,
  previewResult?: PreviewResult, openComparison?: OpenSearchComparison) {
  const element = document.createElement('dialog');
  element.className = 'ns-workbench-search';
  element.setAttribute('aria-label', '查找工作区');
  element.innerHTML = `
    <div class="ns-workbench-search-bar">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <circle cx="8.3" cy="8.3" r="4.8"/><path d="m12 12 4 4" stroke-linecap="round"/>
      </svg>
      <input type="text" aria-label="查找工作区" role="combobox" aria-autocomplete="list"
        aria-controls="ns-workbench-search-results" aria-expanded="false"
        placeholder="搜索图名、节点名或标签" enterkeyhint="search" autocomplete="off" spellcheck="false">
      <button type="button" aria-label="关闭查找">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
          <path d="m5.5 5.5 9 9m0-9-9 9" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
    <div class="ns-workbench-search-body">
      <div class="ns-workbench-search-results" id="ns-workbench-search-results" role="listbox" aria-label="查找结果" hidden></div>
      <aside class="ns-workbench-search-preview" aria-label="原图局部" hidden>
        <div class="ns-workbench-search-artwork"></div>
        <div class="ns-workbench-search-preview-actions">
          <span class="ns-workbench-search-preview-count"></span>
          <button type="button" data-open-result>打开原图
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><path d="M3 8h10m-4-4 4 4-4 4"/></svg>
          </button>
          <button type="button" class="ns-workbench-search-compare-toggle" data-compare-result hidden>加入对照</button>
        </div>
      </aside>
    </div>
    <div class="ns-workbench-search-comparison" role="group" aria-label="分屏对照" hidden>
      <div class="ns-workbench-search-comparison-slots">
        <div class="ns-workbench-search-comparison-slot">
          <span>左侧</span><div><strong></strong><small></small></div><button type="button" aria-label="移除左侧" hidden>×</button>
        </div>
        <div class="ns-workbench-search-comparison-slot">
          <span>右侧</span><div><strong></strong><small></small></div><button type="button" aria-label="移除右侧" hidden>×</button>
        </div>
      </div>
      <button type="button" data-open-comparison>打开对照</button>
    </div>
    <div class="ns-workbench-search-status" role="status" hidden></div>`;
  const input = element.querySelector('input')!;
  const closeButton = element.querySelector('button')!;
  const list = element.querySelector<HTMLElement>('[role=listbox]')!;
  const status = element.querySelector<HTMLElement>('[role=status]')!;
  const previewPanel = element.querySelector<HTMLElement>('.ns-workbench-search-preview')!;
  const figure = element.querySelector<HTMLElement>('.ns-workbench-search-artwork')!;
  const previewCount = element.querySelector<HTMLElement>('.ns-workbench-search-preview-count')!;
  const openButton = element.querySelector<HTMLButtonElement>('[data-open-result]')!;
  const compareButton = element.querySelector<HTMLButtonElement>('[data-compare-result]')!;
  const comparisonPanel = element.querySelector<HTMLElement>('.ns-workbench-search-comparison')!;
  const comparisonButton = element.querySelector<HTMLButtonElement>('[data-open-comparison]')!;
  const slots = Array.from(comparisonPanel.querySelectorAll<HTMLElement>('.ns-workbench-search-comparison-slot'), slot => ({
    label: slot.querySelector('strong')!, path: slot.querySelector('small')!, remove: slot.querySelector('button')!,
  }));
  let source: WorkspaceSearchIndex | undefined;
  let unsubscribe: (() => void) | undefined;
  let returnFocus: HTMLElement | undefined;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let resultRows: WorkspaceSearchResult[] = [];
  let active = 0;
  let pinned: WorkspaceSearchResult | undefined;
  let openError: string | undefined;
  let composing = false;
  let opening = false;
  let session = 0;
  let comparison: Comparison = [];
  let savedView: { index: WorkspaceSearchIndex; query: string; row?: WorkspaceSearchResult; scroll: ResultScroll; comparison: Comparison } | undefined;
  let restoreScroll: { position: ResultScroll; appliedTop?: number } | undefined;
  let hasPreview = false;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let preview: { row: WorkspaceSearchResult; version?: object; anchor?: () => WorkbenchCoverAnchor } | undefined;

  function setStatus(message = '') {
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
  }

  function updateComparison(row = resultRows[active]) {
    const selected = Boolean(row && comparison.some(item => item && sameResult(item, row)));
    const full = Boolean(comparison[0] && comparison[1]);
    compareButton.hidden = !openComparison;
    compareButton.textContent = selected ? '移出对照' : '加入对照';
    compareButton.disabled = opening || !row || (full && !selected);
    comparisonPanel.hidden = !comparison.some(Boolean);
    comparisonButton.disabled = opening || !full;
    for (const [position, slot] of slots.entries()) {
      const item = comparison[position];
      slot.label.textContent = item?.label ?? '待选择';
      slot.path.textContent = item ? displayPath(item) : '';
      slot.path.title = item?.file ?? '';
      slot.path.hidden = !item;
      slot.remove.hidden = !item;
      slot.remove.disabled = opening;
    }
  }

  function updatePreview(row?: WorkspaceSearchResult) {
    const index = source;
    previewPanel.hidden = !index || !row || !hasPreview;
    figure.classList.toggle('is-node-result', Boolean(row?.nodeId));
    if (!index || !row || !hasPreview) {
      clearTimeout(previewTimer);
      preview = undefined;
      figure.replaceChildren();
      return;
    }
    const version = row.nodeId ? index.versionForPreview(row.file) : undefined;
    if (preview && sameResult(row, preview.row) && preview.version === version) return;
    clearTimeout(previewTimer);
    const request: NonNullable<typeof preview> = { row, version };
    preview = request;
    previewCount.textContent = '';
    figure.textContent = row.nodeId ? '正在读取关系…' : row.label;
    figure.classList.remove('has-artwork');
    if (!version || !previewResult || !row.nodeId) return;
    previewTimer = setTimeout(async () => {
      const result = await previewResult(row, index, version).catch(() => null);
      if (preview !== request || index !== source || index.versionForPreview(row.file) !== version) return;
      if (!result || result.points.length === 1) {
        figure.textContent = row.label;
        previewCount.textContent = result ? '没有直接连线' : '无法读取局部';
        return;
      }
      const art = createWorkspaceRelationArtwork(result);
      request.anchor = art.anchor;
      figure.classList.add('has-artwork');
      figure.replaceChildren(art.element);
      previewCount.textContent = result.omitted ? `另有 ${result.omitted} 个相邻节点` : '';
    }, 55);
  }

  function select(position: number, scroll = false) {
    active = position;
    const option = list.children[active];
    for (const child of list.children) child.setAttribute('aria-selected', String(child === option));
    if (option) input.setAttribute('aria-activedescendant', option.id);
    else input.removeAttribute('aria-activedescendant');
    if (scroll) option?.scrollIntoView({ block: 'nearest' });
    updatePreview(resultRows[active]);
    updateComparison();
  }

  function rememberResultScroll(row?: WorkspaceSearchResult): ResultScroll {
    const top = list.scrollTop;
    const option = list.children[active];
    const selection = resultRows[active];
    if (!option || !row || !selection || !sameResult(row, selection)) return { top };
    const viewportTop = list.getBoundingClientRect().top + list.clientTop;
    const bounds = option.getBoundingClientRect();
    const rowOffset = bounds.top - viewportTop;
    return bounds.height > 0 && rowOffset >= -0.5 && rowOffset + bounds.height <= list.clientHeight + 0.5
      ? { top, rowOffset } : { top };
  }

  function applyResultScroll(position: ResultScroll, option?: Element) {
    let top = position.top;
    if (option && position.rowOffset !== undefined) {
      const bounds = option.getBoundingClientRect();
      const viewportTop = list.getBoundingClientRect().top + list.clientTop;
      const offset = Math.max(0, Math.min(position.rowOffset, list.clientHeight - bounds.height));
      top = list.scrollTop + bounds.top - viewportTop - offset;
    }
    list.scrollTop = top;
    if (restoreScroll) {
      const reached = Math.abs(list.scrollTop - top) < 1 && (position.rowOffset === undefined || option);
      if (!source?.indexing || reached) restoreScroll = undefined;
      else restoreScroll.appliedTop = list.scrollTop;
    }
  }

  function render() {
    clearTimeout(renderTimer);
    renderTimer = undefined;
    if (!source || opening || composing) return;
    const query = input.value.trim();
    const { results, total } = source.search(query);
    const savedRow = pinned;
    const previous = savedRow ? results.findIndex(row => sameResult(row, savedRow)) : -1;
    if (restoreScroll?.appliedTop !== undefined && restoreScroll.appliedTop !== list.scrollTop) restoreScroll = undefined;
    const scroll = restoreScroll?.position ?? rememberResultScroll(savedRow);
    resultRows = results;
    hasPreview = Boolean(openComparison && results.length) || Boolean(previewResult && results.some(row => row.nodeId));
    element.classList.toggle('has-result-preview', hasPreview);
    const rows = document.createDocumentFragment();
    for (const [index, row] of results.entries()) {
      const option = document.createElement('div');
      option.id = `ns-workbench-search-result-${index}`;
      option.setAttribute('role', 'option');
      option.dataset.result = String(index);
      const label = document.createElement('span');
      label.className = 'ns-workbench-search-label';
      label.textContent = row.label;
      const path = document.createElement('span');
      path.className = 'ns-workbench-search-path';
      path.textContent = displayPath(row);
      path.title = row.file;
      const detail = document.createElement('span');
      detail.className = 'ns-workbench-search-detail';
      detail.textContent = row.matchedTag ? `#${row.matchedTag}` : row.nodeId ? '节点' : '图';
      option.append(label, path, detail);
      rows.append(option);
    }
    list.replaceChildren(rows);
    list.hidden = !results.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
    select(previous >= 0 ? previous : 0);
    const count = query ? (total > results.length ? `前 ${results.length} 项，共 ${total} 项`
      : total ? `${total} 项结果` : source.indexing ? '' : '没有匹配的图、节点或标签') : '';
    const progress = source.indexing ? '正在读取工作区…'
      : source.unreadableCount ? `${source.unreadableCount} 张图无法读取` : '';
    setStatus(openError ?? [count, progress].filter(Boolean).join(' · '));
    applyResultScroll(scroll, previous >= 0 ? list.children[previous] : undefined);
  }

  function queueRender() {
    if (renderTimer === undefined && !opening && !composing) renderTimer = setTimeout(render, 55);
  }

  function close(restore = true) {
    if (!element.open) return;
    if (source) {
      const row = pinned ?? resultRows[active];
      savedView = { index: source, query: input.value, row, scroll: rememberResultScroll(row), comparison };
    }
    session++;
    clearTimeout(renderTimer);
    clearTimeout(previewTimer);
    renderTimer = undefined;
    preview = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
    source = undefined;
    opening = composing = false;
    input.readOnly = false;
    list.removeAttribute('aria-busy');
    element.close();
    if (restore) (returnFocus?.isConnected ? returnFocus : fallbackFocus).focus({ preventScroll: true });
    returnFocus = undefined;
  }

  async function launch(action: (current: () => boolean) => Promise<string | void>, waiting: string, failure: string) {
    const request = session;
    opening = true;
    input.readOnly = true;
    openButton.disabled = true;
    updateComparison();
    list.setAttribute('aria-busy', 'true');
    setStatus(waiting);
    const current = () => session === request && element.open;
    let message: string | void;
    try { message = await action(current); }
    catch (error) { message = error instanceof Error ? error.message : failure; }
    if (!current()) return;
    opening = false;
    input.readOnly = false;
    openButton.disabled = false;
    list.removeAttribute('aria-busy');
    openError = message || undefined;
    render();
    input.focus({ preventScroll: true });
  }

  function choose(position: number) {
    const row = resultRows[position], index = source;
    if (!row || !index || opening || composing) return;
    pinned = row;
    const anchor = preview && sameResult(preview.row, row) ? preview.anchor?.() : undefined;
    void launch(current => openResult(row, index, current, anchor), '正在打开…', '暂时无法打开这张图');
  }

  function updateQuery() {
    if (composing) return;
    pinned = undefined;
    comparison = [];
    openError = undefined;
    restoreScroll = undefined;
    list.scrollTop = 0;
    // Keep Enter from opening a stale row before the new text is rendered.
    resultRows = [];
    updatePreview();
    updateComparison();
    queueRender();
  }
  input.addEventListener('input', updateQuery);
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; updateQuery(); });
  input.addEventListener('keydown', event => {
    if (event.isComposing || composing || event.keyCode === 229 || opening) return;
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    if (renderTimer !== undefined) render();
    if (!resultRows.length) return;
    if (event.key === 'Enter') { choose(active); return; }
    const next = Math.max(0, Math.min(resultRows.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
    restoreScroll = undefined;
    pinned = resultRows[next];
    select(next, true);
  });
  list.addEventListener('click', event => {
    const option = (event.target as HTMLElement).closest<HTMLElement>('[data-result]');
    if (!option || opening || composing) return;
    const position = Number(option.dataset.result), row = resultRows[position];
    if (!row) return;
    restoreScroll = undefined;
    if (!openComparison && (!row.nodeId || !previewResult)) { choose(position); return; }
    pinned = row;
    openError = undefined;
    select(position);
    if ((event as PointerEvent).pointerType === 'mouse') input.focus({ preventScroll: true });
  });
  openButton.addEventListener('click', () => choose(active));
  figure.addEventListener('click', () => { if (preview?.anchor) choose(active); });
  compareButton.addEventListener('click', () => {
    const row = resultRows[active];
    if (!row || opening || composing) return;
    const selected = comparison.findIndex(item => item && sameResult(item, row));
    if (selected !== -1) comparison[selected] = undefined;
    else if (!comparison[0]) comparison[0] = row;
    else if (!comparison[1]) comparison[1] = row;
    updateComparison();
  });
  for (const [position, slot] of slots.entries()) slot.remove.addEventListener('click', () => {
    comparison[position] = undefined;
    updateComparison();
    (previewPanel.hidden ? input : compareButton).focus({ preventScroll: true });
  });
  comparisonButton.addEventListener('click', () => {
    const index = source, [left, right] = comparison;
    if (!index || !left || !right || !openComparison || opening || composing) return;
    void launch(current => openComparison([left, right], index, current), '正在打开对照…', '暂时无法打开对照');
  });
  closeButton.addEventListener('click', () => close());
  element.addEventListener('cancel', event => { event.preventDefault(); close(); });

  function open(index: WorkspaceSearchIndex, { returning, query }: { returning?: boolean; query?: string } = {}) {
    if (element.open) { input.focus(); return; }
    const focus = document.activeElement;
    returnFocus = focus instanceof HTMLElement && fallbackFocus.contains(focus) ? focus : fallbackFocus;
    source = index;
    const remembered = query === undefined && savedView?.index === index ? savedView : undefined;
    input.value = query ?? remembered?.query ?? '';
    pinned = remembered?.row;
    comparison = remembered ? [...remembered.comparison] : [];
    restoreScroll = { position: remembered?.scroll ?? { top: 0 } };
    openError = undefined;
    openButton.disabled = false;
    if ((returning || query !== undefined) && matchMedia('(pointer: coarse)').matches) closeButton.autofocus = true;
    element.showModal();
    const firstFocus = closeButton.autofocus ? closeButton : input;
    closeButton.autofocus = false;
    firstFocus.focus({ preventScroll: true });
    unsubscribe = index.subscribe(queueRender);
    render();
  }

  return { element, open, close };
}
