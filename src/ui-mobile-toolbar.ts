import { Z_MOBILE_TOOLBAR, V } from './layout-constants';
import { isCapacitor } from './fs-mobile';
import { MobileToolbarGesture } from './mobile-toolbar-gesture';

export interface MobileToolbarSelectionState {
  /** Whether one card/node is selected and can be opened or entered. */
  hasSelection: boolean;
  /** True only when the selection is one ordinary (non-structure) node. */
  isSingleOrdinaryNode: boolean;
  /** Whether the selected node's heading may be promoted. */
  canRaiseHeading: boolean;
  /** Whether the selected node's heading may be demoted. */
  canLowerHeading: boolean;
}

export interface MobileToolbarCallbacks {
  createNode: () => void;
  /** Creates a child for the single selected ordinary node. */
  createChildNode?: () => void;
  /** Opens the selected card, source, reference, structure, or local context. */
  activateSelection?: () => void;
  /** Promotes the selected node's heading level. */
  raiseHeading?: () => void;
  /** Demotes the selected node's heading level. */
  lowerHeading?: () => void;
  /** Returns selection-dependent availability for creation and heading actions. */
  getSelectionState?: () => MobileToolbarSelectionState;
  undo: () => void;
  redo: () => void;
  fitView: () => void;
  toggleLinkMode: () => boolean;
  toggleBoxSelectMode: () => boolean;
  getLinkActive: () => boolean;
  getLinkSourceLabel: () => string | null;
  getRelationCaptionAction: () => string | null;
  editRelationCaption: () => void;
  getBoxSelectActive: () => boolean;
  getBoxSelectEnabled: () => boolean;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

export interface MobileToolbarController {
  element: HTMLElement;
  sync(): void;
  destroy(): void;
}

export function createMobileToolbar(callbacks: MobileToolbarCallbacks): MobileToolbarController {
  const bar = document.createElement('div');
  bar.className = 'fg-mobile-toolbar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', '画布快捷操作');

  let barLeft: number | null = null;
  let barTop: number | null = null;

  bar.style.cssText = [
    'position:fixed; bottom:calc(10px + env(safe-area-inset-bottom, 0px) + var(--ns-visual-bottom, 0px)); left:50%; transform:translateX(-50%)',
    `z-index:${Z_MOBILE_TOOLBAR}`,
    'display:flex; gap:6px; padding:6px 10px',
    `background:${V('--fg-surface-glass', 'rgba(63,63,63,0.85)')}`,
    'backdrop-filter:blur(var(--fg-glass-blur, 14px))',
    '-webkit-backdrop-filter:blur(var(--fg-glass-blur, 14px))',
    `border:1px solid ${V('--fg-glass-border', 'rgba(255,255,255,0.08)')}`,
    `border-radius:${V('--fg-radius-lg', '14px')}`,
    `box-shadow:${V('--fg-shadow-md', '0 4px 16px rgba(0,0,0,0.4)')}`,
    'padding-bottom:6px',
    'touch-action:none',
    'transition:opacity 0.25s ease',
  ].join(';');

