import './edge-evidence-dialog.css';
import { renderMediaMarkdown } from './media-markdown';
import { normalizeSearchText } from './search';
import { edgeEvidenceLocation, type EdgeEvidence } from './edge-evidence';
import type { VaultResource } from './vault';

interface EvidenceReviewActions {
  canOpen: (reference: EdgeEvidence) => boolean;
  open: (reference: EdgeEvidence, chooseNote: boolean) => void;
  onDismiss?: () => void;
  focus?: EdgeEvidence;
  issue?: string;
  compare?: (pair: readonly [EdgeEvidence, EdgeEvidence], current: () => boolean) => Promise<string | void>;
}

export function createEdgeEvidenceDialog(host: HTMLElement) {
  const dialog = document.createElement('dialog');
  dialog.className = 'ns-edge-evidence';
  dialog.setAttribute('aria-labelledby', 'ns-edge-evidence-title');
  dialog.innerHTML = `
    <header>
      <div><h2 id="ns-edge-evidence-title"></h2><p class="ns-edge-evidence-target"></p></div>
      <button type="button" aria-label="关闭">×</button>
    </header>
    <div class="ns-edge-evidence-picker" hidden>
      <input type="search" aria-label="搜索笔记" placeholder="搜索笔记名称或路径" autocomplete="off" spellcheck="false">
      <ul aria-label="Markdown 笔记"></ul>
      <p role="status"></p>
    </div>
    <div class="ns-edge-evidence-excerpts" aria-label="已附原文" hidden></div>
    <div class="ns-edge-evidence-compare" hidden>
      <p role="status"></p><button type="button" disabled>并排阅读</button>
    </div>`;
  host.append(dialog);
  const title = dialog.querySelector('h2')!;
  const relation = dialog.querySelector<HTMLElement>('.ns-edge-evidence-target')!;
  const closeButton = dialog.querySelector('button')!;
  const picker = dialog.querySelector<HTMLElement>('.ns-edge-evidence-picker')!;
  const query = picker.querySelector('input')!;
  const list = picker.querySelector('ul')!;
  const status = picker.querySelector<HTMLElement>('[role="status"]')!;
  const excerpts = dialog.querySelector<HTMLElement>('.ns-edge-evidence-excerpts')!;
  const compareBar = dialog.querySelector<HTMLElement>('.ns-edge-evidence-compare')!;
  const compareStatus = compareBar.querySelector<HTMLElement>('p')!;
  const compareButton = compareBar.querySelector('button')!;
  let revision = 0;
  let notes: { resource: VaultResource; text: string }[] = [];
  let finish: ((note: VaultResource | null) => void) | undefined;
  let dismissReview: (() => void) | undefined;
  let active = 0;
  let buttons: HTMLButtonElement[] = [];

  function close(note: VaultResource | null = null) {
    revision++;
    const resolve = finish;
    finish = undefined;
    dismissReview = undefined;
    if (dialog.open) dialog.close();
    notes = [];
    buttons = [];
    list.replaceChildren();
    excerpts.replaceChildren();
    compareBar.hidden = true;
    compareButton.onclick = null;
    resolve?.(note);
  }

  function dismiss() {
    const restoreFocus = dismissReview;
    close();
    restoreFocus?.();
  }

  function select(index: number, scroll = false) {
    active = Math.min(Math.max(0, index), buttons.length - 1);
    buttons.forEach((button, candidate) => button.classList.toggle('is-current', candidate === active));
    if (scroll) buttons[active]?.scrollIntoView({ block: 'nearest' });
  }

  function renderNotes() {
    const search = normalizeSearchText(query.value);
    const matches = notes.filter(note => !search || note.text.includes(search));
    const fragment = document.createDocumentFragment();
    buttons = matches.slice(0, 80).map(({ resource }) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      const name = document.createElement('strong');
      name.textContent = resource.title || resource.name.replace(/\.md$/i, '');
      const path = document.createElement('small');
      path.textContent = resource.path;
      button.append(name, path);
      button.onclick = () => close(resource);
      item.append(button);
      fragment.append(item);
      return button;
    });
    list.replaceChildren(fragment);
    list.scrollTop = 0;
    select(0);
    status.textContent = matches.length > 80 ? `显示前 80 篇，共 ${matches.length} 篇`
      : matches.length ? '' : '没有匹配的笔记';
    status.hidden = !status.textContent;
  }

  query.addEventListener('input', renderNotes);
  query.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      select(active + (event.key === 'ArrowDown' ? 1 : -1), true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      buttons[active]?.click();
    }
  });
  closeButton.onclick = dismiss;
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });

  return {
    pick(description: string, resources: readonly VaultResource[]): Promise<VaultResource | null> {
      close();
      title.textContent = '选择原文';
      relation.textContent = description;
      notes = resources.map(resource => ({
        resource, text: normalizeSearchText(`${resource.title ?? ''} ${resource.path}`),
      })).sort((a, b) => a.resource.path.localeCompare(b.resource.path, 'zh-CN', { numeric: true }));
      picker.hidden = false;
      excerpts.hidden = true;
      query.value = '';
      renderNotes();
      dialog.showModal();
      query.focus({ preventScroll: true });
      return new Promise(resolve => { finish = resolve; });
    },
    show(description: string, entries: readonly EdgeEvidence[], actions: EvidenceReviewActions) {
      close();
      dismissReview = actions.onDismiss;
      title.textContent = '原文依据';
      relation.textContent = description;
      picker.hidden = true;
      excerpts.hidden = false;
      const compare = actions.compare;
      const canCompare = Boolean(compare && entries.filter(actions.canOpen).length > 1);
      const selected: [EdgeEvidence?, EdgeEvidence?] = [];
      const choices = new Map<EdgeEvidence, HTMLButtonElement>();
      const openButtons: HTMLButtonElement[] = [];
      const updateCompare = (pending = false, error?: string) => {
        const ready = Boolean(selected[0] && selected[1]);
        for (const [reference, button] of choices) {
          const side = selected.indexOf(reference);
          button.textContent = side === 0 ? '左侧已选' : side === 1 ? '右侧已选' : '选作对照';
          button.setAttribute('aria-pressed', String(side >= 0));
          button.disabled = pending || (ready && side < 0);
        }
        for (const button of openButtons) button.disabled = pending;
        compareButton.disabled = pending || !ready;
        compareStatus.textContent = pending ? '正在打开两处原文…' : error ?? (ready ? '' : '选两段原文并排阅读');
      };
      let focus: HTMLElement = closeButton;
      for (const reference of entries) {
        const section = document.createElement('article');
        const heading = document.createElement('h3');
        heading.textContent = reference.excerpt.heading ?? reference.displayLabel ?? reference.path;
        const source = document.createElement('p');
        source.className = 'ns-edge-evidence-source';
        source.textContent = `${reference.path} · 第 ${reference.excerpt.line} 行`;
        const body = document.createElement('div');
        body.className = 'fg-media-markdown';
        body.innerHTML = renderMediaMarkdown(reference.excerpt.text);
        section.append(heading, source, body);
        const current = edgeEvidenceLocation(reference);
        if (current !== reference) {
          const location = document.createElement('p');
          location.className = 'ns-edge-evidence-source';
          location.textContent = `已记住的位置 · ${current.path} · 第 ${current.excerpt.line} 行`;
          section.append(location);
        }
        const footer = document.createElement('footer');
        const isFocus = actions.focus === reference;
        const issue = isFocus ? actions.issue : undefined;
        const button = (label: string, chooseNote = false) => {
          const control = document.createElement('button');
          control.type = 'button';
          control.textContent = label;
          control.onclick = () => { close(); actions.open(reference, chooseNote); };
          openButtons.push(control);
          footer.append(control);
          return control;
        };
        if (actions.canOpen(reference)) {
          const open = button(issue ? '重试' : '回到原文');
          if (isFocus) focus = open;
          if (issue) {
            const status = document.createElement('p');
            status.role = 'status';
            status.textContent = issue;
            footer.prepend(status);
            focus = button('选择原文笔记', true);
          }
          if (canCompare) {
            const choice = document.createElement('button');
            choice.type = 'button';
            choice.className = 'ns-edge-evidence-choice';
            choice.onclick = () => {
              const side = selected.indexOf(reference);
              if (side >= 0) selected[side] = undefined;
              else if (!selected[0]) selected[0] = reference;
              else if (!selected[1]) selected[1] = reference;
              updateCompare();
            };
            choices.set(reference, choice);
            footer.append(choice);
          }
        } else {
          const status = document.createElement('p');
          status.textContent = '连接原资料库后可定位';
          footer.append(status);
        }
        section.append(footer);
        excerpts.append(section);
      }
      compareBar.hidden = !canCompare;
      updateCompare();
      compareButton.onclick = async () => {
        const [left, right] = selected;
        if (!compare || !left || !right) return;
        const request = revision;
        const current = () => dialog.open && revision === request;
        updateCompare(true);
        let error: string | void;
        try { error = await compare([left, right], current); }
        catch (cause) { error = cause instanceof Error ? cause.message : '暂时无法打开原文对照'; }
        if (!current()) return;
        if (error) { updateCompare(false, error); compareButton.focus({ preventScroll: true }); }
        else close();
      };
      excerpts.scrollTop = 0;
      dialog.showModal();
      focus.focus({ preventScroll: focus === closeButton });
    },
  };
}
