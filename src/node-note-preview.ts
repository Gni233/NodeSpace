import { Z_TOOLTIP } from './layout-constants';
import { MIN_NODE_NOTE_PREVIEW_HEIGHT, NODE_NOTE_PREVIEW_INSET } from './node-note-preview-geometry';
import { bindNodeTextInput } from './ui-edit';

export interface NodeNoteEdit {
  note: string;
  commit(note: string): void;
}

export interface NodeNoteReading {
  halfHeight: number;
  dismiss(restoreFocus: boolean): void;
}

export function createNodeNotePreview(host: HTMLElement) {
  const element = document.createElement('aside');
  element.className = 'fg-node-note-preview';
  element.style.zIndex = String(Z_TOOLTIP);
  element.hidden = true;
  const title = document.createElement('div');
  title.className = 'fg-node-note-title';
  const excerpt = document.createElement('button');
  excerpt.type = 'button';
  excerpt.className = 'fg-node-note-excerpt';
  const input = document.createElement('textarea');
  input.className = 'fg-node-note-input';
  input.setAttribute('aria-label', '节点内容');
  input.hidden = true;
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'fg-node-note-done';
  done.textContent = '完成';
  done.hidden = true;
  done.addEventListener('pointerdown', event => event.preventDefault());
  done.onclick = () => {
    input.blur();
    focusExcerpt();
  };
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'fg-node-note-close';
  close.setAttribute('aria-label', '关闭正文');
  close.textContent = '×';
  close.hidden = true;
  close.onclick = () => reading?.dismiss(true);
  element.append(title, excerpt, input, done, close);
  host.append(element);

  let startEdit: (() => NodeNoteEdit | null) | undefined;
  let reading: NodeNoteReading | undefined;
  let editing: NodeNoteEdit | null = null;
  let initialValue = '';
  let draft = '';
  let readingScroll = 0;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let pointerInPreview = false;
  const keep = () => { clearTimeout(hideTimer); hideTimer = undefined; };
  const hide = () => {
    keep();
    reading = undefined;
    if (editing) return;
    element.hidden = true;
    pointerInPreview = false;
  };
  const hideSoon = () => {
    if (!reading && !pointerInPreview && !editing && !element.hidden && hideTimer === undefined) hideTimer = setTimeout(hide, 200);
  };
  element.addEventListener('pointerenter', () => { pointerInPreview = true; keep(); });
  element.addEventListener('pointerleave', () => { pointerInPreview = false; hideSoon(); });

  function focusExcerpt() {
    if (reading && !element.hidden && !excerpt.disabled) excerpt.focus({ preventScroll: true });
  }

  function edit(event?: MouseEvent) {
    if (editing) return true;
    const session = startEdit?.();
    if (!session || element.hidden) return false;
    keep();
    editing = session;
    input.value = session.note;
    initialValue = draft = input.value;
    readingScroll = reading ? excerpt.scrollTop : 0;
    let caret = input.value.length;
    let bodyProgress = 1;
    if (reading && event?.detail) {
      const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
      if (position?.offsetNode === excerpt.firstChild) caret = Math.min(input.value.length, position.offset);
      else if (!position) {
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        if (range?.startContainer === excerpt.firstChild) caret = Math.min(input.value.length, range.startOffset);
      }
      const bounds = excerpt.getBoundingClientRect();
      bodyProgress = (readingScroll + event.clientY - bounds.top) / Math.max(1, excerpt.scrollHeight);
    }
    input.style.height = `${Math.max(44, excerpt.offsetHeight)}px`;
    input.hidden = false;
    done.hidden = false;
    close.hidden = true;
    excerpt.hidden = true;
    element.classList.add('is-editing');
    input.focus({ preventScroll: true });
    input.setSelectionRange(caret, caret);
    if (reading) input.scrollTop = Math.max(0, bodyProgress * input.scrollHeight - input.clientHeight / 2);
    return true;
  }

  function finish(save: boolean) {
    const session = editing;
    if (!session) return;
    editing = null;
    input.hidden = true;
    done.hidden = true;
    excerpt.hidden = false;
    close.hidden = !reading;
    element.classList.remove('is-editing');
    if (reading) excerpt.scrollTop = readingScroll;
    else hide();
    if (save && draft !== initialValue) session.commit(draft);
  }

  excerpt.onclick = edit;
  bindNodeTextInput(input, 'note', {
    begin: () => {},
    update: (_field, value) => { draft = value; return true; },
    end: () => finish(true),
  });
  input.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
    focusExcerpt();
  });
  let label = '';
  let content = '';
  let width = 0;
  let height = 0;
  let maxWidth = 0;
  let maxHeight = 0;
  const inset = NODE_NOTE_PREVIEW_INSET;

  function show(noteTitle: string, note: string, x: number, y: number, halfWidth: number, pane: DOMRectReadOnly,
    openEditor?: () => NodeNoteEdit | null, readingOptions?: NodeNoteReading) {
    if (editing) return true;
    keep();
    startEdit = openEditor;
    const readingModeChanged = Boolean(readingOptions) !== Boolean(reading);
    reading = readingOptions;
    excerpt.disabled = !startEdit;
    element.classList.toggle('is-editable', !!startEdit);
    element.classList.toggle('is-manual-preview', Boolean(reading));
    close.hidden = !reading;
    const hostBounds = host.getBoundingClientRect();
    const left = Math.max(pane.left, hostBounds.left) + inset;
    const right = Math.min(pane.right, hostBounds.right) - inset;
    const top = Math.max(pane.top, hostBounds.top) + inset;
    const bottom = Math.min(pane.bottom, hostBounds.bottom) - inset;
    const tooSmall = right - left < 120 || bottom - top < MIN_NODE_NOTE_PREVIEW_HEIGHT;
    if (reading && tooSmall) {
      if (!element.hidden) readingScroll = excerpt.scrollTop;
      element.hidden = true;
      return true;
    }
    if (!reading && (tooSmall || x + halfWidth < left || x - halfWidth > right || y < top - inset || y > bottom + inset)) {
      hide();
      return false;
    }

    const availableWidth = right - left;
    const availableHeight = bottom - top;
    if (noteTitle !== label || note !== content || availableWidth !== maxWidth || availableHeight !== maxHeight || element.hidden || readingModeChanged) {
      label = noteTitle;
      content = note;
      maxWidth = availableWidth;
      maxHeight = availableHeight;
      title.textContent = noteTitle;
      title.hidden = !noteTitle;
      const trimmed = note.trim();
      const shortText = trimmed.length > 640 ? `${trimmed.slice(0, 640)}…` : trimmed;
      const text = reading && trimmed ? note.replace(/\r\n?/g, '\n') : shortText || '写下内容';
      const scroll = reading && !readingModeChanged ? element.hidden ? readingScroll : excerpt.scrollTop : 0;
      if (excerpt.textContent !== text) excerpt.textContent = text;
      element.style.maxWidth = `${maxWidth}px`;
      element.style.maxHeight = `${maxHeight}px`;
      if (reading) element.style.setProperty('--ns-note-body-height', `${Math.max(24, maxHeight - 60)}px`);
      element.hidden = false;
      if (reading) excerpt.scrollTop = scroll;
      width = element.offsetWidth;
      height = element.offsetHeight;
    }

    const after = x + halfWidth + 12;
    const before = x - halfWidth - 12 - width;
    const spaceAfter = right - after;
    const spaceBefore = before + width - left;
    const start = spaceAfter >= width || spaceAfter >= spaceBefore ? after : before;
    let preferredX = start;
    let preferredY = y - height / 3;
    if (reading && Math.max(spaceBefore, spaceAfter) < width) {
      const below = y + reading.halfHeight + 12, above = y - reading.halfHeight - 12;
      preferredX = x - width / 2;
      preferredY = bottom - below >= height || bottom - below >= above - top ? below : above - height;
    }
    const px = Math.max(left, Math.min(preferredX, right - width)) - hostBounds.left;
    const py = Math.max(top, Math.min(preferredY, bottom - height)) - hostBounds.top;
    element.style.left = `${Math.round(px)}px`;
    element.style.top = `${Math.round(py)}px`;
    return true;
  }

  return { show, edit, keep, hide, hideSoon, destroy: () => { keep(); editing = null; element.remove(); } };
}
