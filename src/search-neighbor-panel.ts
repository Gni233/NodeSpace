import './search-neighbor-panel.css';
import type { NodeRelation } from './node-relations';
import type { ComparedNeighbor, MatchedNeighbors, SearchNeighborChoice, SearchNeighborComparison, SearchNeighborSelection } from './search-neighbor-comparison';

export function createSearchNeighborPanel(host: HTMLElement, close: () => void, choose: (choice: SearchNeighborChoice) => void, clear: () => void) {
  const element = document.createElement('section');
  element.id = 'ns-search-neighbors-panel';
  element.className = 'ns-search-neighbors';
  element.setAttribute('aria-labelledby', 'ns-search-neighbors-title');
  element.hidden = true;
  element.innerHTML = `
    <header class="ns-search-neighbors-heading">
      <h2 id="ns-search-neighbors-title">同名邻居</h2>
      <button class="ns-search-neighbors-clear" type="button" hidden>取消标记</button>
      <button class="ns-search-neighbors-close" type="button" aria-label="关闭同名邻居">×</button>
    </header>
    <div class="ns-search-neighbors-body" role="region" aria-label="两侧的直接关系" tabindex="0">
      <div class="ns-search-neighbors-sources"></div>
      <p class="ns-search-neighbors-empty" hidden>两侧的直接邻居没有相同的标题</p>
      <ul class="ns-search-neighbors-list"></ul>
    </div>`;
  const closeButton = element.querySelector<HTMLButtonElement>('.ns-search-neighbors-close')!;
  const clearButton = element.querySelector<HTMLButtonElement>('.ns-search-neighbors-clear')!;
  const sources = element.querySelector<HTMLElement>('.ns-search-neighbors-sources')!;
  const body = element.querySelector<HTMLElement>('.ns-search-neighbors-body')!;
  const empty = element.querySelector<HTMLElement>('.ns-search-neighbors-empty')!;
  const list = element.querySelector('ul')!;
  let groups: { key: string; button: HTMLButtonElement }[] = [];
  type RelationControl = { choice: Required<SearchNeighborChoice>; button: HTMLButtonElement; unavailable: HTMLElement };
  let relations: RelationControl[] = [];
  let activeRelations: RelationControl[] = [];
  closeButton.onclick = close;
  clearButton.onclick = () => { clear(); closeButton.focus({ preventScroll: true }); };
  element.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  host.append(element);

  function renderNeighbor(neighbor: ComparedNeighbor, group: MatchedNeighbors, side: number) {
    const item = document.createElement('li');
    item.className = 'ns-search-neighbor';
    if (neighbor.title !== group.title || neighbor.context || neighbor.index) {
      const context = document.createElement('span');
      context.className = 'ns-search-neighbor-context';
      context.textContent = [neighbor.title !== group.title ? neighbor.title : '', neighbor.context,
        neighbor.index ? `同名节点 ${neighbor.index}` : ''].filter(Boolean).join(' · ');
      item.append(context);
    }
    const rows = document.createElement('ul');
    for (const row of neighbor.relations) {
      const line = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ns-search-neighbor-relation';
      button.setAttribute('aria-pressed', 'false');
      const arrow = document.createElement('span');
      arrow.className = 'ns-search-neighbor-arrow';
      const intoAnchor = row.sourceId === neighbor.id;
      arrow.textContent = !row.directed ? '—' : intoAnchor ? '←' : '→';
      const direction = !row.directed ? '无向连接' : intoAnchor ? '指向命中节点' : '从命中节点指向邻居';
      arrow.setAttribute('aria-hidden', 'true');
      const caption = document.createElement('span');
      caption.textContent = row.label || '未写说明';
      if (!row.label) caption.className = 'ns-search-neighbor-no-caption';
      const unavailable = document.createElement('span');
      unavailable.className = 'ns-search-neighbor-unavailable';
      unavailable.textContent = '当前视图隐藏';
      unavailable.hidden = true;
      const selection = { key: group.key, side, row };
      button.onclick = () => choose(selection);
      button.setAttribute('aria-label', [side === 0 ? '左侧' : '右侧', neighbor.title, neighbor.context,
        neighbor.index ? `同名节点 ${neighbor.index}` : '', direction, caption.textContent].filter(Boolean).join('，'));
      button.append(arrow, caption);
      line.append(button, unavailable);
      rows.append(line);
      relations.push({ choice: selection, button, unavailable });
    }
    item.append(rows);
    return item;
  }

  function renderMatch(group: MatchedNeighbors) {
    const item = document.createElement('li');
    const title = document.createElement('h3');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ns-search-neighbors-match';
    button.textContent = group.title;
    button.setAttribute('aria-label', `查看两侧关系 · ${group.title}`);
    button.setAttribute('aria-pressed', 'false');
    button.onclick = () => choose({ key: group.key });
    groups.push({ key: group.key, button });
    title.append(button);
    const columns = document.createElement('div');
    columns.className = 'ns-search-neighbors-pair';
    for (const [index, side] of group.sides.entries()) {
      const neighbors = document.createElement('ul');
      neighbors.setAttribute('aria-label', index === 0 ? '左侧' : '右侧');
      for (const neighbor of side) neighbors.append(renderNeighbor(neighbor, group, index));
      columns.append(neighbors);
    }
    item.append(title, columns);
    return item;
  }

  function update(comparison: SearchNeighborComparison) {
    const scroll = body.scrollTop;
    const focusedGroup = groups.find(({ button }) => button === document.activeElement)?.key;
    const focusedChoice = relations.find(({ button }) => button === document.activeElement)?.choice;
    groups = [];
    relations = [];
    sources.replaceChildren(...comparison.sources.map(({ title, file }, index) => {
      const box = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = title;
      const side = document.createElement('span');
      side.className = 'ns-search-neighbors-side';
      side.textContent = index === 0 ? '左侧' : '右侧';
      const path = document.createElement('small');
      path.textContent = file.replace(/\.json$/i, '').split('/').join(' / ');
      path.title = file;
      box.append(side, name, path);
      return box;
    }));
    const rows = document.createDocumentFragment();
    for (const match of comparison.matches) rows.append(renderMatch(match));
    list.replaceChildren(rows);
    list.hidden = !comparison.matches.length;
    empty.hidden = Boolean(comparison.matches.length);
    body.scrollTop = scroll;
    if (focusedChoice || focusedGroup !== undefined) {
      const button = focusedChoice ? relations.find(({ choice }) => choice.side === focusedChoice.side
        && choice.row?.edge === focusedChoice.row?.edge)?.button : undefined;
      (button ?? groups.find(({ key }) => key === (focusedGroup ?? focusedChoice?.key))?.button ?? closeButton)
        .focus({ preventScroll: true });
    }
  }

  function syncAvailability(visible: (side: number, row: NodeRelation) => boolean) {
    for (const { choice, unavailable } of activeRelations) {
      const hidden = visible(choice.side, choice.row);
      if (unavailable.hidden !== hidden) unavailable.hidden = hidden;
    }
  }

  function setSelection(selection: SearchNeighborSelection | undefined, visible: (side: number, row: NodeRelation) => boolean) {
    element.toggleAttribute('data-preview', Boolean(selection));
    clearButton.hidden = !selection;
    for (const { key, button } of groups) button.setAttribute('aria-pressed', String(key === selection?.key));
    activeRelations = [];
    for (const control of relations) {
      const { choice, button, unavailable } = control;
      const active = choice.row.edge === selection?.rows[choice.side]?.edge;
      button.setAttribute('aria-pressed', String(active));
      unavailable.hidden = true;
      if (active) activeRelations.push(control);
    }
    syncAvailability(visible);
  }

  return {
    element, update, setSelection, syncAvailability,
    show() { element.hidden = false; closeButton.focus({ preventScroll: true }); },
    hide() { element.hidden = true; body.scrollTop = 0; },
  };
}
