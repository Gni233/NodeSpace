import './node-relations-panel.css';
import { edgeEvidenceEntries } from './edge-evidence';
import type { NodeRelation, NodeRelations } from './node-relations';

export function createNodeRelationsPanel(host: HTMLElement, locate: (row: NodeRelation) => void, close: () => void,
  review: (row: NodeRelation) => void, back: () => boolean, edit: (row: NodeRelation) => void) {
  const element = document.createElement('section');
  element.className = 'ns-node-relations';
  element.setAttribute('aria-label', '节点关系');
  element.hidden = true;
  const header = document.createElement('header');
  const title = document.createElement('h2');
  const count = document.createElement('span');
  count.className = 'ns-node-relations-count';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'ns-node-relations-close';
  closeButton.setAttribute('aria-label', '关闭关系清单');
  closeButton.textContent = '×';
  closeButton.onclick = close;
  header.append(title, count, closeButton);
  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'ns-node-relations-back';
  backButton.textContent = '← 回到折叠处';
  backButton.hidden = true;
  backButton.onclick = back;
  const list = document.createElement('ul');
  list.className = 'ns-node-relations-list';
  list.setAttribute('aria-label', '关系清单');
  const empty = document.createElement('p');
  empty.className = 'ns-node-relations-empty';
  empty.textContent = '这里暂时没有连线';
  const evidence = document.createElement('button');
  evidence.type = 'button';
  evidence.className = 'ns-node-relations-evidence';
  evidence.hidden = true;
  const editButton = document.createElement('button');
  editButton.type = 'button';
  editButton.className = 'ns-node-relations-edit';
  editButton.textContent = '修改关系说明';
  editButton.hidden = true;
  element.append(header, backButton, list, empty, editButton, evidence);
  host.append(element);

  let data: NodeRelations | undefined;
  let controls: { row: NodeRelation; button: HTMLButtonElement; hiddenMark: HTMLSpanElement }[] = [];
  let tabStop: HTMLButtonElement | undefined;
  let evidenceRow: NodeRelation | undefined;
  let editableRow: NodeRelation | undefined;
  let ignoreOpeningClick = false;
  evidence.onclick = () => { if (evidenceRow) review(evidenceRow); };
  editButton.onclick = () => { if (editableRow) edit(editableRow); };
  element.addEventListener('pointerdown', () => { ignoreOpeningClick = false; }, { capture: true });
  element.addEventListener('click', event => {
    // A completed canvas tap can produce a click on the newly opened panel.
    if (ignoreOpeningClick && event.detail > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    ignoreOpeningClick = false;
  }, { capture: true });

  function setTabStop(next?: HTMLButtonElement) {
    if (tabStop === next) return;
    if (tabStop) tabStop.tabIndex = -1;
    if (next) next.tabIndex = 0;
    tabStop = next;
  }

  function endName(label: string, origin: boolean) {
    const name = document.createElement('span');
    name.className = 'ns-node-relations-end';
    if (origin) name.classList.add('is-origin');
    name.textContent = label;
    name.title = label;
    return name;
  }

  function render(sheet: NodeRelations) {
    const scroll = list.scrollTop;
    const prior = document.activeElement instanceof HTMLElement && list.contains(document.activeElement)
      ? controls.find(item => item.button === document.activeElement)?.row.edge
      : undefined;
    title.textContent = sheet.nodeLabel;
    title.title = sheet.nodeLabel;
    count.textContent = `${sheet.rows.length} 条关系`;
    empty.hidden = sheet.rows.length !== 0;
    list.hidden = sheet.rows.length === 0;
    const fragment = document.createDocumentFragment();
    controls = sheet.rows.map((row, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ns-node-relations-row';
      button.classList.toggle('is-folded', Boolean(row.folded));
      if (row.folded) button.title = '在画布上查看这条关系';
      button.tabIndex = -1;
      const relation = document.createElement('span');
      relation.className = 'ns-node-relations-between';
      const arrow = document.createElement('span');
      arrow.className = 'ns-node-relations-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = row.directed ? '→' : '—';
      if (row.label || sheet.paired) {
        const caption = document.createElement('span');
        caption.className = 'ns-node-relations-caption';
        caption.textContent = row.label || '未写说明';
        caption.title = row.label;
        relation.append(caption);
      }
      relation.append(arrow);
      const hiddenMark = document.createElement('span');
      hiddenMark.className = 'ns-node-relations-hidden';
      hiddenMark.id = `ns-relation-hidden-${index}`;
      hiddenMark.textContent = row.folded ? '分支已折叠' : '当前隐藏';
      hiddenMark.hidden = true;
      relation.append(hiddenMark);
      const duplicate = row.duplicate ? `，第 ${row.duplicate} 条同名关系` : '';
      button.setAttribute('aria-label', `${row.source}，${row.label || '未写说明'}，${row.directed ? '指向' : '连接'}${row.target}${duplicate}`);
      button.append(endName(row.source, row.sourceId === sheet.nodeId), relation, endName(row.target, row.targetId === sheet.nodeId));
      if (row.duplicate) {
        const marker = document.createElement('span');
        marker.className = 'ns-node-relations-duplicate';
        marker.textContent = String(row.duplicate);
        marker.setAttribute('aria-hidden', 'true');
        button.append(marker);
      }
      button.onfocus = () => setTabStop(button);
      button.onclick = () => locate(row);
      button.onkeydown = event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        if (!event.repeat && !button.disabled) locate(row);
      };
      item.append(button);
      fragment.append(item);
      return { row, button, hiddenMark };
    });
    list.replaceChildren(fragment);
    list.scrollTop = scroll;
    setTabStop(controls.find(item => item.row.edge === prior)?.button);
    return Boolean(prior);
  }

  function sync(sheet: NodeRelations, available: (row: NodeRelation) => boolean, selected: NodeRelation['edge'] | undefined,
    canReturn = false, editable?: (row: NodeRelation) => boolean) {
    const switching = data !== sheet;
    const recoverFocus = switching && render(sheet);
    data = sheet;
    backButton.hidden = !canReturn;
    evidenceRow = undefined;
    editableRow = undefined;
    let evidenceCount = 0;
    for (const { row, button, hiddenMark } of controls) {
      const enabled = available(row);
      const pressed = enabled && row.edge === selected;
      if (button.disabled === enabled) {
        button.disabled = !enabled;
        hiddenMark.hidden = enabled;
        if (enabled) button.removeAttribute('aria-describedby');
        else button.setAttribute('aria-describedby', hiddenMark.id);
      }
      const state = String(pressed);
      if (button.getAttribute('aria-pressed') !== state) button.setAttribute('aria-pressed', state);
      if (pressed) {
        if (editable?.(row)) editableRow = row;
        evidenceCount = row.folded ? 0 : edgeEvidenceEntries(row.edge).length;
        if (evidenceCount) evidenceRow = row;
      }
    }
    const evidenceHadFocus = document.activeElement === evidence;
    const editHadFocus = document.activeElement === editButton;
    evidence.hidden = !evidenceCount;
    editButton.hidden = !editableRow;
    const label = evidenceCount ? `查看原文依据 · ${evidenceCount}` : '';
    if (evidence.textContent !== label) evidence.textContent = label;
    if (!tabStop || tabStop.disabled) setTabStop(controls.find(item => !item.button.disabled)?.button);
    if (recoverFocus || (evidenceHadFocus && evidence.hidden) || (editHadFocus && editButton.hidden)) {
      (tabStop ?? closeButton).focus({ preventScroll: true });
    }
  }

  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!back()) close();
      return;
    }
    if (event.target === evidence || event.target === editButton || event.target === backButton || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const enabled = controls.filter(item => !item.button.disabled);
    if (!enabled.length) return;
    const current = enabled.findIndex(item => item.button === document.activeElement);
    const next = event.key === 'End' ? enabled.length - 1 : event.key === 'Home' || current < 0 ? 0
      : Math.max(0, Math.min(enabled.length - 1, current + (event.key === 'ArrowUp' ? -1 : 1)));
    event.preventDefault();
    enabled[next].button.focus();
  });

  return {
    element, sync,
    show(fromTouch = false) { ignoreOpeningClick = fromTouch; element.hidden = false; },
    focus() { (tabStop ?? closeButton).focus({ preventScroll: true }); },
    hide() {
      element.hidden = true;
      list.replaceChildren();
      controls = [];
      tabStop = undefined;
      evidenceRow = undefined;
      editableRow = undefined;
      ignoreOpeningClick = false;
      evidence.hidden = true;
      editButton.hidden = true;
      backButton.hidden = true;
      data = undefined;
    },
  };
}
