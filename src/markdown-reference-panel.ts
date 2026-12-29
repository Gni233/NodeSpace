import { edgeEvidenceLocation } from './edge-evidence';
import type { EvidenceSearchGroup, EvidenceSearchLine } from './edge-evidence-search';

export interface MarkdownReferenceResults {
  groups: EvidenceSearchGroup[];
  indexing: boolean;
  unreadable: number;
  unavailable?: boolean;
}

export function createMarkdownReferencePanel(body: HTMLElement, onClose: () => void,
  onOpen?: (file: string, line: EvidenceSearchLine) => void) {
  const panel = document.createElement('aside');
  panel.hidden = true;
  panel.className = 'ns-md-reference-panel';
  panel.setAttribute('aria-label', '引用这段原文的连线');
  panel.innerHTML = `
    <header>
      <strong>引用这段原文</strong>
      <button type="button" title="关闭引用清单 (Esc)" aria-label="关闭引用清单">×</button>
    </header>
    <p class="ns-md-reference-status" role="status"></p>
    <div class="ns-md-reference-results" role="region" aria-label="引用的连线" tabindex="0"></div>`;
  const close = panel.querySelector<HTMLButtonElement>('button')!;
  const status = panel.querySelector<HTMLElement>('.ns-md-reference-status')!;
  const results = panel.querySelector<HTMLElement>('.ns-md-reference-results')!;
  close.addEventListener('click', onClose);
  body.appendChild(panel);

  return {
    get open() { return !panel.hidden; },
    show() {
      panel.hidden = false;
      results.scrollTop = 0;
      close.focus({ preventScroll: true });
    },
    hide() {
      panel.hidden = true;
      results.replaceChildren();
    },
    render({ groups, indexing, unreadable, unavailable }: MarkdownReferenceResults) {
      const focused = results.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.referenceRow : undefined;
      let restoreFocus: HTMLButtonElement | undefined;
      let confirmed = 0, ambiguous = 0;
      for (const group of groups) for (const line of group.lines) {
        if (line.match === 'confirmed') confirmed++;
        else ambiguous++;
      }
      const counts = [confirmed && `${confirmed} 条连线`, ambiguous && `${ambiguous} 条待核对`].filter(Boolean).join(' · ');
      const empty = unreadable ? '已读取的图中暂无引用' : '这段原文暂无连线引用';
      status.textContent = unavailable ? '原文或资料库已切换，请重新打开后再查'
        : [counts || (!indexing && empty), indexing && '正在查找…', unreadable && `${unreadable} 张图无法读取`].filter(Boolean).join(' · ');
      const content = document.createDocumentFragment();
      for (const group of groups) {
        const section = document.createElement('section');
        const header = document.createElement('header');
        const title = document.createElement('h3'), path = document.createElement('small');
        title.textContent = group.title;
        path.textContent = group.file;
        header.append(title, path);
        const rows = document.createElement('ul');
        for (const line of group.lines) {
          const row = document.createElement('li');
          const action = onOpen && !line.duplicate ? document.createElement('button') : undefined;
          if (action && onOpen) {
            action.type = 'button';
            action.className = 'ns-md-reference-line';
            action.title = '查看原图连线';
            action.dataset.referenceRow = JSON.stringify([group.file, line.identity]);
            action.onclick = () => onOpen(group.file, line);
            if (action.dataset.referenceRow === focused) restoreFocus = action;
            row.append(action);
          }
          const description = action ?? row;
          const relation = document.createElement('strong');
          relation.textContent = `${line.source} ${line.directed ? '→' : '—'} ${line.target}`;
          description.append(relation);
          if (line.label) {
            const label = document.createElement('span');
            label.textContent = line.label;
            description.append(label);
          }
          if (line.match === 'ambiguous') {
            const detail = document.createElement('small');
            const excerpt = edgeEvidenceLocation(line.matchingReference).excerpt;
            const heading = (typeof excerpt.headingPath === 'string' && excerpt.headingPath.split('#').join(' › '))
              || (typeof excerpt.heading === 'string' && excerpt.heading);
            detail.className = 'ns-md-reference-ambiguous';
            detail.textContent = heading ? `需核对 · 原小节 ${heading}` : '需核对原文位置';
            description.append(detail);
          }
          if (line.duplicate) {
            const detail = document.createElement('small');
            detail.textContent = '有多条相同的平行线';
            description.append(detail);
          }
          rows.append(row);
        }
        section.append(header, rows);
        content.append(section);
      }
      results.replaceChildren(content);
      restoreFocus?.focus({ preventScroll: true });
    },
  };
}
