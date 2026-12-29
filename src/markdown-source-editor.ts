import { markdownProjectionRanges, readMarkdownProjection, replaceMarkdownProjection, type MarkdownProjectionTarget } from './markdown-projection-edit';
import { createMarkdownExcerpt, locateMarkdownExcerpt, type MarkdownExcerpt, type MarkdownExcerptMatch, type MarkdownSelection } from './markdown-excerpt';
import { createMarkdownReferencePanel, type MarkdownReferenceResults } from './markdown-reference-panel';
import type { EvidenceSearchLine } from './edge-evidence-search';
import { findObsidianBlock } from './obsidian-links';
import { findMarkdownSection, parseMarkdownSections } from './vault';
import type { VaultMarkdownImageResolver } from './vault-markdown-images';

export type MarkdownProjectionField = 'title' | 'body';

export interface MarkdownSourceTarget {
  path: string;
  absolutePath: string;
  title: string;
  heading?: string;
  headingPath?: string;
  block?: string;
  line?: number;
  editable?: boolean;
  projection?: { target: MarkdownProjectionTarget; field: MarkdownProjectionField };
  excerpt?: MarkdownExcerpt;
  rememberExcerpt?: (excerpt: MarkdownExcerpt) => boolean;
  returnToExcerpt?: () => void;
  returnToEvidence?: () => void;
  returnLabel?: string;
  captureFor?: string;
  excerptReview?: { relation: string; confirmLocation: boolean };
  comparisonSide?: '左侧' | '右侧';
}

export type MarkdownSourceLocation = Readonly<Pick<MarkdownSourceTarget, 'path' | 'absolutePath'>>;

export type MarkdownSavePlan =
  | { kind: 'noop' }
  | { kind: 'conflict'; diskContent: string }
  | { kind: 'write'; content: string };

export type MarkdownWriteResult = { ok: true } | { conflict: true; content: string };

/** Compare saves with the last written text while keeping later edits in the draft. */
export class MarkdownEditSession {
  private base: string;
  private draftValue: string;
  private conflictValue: string | null = null;

  constructor(content: string) {
    this.base = content;
    this.draftValue = content;
  }

  get baseContent(): string { return this.base; }
  get draft(): string { return this.draftValue; }
  get dirty(): boolean { return this.draftValue !== this.base; }
  get conflicted(): boolean { return this.conflictValue !== null; }
  get externalContent(): string | null { return this.conflictValue; }

  updateDraft(content: string): void {
    this.draftValue = content;
  }

  planSave(diskContent: string, overwriteConflict = false): MarkdownSavePlan {
    if (!this.dirty) return { kind: 'noop' };
    // Each overwrite confirmation applies to the last reported conflict.
    const expected = overwriteConflict ? this.conflictValue : this.base;
    if (diskContent !== expected) {
      this.recordConflict(diskContent);
      return { kind: 'conflict', diskContent };
    }
    return { kind: 'write', content: this.draftValue };
  }

  markExternalChange(diskContent: string): void {
    if (diskContent !== this.base) this.recordConflict(diskContent);
  }

  recordConflict(diskContent: string): void {
    this.conflictValue = diskContent;
  }

  acceptSaved(writtenContent: string): void {
    this.base = writtenContent;
    this.conflictValue = null;
  }

  reload(diskContent: string): void {
    this.base = diskContent;
    this.draftValue = diskContent;
    this.conflictValue = null;
  }
}

const lineOffset = (content: string, line: number): number => {
  if (!Number.isFinite(line) || line <= 1) return 0;
  let current = 1;
  for (const ending of content.matchAll(/\r\n|\r|\n/g)) {
    if (++current >= line) return ending.index + ending[0].length;
  }
  return content.length;
};

/** Locate a projected heading/block in the unmodified source document. */
export function markdownFocusOffset(content: string, target: Pick<MarkdownSourceTarget, 'heading' | 'headingPath' | 'block' | 'line'>): number {
  if (target.block) {
    const block = findObsidianBlock(content, target.block, target.line);
    if (block) return lineOffset(content, block.startLine);
  }
  if (target.heading || target.headingPath) {
    const section = findMarkdownSection(parseMarkdownSections(content), target);
    if (section) return section.start;
  }
  return target.line ? lineOffset(content, target.line) : 0;
}