  const makeBtn = (text: string, label: string, onClick: () => void, shortLabel = label): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.className = 'fg-mobile-action';
    btn.type = 'button';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.dataset.shortLabel = shortLabel;
    const icon = document.createElement('span');
    icon.className = 'fg-mobile-action-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = text;
    const visibleLabel = document.createElement('span');
    visibleLabel.className = 'fg-mobile-action-label';
    visibleLabel.setAttribute('aria-hidden', 'true');
    visibleLabel.textContent = shortLabel;
    btn.append(icon, visibleLabel);
    btn.style.cssText = [
      'min-width:44px; height:44px; padding:4px 10px',
      'font-size:18px; line-height:1',
      `border:1px solid ${V('--fg-glass-border', 'rgba(255,255,255,0.08)')}`,
      `border-radius:${V('--fg-radius-md', '10px')}`,
      `background:${V('--fg-button-bg', 'rgba(255,255,255,0.06)')}`,
      `color:${V('--fg-text', '#fff')}`,
      'cursor:pointer',
      'transition:background 0.15s ease, color 0.15s ease, opacity 0.15s ease',
      'display:flex; align-items:center; justify-content:center',
    ].join(';');
    btn.onclick = onClick;
    return btn;
  };

  const setToggleState = (button: HTMLButtonElement, active: boolean) => {
    button.setAttribute('aria-pressed', String(active));
    button.style.background = active ? 'var(--fg-accent,#5B8FF9)' : '';
    button.style.color = active ? 'var(--fg-accent-text,#fff)' : '';
  };

  const runAndSync = (action: () => void) => {
    action();
    sync();
  };

  const createBtn = makeBtn('+', '新建节点', () => {
    const selection = callbacks.getSelectionState?.();
    if (selection?.isSingleOrdinaryNode && callbacks.createChildNode) {
      runAndSync(callbacks.createChildNode);
      return;
    }
    runAndSync(callbacks.createNode);
  }, '记录');
  const undoBtn = makeBtn('↩', '撤销', () => runAndSync(callbacks.undo), '撤销');
  const linkBtn = makeBtn('↔', '连线模式', () => runAndSync(callbacks.toggleLinkMode), '连线');
  linkBtn.setAttribute('aria-pressed', 'false');
  const linkLabel = linkBtn.querySelector<HTMLElement>('.fg-mobile-action-label')!;
  const linkStatus = document.createElement('div');
  linkStatus.className = 'fg-mobile-link-status';
  linkStatus.setAttribute('role', 'status');
  linkStatus.hidden = true;
  const relationAction = document.createElement('button');
  relationAction.type = 'button';
  relationAction.className = 'fg-mobile-relation-action';
  relationAction.hidden = true;
  relationAction.onclick = () => runAndSync(callbacks.editRelationCaption);
  const fitBtn = makeBtn('◎', '适配全部节点', () => runAndSync(callbacks.fitView), '全览');
  const moreBtn = makeBtn('⋯', '更多操作', () => setMenuOpen(!menuOpen), '更多');
  moreBtn.setAttribute('aria-haspopup', 'menu');
  moreBtn.setAttribute('aria-expanded', 'false');

  const menu = document.createElement('div');
  menu.className = 'fg-mobile-toolbar-menu';
  menu.setAttribute('role', 'menu');
  menu.style.cssText = [
    'position:absolute; right:6px; bottom:calc(100% + 8px)',
    'display:none; min-width:132px; padding:6px; gap:4px; flex-direction:column',
    `background:${V('--fg-surface-glass', 'rgba(63,63,63,0.94)')}`,
    `border:1px solid ${V('--fg-glass-border', 'rgba(255,255,255,0.08)')}`,
    `border-radius:${V('--fg-radius-md', '10px')}`,
    `box-shadow:${V('--fg-shadow-md', '0 4px 16px rgba(0,0,0,0.4)')}`,
  ].join(';');

  const redoBtn = makeBtn('↪', '重做', () => {
    runAndSync(callbacks.redo);
    setMenuOpen(false);
  });
  redoBtn.classList.add('fg-mobile-menu-action');
  redoBtn.setAttribute('role', 'menuitem');
  redoBtn.style.width = '100%';

  const openBtn = makeBtn('↗', '打开所选内容', () => {
    if (callbacks.activateSelection) runAndSync(callbacks.activateSelection);
    setMenuOpen(false);
  }, '打开');
  openBtn.classList.add('fg-mobile-menu-action');
  openBtn.setAttribute('role', 'menuitem');
  openBtn.style.width = '100%';

  const boxBtn = makeBtn('⬚', '框选模式', () => {
    runAndSync(callbacks.toggleBoxSelectMode);
    setMenuOpen(false);
  });
  boxBtn.classList.add('fg-mobile-menu-action');
  boxBtn.setAttribute('role', 'menuitemcheckbox');
  boxBtn.setAttribute('aria-checked', 'false');
  boxBtn.style.width = '100%';

  const raiseHeadingBtn = makeBtn('⇧', '提升层级', () => {
    if (callbacks.raiseHeading) runAndSync(callbacks.raiseHeading);
    setMenuOpen(false);
  });
  raiseHeadingBtn.classList.add('fg-mobile-menu-action');
  raiseHeadingBtn.setAttribute('role', 'menuitem');
  raiseHeadingBtn.style.width = '100%';

  const lowerHeadingBtn = makeBtn('⇩', '降低层级', () => {
    if (callbacks.lowerHeading) runAndSync(callbacks.lowerHeading);
    setMenuOpen(false);
  });
  lowerHeadingBtn.classList.add('fg-mobile-menu-action');
  lowerHeadingBtn.setAttribute('role', 'menuitem');
  lowerHeadingBtn.style.width = '100%';

  menu.append(openBtn, redoBtn, boxBtn);
  menu.append(raiseHeadingBtn, lowerHeadingBtn);
  bar.append(createBtn, undoBtn, linkBtn, fitBtn, moreBtn, linkStatus, relationAction, menu);

  let menuOpen = false;
  const setMenuOpen = (open: boolean) => {
    menuOpen = open;
    menu.style.display = open ? 'flex' : 'none';
    moreBtn.setAttribute('aria-expanded', String(open));
  };

  const syncDisabled = (button: HTMLButtonElement, disabled: boolean) => {
    button.disabled = disabled;
    button.style.opacity = disabled ? '0.45' : '';
  };

  const sync = () => {
    const selection = callbacks.getSelectionState?.() ?? {
      hasSelection: false,
      isSingleOrdinaryNode: false,
      canRaiseHeading: false,
      canLowerHeading: false,
    };
    const createsChild = selection.isSingleOrdinaryNode && !!callbacks.createChildNode;
    const createLabel = createsChild ? '新建子节点' : '新建节点';
    createBtn.title = createLabel;
    createBtn.setAttribute('aria-label', createLabel);

    const linking = callbacks.getLinkActive();
    const source = linking ? callbacks.getLinkSourceLabel() : null;
    const status = !linking ? '' : source ? `从「${source}」连线` : '点一个节点作为起点';
    setToggleState(linkBtn, linking);
    const linkAction = linking ? '取消连线' : '连线模式';
    if (linkBtn.title !== linkAction) {
      linkBtn.title = linkAction;
      linkBtn.setAttribute('aria-label', linkAction);
      linkLabel.textContent = linking ? '取消' : '连线';
    }
    if (linkStatus.textContent !== status) linkStatus.textContent = status;
    linkStatus.hidden = !linking;
    bar.classList.toggle('is-linking', linking);
    const action = linking ? null : callbacks.getRelationCaptionAction();
    if (action && relationAction.textContent !== action) relationAction.textContent = action;
    relationAction.hidden = !action;
    bar.classList.toggle('has-relation-action', Boolean(action));
    const boxActive = callbacks.getBoxSelectActive();
    boxBtn.setAttribute('aria-checked', String(boxActive));
    boxBtn.style.background = boxActive ? 'var(--fg-accent,#5B8FF9)' : '';
    boxBtn.style.color = boxActive ? 'var(--fg-accent-text,#fff)' : '';
    boxBtn.disabled = !callbacks.getBoxSelectEnabled();
    boxBtn.style.opacity = boxBtn.disabled ? '0.45' : '';
    syncDisabled(raiseHeadingBtn, !callbacks.raiseHeading || !selection.canRaiseHeading);
    syncDisabled(lowerHeadingBtn, !callbacks.lowerHeading || !selection.canLowerHeading);
    syncDisabled(openBtn, !callbacks.activateSelection || !selection.hasSelection);
    syncDisabled(undoBtn, !callbacks.canUndo());
    syncDisabled(redoBtn, !callbacks.canRedo());
  };

  const viewportBounds = () => {
    const vv = window.visualViewport;
    return vv
      ? { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height }
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  };

  const clampPosition = () => {
    if (barLeft === null || barTop === null) return;
    const bounds = viewportBounds();
    const margin = 6;
    const left = Math.max(bounds.left + margin, Math.min(bounds.left + bounds.width - bar.offsetWidth - margin, barLeft));
    const top = Math.max(bounds.top + margin, Math.min(bounds.top + bounds.height - bar.offsetHeight - margin, barTop));
    bar.style.left = `${left}px`;
    bar.style.top = `${top}px`;
    bar.style.bottom = 'auto';
    bar.style.transform = 'none';
    bar.classList.toggle('is-link-status-below', top < bounds.top + 46);
  };

  const touchPointer = matchMedia('(any-pointer: coarse)');
  const updateViewport = () => {
    const desktop = Boolean((window as Window & { electronAPI?: unknown }).electronAPI);
    const visible = isCapacitor() || touchPointer.matches || (!desktop && window.innerWidth < 820);
    document.documentElement.classList.toggle('has-mobile-toolbar', visible);
    bar.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      setMenuOpen(false);
      return;
    }
    clampPosition();
    sync();
  };

  const gesture = new MobileToolbarGesture();
  let dragOrigin: { left: number; top: number } | null = null;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || gesture.pointerId !== null || (e.target as Element).closest('.fg-mobile-toolbar-menu')) return;
    const rect = bar.getBoundingClientRect();
    dragOrigin = { left: rect.left, top: rect.top };
    const fromButton = !!(e.target as Element).closest('button');
    gesture.begin(e.pointerId, e.clientX, e.clientY, fromButton);
    if (!fromButton) {
      bar.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const move = gesture.move(e.pointerId, e.clientX, e.clientY);
    if (!move || !dragOrigin) return;
    if (move.started) {
      if (!bar.hasPointerCapture(e.pointerId)) bar.setPointerCapture(e.pointerId);
      bar.classList.add('is-dragging-toolbar');
    }
    if (!move.dragging) return;
    barLeft = dragOrigin.left + move.dx;
    barTop = dragOrigin.top + move.dy;
    clampPosition();
    e.preventDefault();
  };

  const onPointerEnd = (e: PointerEvent) => {
    if (gesture.pointerId !== e.pointerId) return;
    gesture.end(e.pointerId);
    if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
    dragOrigin = null;
    bar.classList.remove('is-dragging-toolbar');
  };

  const onPointerCancel = (e: PointerEvent) => {
    if (gesture.pointerId !== e.pointerId) return;
    gesture.cancel();
    if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
    dragOrigin = null;
    bar.classList.remove('is-dragging-toolbar');
  };

  const onClickCapture = (e: MouseEvent) => {
    if (!gesture.consumeClickSuppression()) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  };

  const onDocumentPointerDown = (e: PointerEvent) => {
    if (menuOpen && !bar.contains(e.target as Node)) setMenuOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && menuOpen) {
      setMenuOpen(false);
      moreBtn.focus();
    }
  };

  bar.addEventListener('pointerdown', onPointerDown);
  bar.addEventListener('pointermove', onPointerMove);
  bar.addEventListener('pointerup', onPointerEnd);
  bar.addEventListener('pointercancel', onPointerCancel);
  bar.addEventListener('click', onClickCapture, true);
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', updateViewport);
  window.addEventListener('orientationchange', updateViewport);
  touchPointer.addEventListener('change', updateViewport);
  window.visualViewport?.addEventListener('resize', updateViewport);
  window.visualViewport?.addEventListener('scroll', updateViewport);
  updateViewport();

  const destroy = () => {
    bar.removeEventListener('pointerdown', onPointerDown);
    bar.removeEventListener('pointermove', onPointerMove);
    bar.removeEventListener('pointerup', onPointerEnd);
    bar.removeEventListener('pointercancel', onPointerCancel);
    bar.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('pointerdown', onDocumentPointerDown);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', updateViewport);
    window.removeEventListener('orientationchange', updateViewport);
    touchPointer.removeEventListener('change', updateViewport);
    window.visualViewport?.removeEventListener('resize', updateViewport);
    window.visualViewport?.removeEventListener('scroll', updateViewport);
    document.documentElement.classList.remove('has-mobile-toolbar');
    bar.remove();
  };

  return { element: bar, sync, destroy };
}