export interface MarkdownSourceEditorDependencies {
  readFile: (target: MarkdownSourceTarget) => Promise<string>;
  writeFile: (target: MarkdownSourceTarget, content: string, expectedContent: string) => Promise<MarkdownWriteResult>;
  confirmDiscard: (title: string) => Promise<boolean>;
  openInObsidian?: (target: MarkdownSourceTarget) => void;
  onSaved?: (target: MarkdownSourceTarget, content: string) => void | Promise<void>;
  notify?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  createLiveInput?: (parent: HTMLElement, onInput: (content: string) => void, onSelection: () => void) => Promise<MarkdownLiveInput>;
  imageResolver?: (target: MarkdownSourceTarget) => VaultMarkdownImageResolver | undefined;
  excerptDestination?: (target: MarkdownSourceTarget) => { label: string; place: (excerpt: MarkdownExcerpt) => boolean } | null;
  showExcerptMenu?: (event: MouseEvent, label: string, text: string, capture: () => void) => void;
  lookupReferences?: (target: MarkdownSourceTarget, markdown: string, selection: MarkdownSelection,
    publish: (results: MarkdownReferenceResults) => void) => (() => void) | undefined;
  openReference?: (target: MarkdownSourceTarget, file: string, line: EvidenceSearchLine, current: () => boolean) => Promise<string | void>;
  paneBounds?: (target: MarkdownSourceTarget) => { left: number; width: number } | null;
}

export interface MarkdownLiveInput {
  setValue: (content: string, preservePosition?: boolean, imageResolver?: VaultMarkdownImageResolver) => void;
  setImageResolver?: (resolve: VaultMarkdownImageResolver | undefined) => void;
  setReadOnly: (value: boolean) => void;
  setLabel: (value: string) => void;
  focusAt: (offset: number) => void;
  revealRange?: (selection: MarkdownSelection | null) => void;
  getSelection?: () => MarkdownSelection | null;
  rememberPosition?: () => () => void;
  focus?: () => void;
}

export interface MarkdownSourceEditor {
  element: HTMLElement;
  open: (target: MarkdownSourceTarget, sourceContent?: string, activate?: boolean) => Promise<boolean>;
  focus: () => void;
  rememberPosition: (restoreFocus?: boolean) => () => void;
  requestClose: () => Promise<boolean>;
  closeNow: () => void;
  hasDraft: () => boolean;
  isOpen: () => boolean;
  activePath: () => string | null;
  /** Capture the current session's location for an asynchronous identity check. */
  activeTarget: () => MarkdownSourceLocation | null;
  /** Relocate the captured session after verifying both paths refer to the same file. */
  relocateTarget: (expected: MarkdownSourceLocation, next: MarkdownSourceLocation) => boolean;
  hasTarget: (target: MarkdownSourceTarget) => boolean;
  refreshPaneContext: () => void;
  handleExternalChange: (path: string, sourceContent?: string) => Promise<void>;
}

const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

export function createMarkdownSourceEditor(container: HTMLElement, dependencies: MarkdownSourceEditorDependencies): MarkdownSourceEditor {
  const root = document.createElement('aside');
  root.className = 'ns-md-editor';
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'Markdown 原文编辑器');
  root.hidden = true;
  root.innerHTML = `
    <header class="ns-md-editor-header">
      <div class="ns-md-editor-identity">
        <span class="ns-md-editor-icon">${icon('<path d="M5 3h14v18H5Z"/><path d="m8 15 2-3 2 3 2-3 2 3M8 8h8"/>')}</span>
        <span class="ns-md-editor-titles"><span class="ns-md-editor-eyebrow"></span><strong class="ns-md-editor-title"></strong></span>
      </div>
      <div class="ns-md-editor-header-actions">
        <span class="ns-md-editor-state" data-state="saved"><i></i><span>已保存</span></span>
        <button class="ns-md-editor-obsidian" type="button">Obsidian</button>
        <button class="ns-md-editor-evidence-list" type="button" hidden>依据清单</button>
        <button class="ns-md-editor-close" type="button" title="关闭 (Esc)" aria-label="关闭">${icon('<path d="m7 7 10 10M17 7 7 17"/>')}<span>返回摘录</span></button>
      </div>
    </header>
    <div class="ns-md-editor-conflict" hidden>
      <div><strong>原文在别处发生了变化</strong><span>你的草稿仍在。请选择重新载入，或确认用当前草稿覆盖。</span></div>
      <div><button type="button" data-action="reload">重新载入</button><button type="button" class="is-danger" data-action="overwrite">仍然覆盖</button></div>
    </div>
    <div class="ns-md-source-location" hidden>
      <div class="ns-md-source-status"><span role="status"></span><button type="button" hidden>记住此处</button></div>
      <div class="ns-md-source-choices" role="group" aria-label="选择原文位置" hidden></div>
    </div>
    <div class="ns-md-editor-body">
      <div class="ns-md-editor-live" hidden></div>
      <textarea class="ns-md-editor-textarea" aria-label="Markdown 原文" spellcheck="false"></textarea>
    </div>
    <footer class="ns-md-editor-footer">
      <span class="ns-md-editor-hint">Ctrl + S 保存 · Esc 返回画布</span>
      <button class="ns-md-editor-excerpt" type="button" aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter" hidden></button>
      <button class="ns-md-reference-trigger" type="button" aria-expanded="false" hidden>查看引用</button>
      <button class="ns-md-editor-save" type="button">保存原文</button>
    </footer>`;
  container.appendChild(root);

  const title = root.querySelector<HTMLElement>('.ns-md-editor-title')!;
  const eyebrow = root.querySelector<HTMLElement>('.ns-md-editor-eyebrow')!;
  const textarea = root.querySelector<HTMLTextAreaElement>('.ns-md-editor-textarea')!;
  const liveHost = root.querySelector<HTMLElement>('.ns-md-editor-live')!;
  const state = root.querySelector<HTMLElement>('.ns-md-editor-state')!;
  const stateText = state.querySelector<HTMLElement>('span')!;
  const conflict = root.querySelector<HTMLElement>('.ns-md-editor-conflict')!;
  const conflictHint = conflict.querySelector<HTMLElement>('span')!;
  const overwriteButton = root.querySelector<HTMLButtonElement>('[data-action="overwrite"]')!;
  const saveButton = root.querySelector<HTMLButtonElement>('.ns-md-editor-save')!;
  const excerptButton = root.querySelector<HTMLButtonElement>('.ns-md-editor-excerpt')!;
  const referenceButton = root.querySelector<HTMLButtonElement>('.ns-md-reference-trigger')!;
  const hint = root.querySelector<HTMLElement>('.ns-md-editor-hint')!;
  const obsidianButton = root.querySelector<HTMLButtonElement>('.ns-md-editor-obsidian')!;
  const evidenceListButton = root.querySelector<HTMLButtonElement>('.ns-md-editor-evidence-list')!;
  const closeButton = root.querySelector<HTMLButtonElement>('.ns-md-editor-close')!;
  const closeLabel = closeButton.querySelector('span')!;
  const location = root.querySelector<HTMLElement>('.ns-md-source-location')!;
  const locationStatus = root.querySelector<HTMLElement>('.ns-md-source-status span')!;
  const rememberButton = root.querySelector<HTMLButtonElement>('.ns-md-source-status button')!;
  const choices = root.querySelector<HTMLElement>('.ns-md-source-choices')!;
  let target: MarkdownSourceTarget | null = null;
  let targetLocation: MarkdownSourceLocation | null = null;
  let session: MarkdownEditSession | null = null;
  let projectionSource: string | null = null;
  let liveInput: MarkdownLiveInput | undefined;
  let liveInputLoading: Promise<MarkdownLiveInput> | undefined;
  let resolveImage: VaultMarkdownImageResolver | undefined;
  let saving = false;
  let closeAfterSave = false;
  let openRequest = 0;
  let stopReferenceLookup: (() => void) | undefined;
  let referenceSelection: MarkdownSelection | undefined;
  const referencePanel = dependencies.lookupReferences && createMarkdownReferencePanel(
    root.querySelector<HTMLElement>('.ns-md-editor-body')!, () => closeReferences(true),
    dependencies.openReference ? (file, line) => { void followReference(file, line); } : undefined);
  let openingReference = false;

  async function followReference(file: string, line: EvidenceSearchLine) {
    const source = target, editSession = session, selection = referenceSelection;
    if (!source || !selection || !canCapture() || openingReference || !dependencies.openReference) return;
    const current = () => target === source && session === editSession && referenceSelection === selection && Boolean(referencePanel?.open);
    openingReference = true;
    try {
      const issue = await dependencies.openReference(source, file, line, current);
      if (issue && current()) dependencies.notify?.(issue, 'warning');
    } catch (error) {
      if (current()) dependencies.notify?.(`无法打开引用的连线：${error instanceof Error ? error.message : String(error)}`, 'warning');
    } finally {
      openingReference = false;
    }
  }

  function closeReferences(restoreFocus = false) {
    if (!referencePanel?.open) return;
    stopReferenceLookup?.();
    stopReferenceLookup = undefined;
    referenceSelection = undefined;
    referencePanel.hide();
    referenceButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) referenceButton.focus({ preventScroll: true });
  }

  const usesLiveInput = () => !!liveInput && target?.projection?.field !== 'title';
  type ExcerptDestination = NonNullable<ReturnType<NonNullable<MarkdownSourceEditorDependencies['excerptDestination']>>>;
  let displayedDestination: ExcerptDestination | null = null;

  // Both CodeMirror and textarea report offsets in text with LF line endings.
  const selectedRange = (): MarkdownSelection | null => {
    if (!session || !target || target.projection?.field === 'title') return null;
    if (usesLiveInput()) return liveInput!.getSelection?.() ?? null;
    const { selectionStart: from, selectionEnd: to } = textarea;
    return from < to && textarea.value.slice(from, to).trim() ? { from, to } : null;
  };
  const canCapture = () => !!target && !!session && !session.dirty && !session.conflicted && !saving;
  const refreshSelectionActions = () => {
    const selection = dependencies.excerptDestination || referencePanel ? selectedRange() : null;
    displayedDestination = selection && target ? dependencies.excerptDestination?.(target) ?? null : null;
    excerptButton.hidden = !displayedDestination;
    referenceButton.hidden = !referencePanel || !selection;
    referenceButton.disabled = !canCapture();
    referenceButton.title = referenceButton.disabled ? '先保存原文，再查看当前选区的引用' : '查找引用这段原文的连线';
    if (referenceSelection && (referenceSelection.from !== selection?.from || referenceSelection.to !== selection?.to)) closeReferences();
    if (!displayedDestination) return;
    excerptButton.textContent = displayedDestination.label;
    excerptButton.disabled = !canCapture();
    excerptButton.title = excerptButton.disabled ? '先保存原文，再引用这段文字' : `${displayedDestination.label} · Ctrl + Shift + Enter`;
  };
  const refreshPaneContext = () => {
    const bounds = target ? dependencies.paneBounds?.(target) : null;
    root.classList.toggle('is-pane-docked', Boolean(bounds));
    if (bounds) {
      root.style.setProperty('--ns-md-pane-left', `${bounds.left}px`);
      root.style.setProperty('--ns-md-pane-width', `${bounds.width}px`);
    }
    refreshSelectionActions();
  };

  const fullSourceSelection = (selection: MarkdownSelection) => {
    if (!target || !session) return;
    let content = session.draft;
    let offset = 0;
    if (target.projection) {
      if (projectionSource === null) return;
      content = projectionSource;
      const body = markdownProjectionRanges(content, target.projection.target)?.body;
      if (!body) return;
      offset = content.slice(0, body.start).replace(/\r\n?/g, '\n').length;
    }
    return { content, range: { from: offset + selection.from, to: offset + selection.to } };
  };

  const capture = (destination: ExcerptDestination, selection: MarkdownSelection) => {
    if (!target || !session || !canCapture()) return;
    const source = fullSourceSelection(selection);
    const excerpt = source && createMarkdownExcerpt(source.content, source.range);
    if (!excerpt || !destination.place(excerpt)) return;
    if (target.excerptReview) {
      target.excerpt = excerpt;
      showExcerptLocation(target, session, false);
      locationStatus.textContent = `已记住第 ${excerpt.line} 行`;
    }
    if (usesLiveInput()) liveInput!.focus?.();
    else textarea.focus({ preventScroll: true });
  };

  const draftFromSource = (content: string, source: MarkdownSourceTarget, preserveBody = usesLiveInput()): string => {
    if (!source.projection) return content;
    const { target: anchor, field } = source.projection;
    const value = readMarkdownProjection(content, anchor)?.[field];
    if (value === undefined) throw new Error('原文中的位置已变化或有重名章节，请打开原文确认');
    if (field === 'body' && preserveBody) return value;
    return field === 'body' && !value.trim() ? '' : value.replace(/\r\n?/g, '\n');
  };

  const showDraft = (value: string, preservePosition = false) => {
    if (usesLiveInput()) liveInput!.setValue(value, preservePosition, resolveImage);
    else textarea.value = value;
  };

  const clearLocation = (clearHighlight = true) => {
    if (location.hidden) return;
    location.hidden = true;
    rememberButton.onclick = null;
    choices.replaceChildren();
    if (clearHighlight) liveInput?.revealRange?.(null);
  };

  const showExcerptLocation = (source: MarkdownSourceTarget, editSession: MarkdownEditSession, activate: boolean) => {
    if (!source.excerpt) return;
    const content = editSession.draft;
    const result = locateMarkdownExcerpt(content, source.excerpt);
    location.hidden = false;
    choices.hidden = result.kind !== 'ambiguous';
    choices.replaceChildren();
    rememberButton.hidden = true;
    rememberButton.onclick = null;
    if (activate) closeButton.focus({ preventScroll: true });
    const stillCurrent = () => target === source && session === editSession && editSession.draft === content;
    const reveal = (range: MarkdownSelection) => {
      if (usesLiveInput()) liveInput!.revealRange?.(range);
      else {
        textarea.setSelectionRange(range.from, range.to);
        textarea.scrollTop = Math.max(0, textarea.scrollHeight * range.from / Math.max(1, textarea.value.length) - textarea.clientHeight * .28);
      }
    };
    let selectedChoice: HTMLButtonElement | undefined;
    const showMatch = (match: MarkdownExcerptMatch, canRemember: boolean) => {
      if (!stillCurrent()) return;
      locationStatus.textContent = `原文 · 第 ${match.line} 行`;
      if (source.comparisonSide && match.headingPath) title.textContent = match.headingPath.split('#').join(' › ');
      reveal(match);
      rememberButton.hidden = !canRemember || !source.rememberExcerpt || !canCapture();
      rememberButton.onclick = () => {
        if (!stillCurrent() || !canCapture()) return;
        const excerpt = createMarkdownExcerpt(content, match);
        if (excerpt && source.rememberExcerpt?.(excerpt)) {
          source.excerpt = excerpt;
          if (source.excerptReview) {
            choices.hidden = true;
            source.excerptReview.confirmLocation = false;
          }
          rememberButton.hidden = true;
          locationStatus.textContent = `已记住第 ${match.line} 行`;
        }
      };
    };
    if (result.kind === 'found') {
      const match = result.match;
      const moved = match.from !== source.excerpt.from || match.line !== source.excerpt.line
        || match.headingPath !== source.excerpt.headingPath;
      showMatch(match, moved || Boolean(source.excerptReview?.confirmLocation));
    } else if (result.kind === 'ambiguous') {
      locationStatus.textContent = `原文有 ${result.matches.length} 处相同文字，请选择位置`;
      if (source.excerptReview && usesLiveInput()) liveInput!.revealRange?.({ from: 0, to: 0 });
      for (const match of result.matches.slice(0, 60)) {
        const button = document.createElement('button');
        button.type = 'button';
        const label = document.createElement('span');
        label.textContent = `第 ${match.line} 行${match.headingPath ? ` · ${match.headingPath.split('#').join(' › ')}` : ''}`;
        const text = document.createElement('small');
        text.textContent = match.context;
        button.append(label, text);
        if (source.excerptReview) button.setAttribute('aria-pressed', 'false');
        button.onclick = () => {
          if (source.excerptReview) {
            selectedChoice?.setAttribute('aria-pressed', 'false');
            selectedChoice = button;
            button.setAttribute('aria-pressed', 'true');
          }
          showMatch(match, true);
        };
        choices.appendChild(button);
      }
      if (result.matches.length > 60) {
        const detail = document.createElement('small');
        detail.textContent = '这里显示前 60 处，其余位置可在正文中查看。';
        choices.appendChild(detail);
      }
    } else {
      locationStatus.textContent = source.excerptReview
        ? '这篇笔记里找不到原句。可以圈出当前段落，记住新的位置。'
        : '这段原文可能已改写。原摘录仍保存在图中。';
      if (source.excerptReview) {
        const markdown = content.replace(/\r\n?/g, '\n');
        const offset = markdownFocusOffset(markdown, { heading: source.excerpt.heading, headingPath: source.excerpt.headingPath });
        reveal({ from: offset, to: offset });
      }
    }
  };

  const renderState = () => {
    const conflicted = !!session?.conflicted;
    const dirty = !!session?.dirty;
    const nextState = saving ? 'saving' : conflicted ? 'conflict' : dirty ? 'dirty' : 'saved';
    state.dataset.state = nextState;
    stateText.textContent = saving ? '正在保存…' : conflicted ? '外部修改' : dirty ? '未保存' : target?.editable === false ? '原文' : '已保存';
    conflict.hidden = !conflicted;
    const readOnly = target?.editable === false || (!!target?.projection && saving);
    textarea.readOnly = readOnly;
    if (usesLiveInput()) liveInput!.setReadOnly(readOnly);
    saveButton.disabled = saving || !target?.editable || (!dirty && !conflicted);
    saveButton.textContent = saving ? '正在保存…' : target?.editable === false ? '只读预览' : '保存原文';
    refreshSelectionActions();
  };

  const focusTarget = (activate = true) => {
    if (!target || !session) return;
    const editSession = session;
    const editTarget = target;
    const field = target.projection?.field;
    const offset = field === 'title' ? editSession.draft.length
      : field === 'body' ? Math.max(0, editSession.draft.search(/\S/)) : markdownFocusOffset(editSession.draft, target);
    requestAnimationFrame(() => {
      if (session !== editSession || target !== editTarget) return;
      if (editTarget.excerpt) {
        showExcerptLocation(editTarget, editSession, activate);
        return;
      }
      if (usesLiveInput()) {
        liveInput!.focusAt(offset);
        return;
      }
      textarea.focus();
      const position = editSession.draft.slice(0, offset).replace(/\r\n?/g, '\n').length;
      textarea.setSelectionRange(position, position);
      const ratio = textarea.value.length > 0 ? position / textarea.value.length : 0;
      textarea.scrollTop = Math.max(0, textarea.scrollHeight * ratio - textarea.clientHeight * .28);
    });
  };

  const save = async (force = false) => {
    if (!target || !session || saving || target.editable === false) return;
    const editTarget = target;
    const editSession = session;
    const projection = editTarget.projection;
    if (projection && (force || !editSession.dirty)) return;
    saving = true;
    renderState();
    let refreshFailed = false;
    let returnRequested = false;
    try {
      const diskContent = await dependencies.readFile(editTarget);
      if (session !== editSession) return;
      const draft = editSession.draft;
      let plan: MarkdownSavePlan;
      if (projection) {
        if (diskContent !== projectionSource) {
          editSession.recordConflict(diskContent);
          plan = { kind: 'conflict', diskContent };
        } else {
          const content = replaceMarkdownProjection(diskContent, projection.target, {
            [projection.field]: draft,
            preserveBodyLineEndings: usesLiveInput(),
          });
          if (content === null) throw new Error(projection.field === 'title' ? '章节标题需要保留一行非空文字' : '找不到对应的正文，请重新打开投影');
          plan = { kind: 'write', content };
        }
      } else {
        plan = editSession.planSave(diskContent, force);
      }
      if (plan.kind === 'noop') return;
      if (plan.kind === 'conflict') {
        dependencies.notify?.('原文在别处已改变；你的草稿没有丢失', 'warning');
        return;
      }
      const result = await dependencies.writeFile(editTarget, plan.content, diskContent);
      if ('conflict' in result) {
        if (session === editSession) {
          editSession.recordConflict(result.content);
          dependencies.notify?.('原文在写入前已改变；你的草稿没有丢失', 'warning');
        }
        return;
      }
      editSession.acceptSaved(projection ? draft : plan.content);
      try {
        await dependencies.onSaved?.(editTarget, plan.content);
      } catch {
        refreshFailed = true;
      }
    } catch (error) {
      dependencies.notify?.(`保存失败：${error instanceof Error ? error.message : String(error)}`, 'error');
      return;
    } finally {
      returnRequested = closeAfterSave;
      closeAfterSave = false;
      saving = false;
      renderState();
    }
    dependencies.notify?.(projection ? '已保存到 Obsidian 原文' : `已保存“${editTarget.title}”`, 'success');
    if (refreshFailed) dependencies.notify?.('原文已保存，暂时无法刷新图投影', 'warning');
    if (session !== editSession) return;
    if (projection) closeNow();
    else if (returnRequested) await requestClose(true);
  };

  const reload = async () => {
    if (!target || !session || saving) return;
    const editTarget = target;
    const editSession = session;
    const editLocation = targetLocation;
    const draft = editSession.draft;
    const current = () => session === editSession && targetLocation === editLocation && !saving && editSession.draft === draft;
    if (editSession.dirty && !await dependencies.confirmDiscard(editTarget.title)) return;
    if (!current()) return;
    try {
      const content = await dependencies.readFile(editTarget);
      if (!current()) return;
      const latest = draftFromSource(content, editTarget);
      projectionSource = editTarget.projection ? content : null;
      editSession.reload(latest);
      showDraft(latest);
      renderState();
      focusTarget();
      dependencies.notify?.('已载入磁盘上的最新原文', 'info');
    } catch (error) {
      if (current()) dependencies.notify?.(`重新载入失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const closeNow = () => {
    closeReferences();
    closeAfterSave = false;
    openRequest++;
    const active = document.activeElement as HTMLElement | null;
    if (active && root.contains(active)) active.blur();
    root.hidden = true;
    root.classList.remove('is-visible');
    container.classList.remove('is-markdown-editor-open');
    target = null;
    targetLocation = null;
    session = null;
    projectionSource = null;
    resolveImage = undefined;
    liveInput?.setImageResolver?.(undefined);
    clearLocation();
    refreshPaneContext();
  };

  const requestClose = async (returnToGraph = false): Promise<boolean> => {
    if (saving) {
      if (returnToGraph) closeAfterSave = true;
      return false;
    }
    const editSession = session;
    if (editSession?.dirty && !await dependencies.confirmDiscard(target?.title || '这篇笔记')) return false;
    if (saving || session !== editSession) return false;
    const returnToExcerpt = returnToGraph ? target?.returnToExcerpt : undefined;
    closeNow();
    returnToExcerpt?.();
    return true;
  };

  const updateDraft = (content: string) => {
    if (saving && target?.projection) return;
    if (content !== session?.draft) closeAfterSave = false;
    closeReferences();
    session?.updateDraft(content);
    clearLocation(false);
    renderState();
  };
  textarea.addEventListener('input', () => updateDraft(textarea.value));
  textarea.addEventListener('select', refreshSelectionActions);
  excerptButton.addEventListener('mousedown', event => event.preventDefault());
  excerptButton.addEventListener('click', () => {
    const selection = selectedRange();
    if (selection && displayedDestination) capture(displayedDestination, selection);
  });
  referenceButton.addEventListener('mousedown', event => event.preventDefault());
  referenceButton.addEventListener('click', () => {
    if (referencePanel?.open) { closeReferences(true); return; }
    const selection = selectedRange();
    if (!target || !selection || !referencePanel || !canCapture()) return;
    const source = fullSourceSelection(selection);
    if (!source) return;
    referenceSelection = selection;
    referencePanel.render({ groups: [], indexing: true, unreadable: 0 });
    referencePanel.show();
    referenceButton.setAttribute('aria-expanded', 'true');
    stopReferenceLookup = dependencies.lookupReferences?.(target, source.content, source.range, results => {
      if (referencePanel.open && referenceSelection === selection) referencePanel.render(results);
    });
    if (!stopReferenceLookup) referencePanel.render({ groups: [], indexing: false, unreadable: 0, unavailable: true });
  });
  const openExcerptMenu = (event: MouseEvent) => {
    if (!target || !session || !canCapture() || !dependencies.showExcerptMenu) return;
    const selection = selectedRange();
    const destination = selection && dependencies.excerptDestination?.(target);
    if (!selection || !destination) return;
    const source = target;
    const editSession = session;
    const text = editSession.draft.replace(/\r\n?/g, '\n').slice(selection.from, selection.to);
    dependencies.showExcerptMenu(event, destination.label, text, () => {
      if (target === source && session === editSession) capture(destination, selection);
    });
  };
  liveHost.addEventListener('contextmenu', openExcerptMenu);
  textarea.addEventListener('contextmenu', openExcerptMenu);
  closeButton.addEventListener('click', () => { void requestClose(true); });
  root.querySelector('[data-action="reload"]')?.addEventListener('click', () => { void reload(); });
  root.querySelector('[data-action="overwrite"]')?.addEventListener('click', () => { void save(true); });
  saveButton.addEventListener('click', () => { void save(); });
  obsidianButton.addEventListener('click', () => { if (target) dependencies.openInObsidian?.(target); });
  evidenceListButton.addEventListener('click', async () => {
    const returnToEvidence = target?.returnToEvidence;
    if (returnToEvidence && await requestClose()) returnToEvidence();
  });
  root.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' && referencePanel?.open) {
      event.preventDefault();
      event.stopPropagation();
      closeReferences(true);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key === 'Enter' && !event.repeat) {
      const selection = selectedRange();
      const destination = selection && target && dependencies.excerptDestination?.(target);
      if (destination && selection) {
        event.preventDefault();
        if (canCapture()) capture(destination, selection);
        else dependencies.notify?.('先保存原文，再引用这段文字', 'info');
      }
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's'
      || event.key === 'Enter' && target?.projection?.field === 'title' && event.target === textarea) {
      event.preventDefault();
      void save();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      void requestClose(true);
    }
  });

  return {
    element: root,
    focus: () => closeButton.focus({ preventScroll: true }),
    rememberPosition(restoreFocus = true) {
      const source = target, editSession = session, draft = session?.draft;
      const live = usesLiveInput();
      const restoreLive = live ? liveInput?.rememberPosition?.() : undefined;
      const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = textarea;
      const focused = root.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
      return () => {
        if (target !== source || session !== editSession || root.hidden) return;
        if (session?.draft === draft) {
          if (live) restoreLive?.();
          else {
            textarea.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
            textarea.scrollTop = scrollTop;
            textarea.scrollLeft = scrollLeft;
          }
        }
        if (restoreFocus) {
          if (focused?.isConnected) focused.focus({ preventScroll: true });
          else closeButton.focus({ preventScroll: true });
        }
      };
    },
    async open(nextTarget, sourceContent, activate = true) {
      if (saving) return false;
      const request = ++openRequest;
      const sameTarget = target?.absolutePath === nextTarget.absolutePath
        && JSON.stringify(target.projection) === JSON.stringify(nextTarget.projection);
      const approvedDiscard = !sameTarget && session?.dirty ? session.draft : undefined;
      if (approvedDiscard !== undefined && !await dependencies.confirmDiscard(target?.title || '这篇笔记')) return false;
      if (request !== openRequest) return false;
      try {
        let draft: string | undefined;
        if (!sameTarget || !session) {
          const content = sourceContent ?? await dependencies.readFile(nextTarget);
          if (request !== openRequest || saving) return false;
          draft = draftFromSource(content, nextTarget, Boolean(liveInput || dependencies.createLiveInput));
          if (nextTarget.projection?.field !== 'title' && !liveInput && dependencies.createLiveInput) {
            liveInputLoading ??= dependencies.createLiveInput(liveHost, updateDraft, refreshSelectionActions).finally(() => { liveInputLoading = undefined; });
            liveInput = await liveInputLoading;
            if (request !== openRequest || saving) return false;
          }
          // Reads can leave the original editor usable while the next note loads.
          if (session?.dirty && session.draft !== approvedDiscard) {
            dependencies.notify?.('加载原文期间有新输入，草稿已保留', 'info');
            return false;
          }
          session = new MarkdownEditSession(draft);
          projectionSource = nextTarget.projection ? content : null;
        }
        closeReferences();
        target = nextTarget;
        targetLocation = Object.freeze({ path: nextTarget.path, absolutePath: nextTarget.absolutePath });
        clearLocation();
        const field = target.projection?.field;
        resolveImage = field !== 'title' ? dependencies.imageResolver?.(nextTarget) : undefined;
        const name = field === 'title' ? '修改章节标题' : field === 'body' ? '修改正文' : 'Markdown 原文';
        root.dataset.projectionField = field || '';
        root.setAttribute('aria-label', name);
        const subject = nextTarget.captureFor ?? nextTarget.excerptReview?.relation;
        eyebrow.textContent = nextTarget.comparisonSide ? `${nextTarget.comparisonSide} · ${nextTarget.path}`
          : nextTarget.captureFor ? `附到 ${nextTarget.captureFor}` : nextTarget.excerptReview ? `依据 · ${subject}` : name;
        eyebrow.title = subject ?? '';
        textarea.setAttribute('aria-label', name);
        liveHost.hidden = !usesLiveInput();
        textarea.hidden = usesLiveInput();
        if (usesLiveInput()) liveInput!.setLabel(name);
        if (draft !== undefined) showDraft(draft);
        if (draft === undefined || !usesLiveInput()) liveInput?.setImageResolver?.(resolveImage);
        overwriteButton.hidden = Boolean(field);
        conflictHint.textContent = field
          ? '草稿仍在。你可以复制草稿，再载入最新版。'
          : '你的草稿仍在。请选择重新载入，或确认用当前草稿覆盖。';
        title.textContent = nextTarget.title;
        title.title = nextTarget.excerptReview ? nextTarget.path : '';
        const returnLabel = nextTarget.returnToExcerpt ? nextTarget.returnLabel ?? '返回摘录' : '关闭';
        closeLabel.textContent = returnLabel;
        closeButton.title = `${returnLabel} (Esc)`;
        closeButton.setAttribute('aria-label', returnLabel);
        closeButton.classList.toggle('is-returning', Boolean(nextTarget.returnToExcerpt));
        hint.textContent = subject ? `Esc ${returnLabel}` : 'Ctrl + S 保存 · Esc 返回画布';
        root.classList.toggle('is-reviewing-evidence', Boolean(nextTarget.excerptReview));
        root.classList.toggle('is-capturing-evidence', Boolean(subject));
        root.classList.toggle('is-comparing-evidence', Boolean(nextTarget.comparisonSide));
        saveButton.hidden = Boolean(subject);
        obsidianButton.hidden = !dependencies.openInObsidian;
        evidenceListButton.hidden = !nextTarget.returnToEvidence;
        root.hidden = false;
        container.classList.add('is-markdown-editor-open');
        requestAnimationFrame(() => root.classList.add('is-visible'));
        refreshPaneContext();
        renderState();
        if (activate || nextTarget.excerpt) focusTarget(activate);
        return true;
      } catch (error) {
        dependencies.notify?.(`无法读取原文：${error instanceof Error ? error.message : String(error)}`, 'error');
        return false;
      }
    },
    requestClose,
    closeNow,
    hasDraft: () => !!session?.dirty,
    isOpen: () => !root.hidden,
    activePath: () => target?.path || null,
    activeTarget: () => targetLocation,
    relocateTarget(expected, next) {
      if (!target || !session || root.hidden || saving || targetLocation !== expected) return false;
      const { path, absolutePath } = next;
      if (!path || !absolutePath || (path === expected.path && absolutePath === expected.absolutePath)) return false;
      closeReferences();
      target.path = path;
      target.absolutePath = absolutePath;
      targetLocation = Object.freeze({ path, absolutePath });
      resolveImage = usesLiveInput() ? dependencies.imageResolver?.(target) : undefined;
      liveInput?.setImageResolver?.(resolveImage);
      if (target.comparisonSide) eyebrow.textContent = `${target.comparisonSide} · ${path}`;
      if (target.excerptReview) title.title = path;
      refreshSelectionActions();
      return true;
    },
    hasTarget: candidate => target === candidate && !root.hidden,
    refreshPaneContext,
    async handleExternalChange(path, sourceContent) {
      if (!target || !session || target.path !== path) return;
      const editSession = session;
      const editTarget = target;
      const editLocation = targetLocation;
      const baseline = projectionSource ?? editSession.baseContent;
      const current = () => session === editSession && targetLocation === editLocation && !saving;
      try {
        const diskContent = sourceContent ?? await dependencies.readFile(editTarget);
        if (!current() || (projectionSource ?? editSession.baseContent) !== baseline) return;
        if (diskContent !== baseline) closeReferences();
        if (editSession.dirty) {
          if (diskContent !== baseline) editSession.recordConflict(diskContent);
          if (editSession.conflicted) dependencies.notify?.('正在编辑的原文已在外部改变；草稿已保留', 'warning');
        } else {
          if (diskContent === baseline) return;
          const draft = draftFromSource(diskContent, editTarget);
          projectionSource = editTarget.projection ? diskContent : null;
          editSession.reload(draft);
          showDraft(draft, !editTarget.excerpt);
          if (editTarget.excerpt) focusTarget(false);
        }
        renderState();
      } catch {
        if (!current()) return;
        closeReferences();
        dependencies.notify?.('正在编辑的原文已移动或暂时无法读取', 'warning');
      }
    },
  };
}
