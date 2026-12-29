import './workbench-home.css';
import { createWorkbenchGallery, type WorkbenchCoverAnchor, type WorkbenchGalleryEntry } from './workbench-gallery';
import { createWorkbenchWordSea } from './workbench-word-sea';
import { createWorkbenchFileTree } from './workbench-file-tree';
import { createWorkbenchSearch, type OpenSearchComparison, type OpenSearchResult } from './workbench-search';
import type { WorkspaceSearchIndex, WorkspaceSearchResult } from './workspace-search';
import type { WorkspaceRelationPreview } from './workspace-search-preview';
import { bindContextMenuTrigger } from './context-menu-trigger';
import { closeContextMenu, showActionWheel, showContextWheel, type ContextMenuItem } from './ui-contextmenu';

export interface WorkbenchSpace {
  id: string;
  title: string;
  detail?: string;
  example?: boolean;
  kind?: 'library' | 'folder' | 'resource';
}

export interface WorkbenchHomeModel {
  current?: WorkbenchSpace | null;
  spaces?: readonly WorkbenchSpace[];
  location?: { id: string; title: string; parentTitle: string } | null;
  paneTarget?: string;
  pickingForExcerpt?: boolean;
  choosingIdeaDestination?: boolean;
  resumeSpaceIds?: readonly string[];
  recoveryAvailable?: boolean;
  showAtStartup?: boolean;
  canReturnToCanvas?: boolean;
  workspaceUnavailable?: string;
}

export type WorkbenchSpaceMenu = (x: number, y: number, trigger: HTMLElement, space: WorkbenchGalleryEntry, open: () => void) => void;
type WheelCommand = { icon: string; item: ContextMenuItem };

export interface WorkbenchHomeActions {
  onContinue(anchor?: WorkbenchCoverAnchor): void;
  onOpen(space: WorkbenchSpace, anchor?: WorkbenchCoverAnchor): void;
  onOpenBeside?(space: WorkbenchSpace): void;
  onSearch?(): WorkspaceSearchIndex | undefined;
  onOpenSearchResult?: OpenSearchResult;
  onOpenSearchComparison?: OpenSearchComparison;
  onPreviewSearchResult?(result: WorkspaceSearchResult, index: WorkspaceSearchIndex, version: object): Promise<WorkspaceRelationPreview | null>;
  listReadingRoutes?(spaceId: string): readonly { id: string; title: string }[];
  onOpenReadingRoute?(space: WorkbenchSpace, routeId: string, anchor?: WorkbenchCoverAnchor): void;
  listGraphPrints?(spaceId: string): readonly { id: string; title: string }[];
  onOpenGraphPrint?(space: WorkbenchSpace, printId: string, trigger: HTMLElement): void;
  onRestoreAutomaticCover?(space: WorkbenchSpace): void;
  hasPrintCover?(spaceId: string): boolean;
  onResumePosition?(): void;
  onVisibleSpaces(spaces: readonly WorkbenchSpace[]): void;
  onNewSpace(): void;
  onOpenLibrary(): void;
  onBack?(): void;
  onRenameSpace(space: WorkbenchSpace): void;
  onDuplicateSpace(space: WorkbenchSpace): void;
  onDeleteSpace(space: WorkbenchSpace): void;
  onRestore?(): void;
  onRecord?(initial?: string): void;
  onShowAtStartupChange?(value: boolean): void;
  onDismiss(): void;
}

export function createWorkbenchHome(actions: WorkbenchHomeActions, windowControls?: HTMLElement) {
  const controlsHost = windowControls?.parentElement;
  const element = document.createElement('dialog');
  element.className = 'ns-home';
  element.setAttribute('aria-label', 'NodeSpace 主界面');
  const menuLayer = document.createElement('div');
  menuLayer.className = 'ns-home-menu-layer';
  let model: WorkbenchHomeModel = {};
  let returnFocus: HTMLElement | null = null;
  let desktopPreview: HTMLButtonElement | null = null;
  let desktopPreviewSize = { width: 0, height: 0 };
  let desktopPreviewFrame = 0;
  let desktopReturnCardId: string | undefined;
  let departure: Animation | null = null;
  const isPicking = () => Boolean(model.paneTarget || model.choosingIdeaDestination);
  const galleryLocation = () => model.choosingIdeaDestination ? '\0workbench-idea-destination' : model.location?.id;
  const openSpace = (space: WorkbenchGalleryEntry, anchor?: WorkbenchCoverAnchor) => {
    if (space.back) actions.onBack?.();
    else if (!isPicking() && space.kind !== 'library' && space.kind !== 'folder' && space.id === model.current?.id) actions.onContinue(anchor);
    else actions.onOpen(space, anchor);
  };

  function showWheel(x: number, y: number, trigger: HTMLElement, label: string, commands: WheelCommand[], remaining: ContextMenuItem[] = []) {
    const bounds = menuLayer.getBoundingClientRect();
    const fallback = [...commands.map(({ item }) => item), ...remaining];
    showContextWheel(menuLayer, x - bounds.left, y - bounds.top, commands, remaining, fallback, {
      label, returnFocus: trigger, clearSelection: false,
    });
  }

  function resumeCommand(id?: string): WheelCommand[] {
    const resume = actions.onResumePosition;
    return !isPicking() && resume && model.resumeSpaceIds?.length && (!id || model.resumeSpaceIds.includes(id))
      ? [{ icon: 'context', item: { label: '继续上次并排', action: resume } }] : [];
  }

  const showSpaceMenu: WorkbenchSpaceMenu = (x, y, trigger, space, open) => {
    const commands: WheelCommand[] = [space.back
      ? { icon: 'back', item: { label: space.title, action: open } }
      : { icon: 'open', item: { label: model.choosingIdeaDestination ? '选用此空间' : '打开', action: open } }];
    if (!isPicking() && !space.back && space.kind !== 'library' && space.kind !== 'folder' && actions.onOpenBeside) {
      commands.push({ icon: 'context', item: { label: '并排打开', action: () => actions.onOpenBeside?.(space) } });
    }
    if (!isPicking() && !space.back && !space.kind && actions.onOpenReadingRoute) {
      const routes = actions.listReadingRoutes?.(space.id);
      if (routes?.length) commands.push({
        icon: 'open',
        item: {
          label: '阅读路线',
          children: routes.map(route => ({
            label: route.title,
            action: () => actions.onOpenReadingRoute?.(space, route.id, gallery.visibleCover(space.id)),
          })),
        },
      });
    }
    if (!isPicking() && !space.back && !space.kind && actions.onOpenGraphPrint) {
      const prints = actions.listGraphPrints?.(space.id);
      if (prints?.length) commands.push({
        icon: 'open',
        item: {
          label: '图页',
          children: prints.map(page => ({
            label: page.title,
            action: () => actions.onOpenGraphPrint?.(space, page.id, trigger),
          })),
        },
      });
    }
    if (!isPicking() && !space.back && !space.kind && actions.onRestoreAutomaticCover && actions.hasPrintCover?.(space.id)) {
      commands.push({ icon: 'reset', item: { label: '恢复自动封面', action: () => actions.onRestoreAutomaticCover?.(space) } });
    }
    commands.push(...resumeCommand(space.id));
    if (!isPicking() && !space.example && !space.kind && !space.back) commands.push(
      { icon: 'edit', item: { label: '重命名', action: () => actions.onRenameSpace(space) } },
      { icon: 'duplicate', item: { label: '创建副本', action: () => actions.onDuplicateSpace(space) } },
      { icon: 'delete', item: { label: '删除', action: () => actions.onDeleteSpace(space), destructive: true } },
    );
    showWheel(x, y, trigger, `空间操作 · ${space.title}`, commands);
  };

  const gallery = createWorkbenchGallery(openSpace, actions.onVisibleSpaces, showSpaceMenu);
  const search = actions.onOpenSearchResult && createWorkbenchSearch(
    actions.onOpenSearchResult, gallery.element, actions.onPreviewSearchResult, actions.onOpenSearchComparison,
  );
  const wordSea = createWorkbenchWordSea(gallery.element, (word, point, release) => {
    const bounds = menuLayer.getBoundingClientRect();
    const options: ContextMenuItem[] = [{ id: 'wall-word-release', label: '放开', icon: 'back', action: release }];
    if (actions.onRecord && !isPicking()) options.unshift({
      id: 'wall-word-record', label: '记录想法', icon: 'edit', action: () => actions.onRecord?.(word),
    });
    if (search && actions.onSearch && !isPicking()) options.unshift({
      id: 'wall-word-search', label: '在空间里找', icon: 'search',
      action: () => { if (showSearch({ query: word })) release(); },
    });
    showActionWheel(menuLayer, point.x - bounds.left, point.y - bounds.top, options, {
      label: `词点操作 · ${word}`, scope: '展览墙词点', returnFocus: gallery.element, clearSelection: false, onDismiss: release,
    });
  });
  const fileTree = createWorkbenchFileTree(openSpace, showSpaceMenu, () => {
    hideFileTree();
    gallery.element.focus({ preventScroll: true });
  });
  const tree = fileTree.element;
  tree.classList.add('ns-home-context-tree');
  tree.querySelector('summary')!.hidden = true;
  const treePanel = tree.querySelector('nav')!;
  treePanel.tabIndex = -1;
  tree.hidden = true;
  const panePicker = document.createElement('div');
  panePicker.className = 'ns-home-pane-pick';
  panePicker.hidden = true;
  const paneTarget = document.createElement('span');
  paneTarget.setAttribute('role', 'status');
  const cancelPick = document.createElement('button');
  cancelPick.type = 'button';
  cancelPick.textContent = '取消';
  cancelPick.setAttribute('aria-label', '取消选图');
  cancelPick.addEventListener('click', () => actions.onDismiss());
  panePicker.append(paneTarget, cancelPick);
  const storageStatus = document.createElement('div');
  storageStatus.className = 'ns-home-opening-status';
  storageStatus.setAttribute('role', 'status');
  storageStatus.hidden = true;
  gallery.element.classList.add('ns-home-content');
  const recordButton = document.createElement('button');
  recordButton.type = 'button';
  recordButton.className = 'ns-home-record';
  recordButton.textContent = '+ 记录';
  recordButton.setAttribute('aria-label', '记录一个想法');
  recordButton.addEventListener('click', () => {
    if (recordButton.hidden) return;
    closeContextMenu();
    actions.onRecord?.();
  });
  const syncRecordButton = () => {
    recordButton.hidden = !actions.onRecord || !!model.location || isPicking() || !!model.workspaceUnavailable || !!desktopPreview;
  };
  element.append(gallery.element, recordButton, tree, menuLayer, panePicker, storageStatus);
  if (search) element.append(search.element);

  function hideFileTree() {
    tree.open = false;
    tree.hidden = true;
  }

  function updateFileTree() {
    fileTree.update(model.spaces ?? [], model.current?.id, Boolean(model.location));
  }

  const showFileTree = () => {
    const wasOpen = tree.open;
    updateFileTree();
    tree.hidden = false;
    tree.open = true;
    if (!wasOpen) fileTree.revealCurrent();
    treePanel.focus({ preventScroll: true });
  };

  function showSearch(options?: { returning?: boolean; query?: string }): boolean {
    if (!search || !element.open || isPicking() || desktopPreview) return false;
    const index = actions.onSearch?.();
    if (!index) return false;
    closeContextMenu();
    hideFileTree();
    gallery.stopScrolling();
    search.open(index, options);
    return true;
  }

  function searchCommand(): WheelCommand[] {
    return search && actions.onSearch && !isPicking()
      ? [{ icon: 'search', item: { label: '查找', action: () => { showSearch(); } } }] : [];
  }

  const wordSeaCommand = (): WheelCommand => ({
    icon: 'context',
    item: { id: 'workbench-word-sea', label: wordSea.enabled ? '关闭词海' : '开启词海', action: wordSea.toggle },
  });

  bindContextMenuTrigger(gallery.element, (x, y) => {
    if (model.location || isPicking()) {
      const parent = model.location?.parentTitle;
      const commands = [
        { icon: 'back', item: parent
          ? { label: `返回${parent}`, action: () => actions.onBack?.() }
          : { label: '取消选图', action: actions.onDismiss } },
        { icon: 'context', item: { label: '文件树', action: showFileTree } },
        ...searchCommand(),
      ];
      if (!isPicking()) commands.push(wordSeaCommand());
      showWheel(x, y, gallery.element, isPicking() ? '选图操作' : '资料库操作', [...commands, ...resumeCommand()]);
      return;
    }
    const commands: WheelCommand[] = [
      { icon: 'child', item: { label: '新建空间', action: actions.onNewSpace } },
      { icon: 'context', item: { label: '文件树', action: showFileTree } },
      ...searchCommand(),
      { icon: 'open', item: { label: '打开资料库', action: actions.onOpenLibrary } },
      { icon: 'back', item: { id: 'return-canvas', label: model.current ? '返回当前空间' : '返回画布', action: actions.onDismiss } },
    ];
    if (actions.onRecord) commands.unshift({ icon: 'edit', item: { label: '记录一个想法', action: actions.onRecord } });
    commands.push(...resumeCommand());
    commands.push(wordSeaCommand());
    const remaining: ContextMenuItem[] = [];
    if (actions.onRestore && model.recoveryAvailable) remaining.push({ label: '从备份恢复', action: actions.onRestore });
    if (actions.onShowAtStartupChange) {
      const shown = model.showAtStartup ?? true;
      remaining.push({
        id: 'startup-screen',
        label: shown ? '启动时进入画布' : '启动时显示主界面',
        action: () => {
          model = { ...model, showAtStartup: !shown };
          actions.onShowAtStartupChange?.(!shown);
        },
      });
    }
    showWheel(x, y, gallery.element, '主界面操作', commands, remaining);
  }, { touch: true });
  element.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.key === 'Escape' && event.repeat) {
      event.preventDefault();
      return;
    }
    if (desktopPreview) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDesktopPreview(false);
      }
      return;
    }
    if (event.key === 'Escape' && model.canReturnToCanvas === false && !isPicking() && !model.location
      && !tree.open && !search?.element.open && !element.querySelector('[data-menu], [aria-modal="true"]')) {
      event.preventDefault();
      actions.onDismiss();
      return;
    }
    if (!(event.ctrlKey || event.metaKey)
      || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k'
      || !search || !actions.onSearch || isPicking()) return;
    event.preventDefault();
    showSearch();
  });
  gallery.element.addEventListener('wheel', closeContextMenu, { passive: true });
  element.addEventListener('pointerdown', event => {
    const target = event.target;
    if (tree.open && target instanceof Element && !tree.contains(target) && !target.closest('[data-menu]')) hideFileTree();
  });
  element.addEventListener('cancel', event => {
    if (event.target !== element) return;
    event.preventDefault();
    if (desktopPreview) setDesktopPreview(false);
    else if (element.querySelector('[data-menu]')) {
      closeContextMenu();
      gallery.element.focus({ preventScroll: true });
    } else if (tree.open) {
      hideFileTree();
      gallery.element.focus({ preventScroll: true });
    } else if (isPicking()) actions.onDismiss();
    else if (model.location) actions.onBack?.();
    else actions.onDismiss();
  });

  const desktopPreviewObserver = new ResizeObserver(([entry]) => {
    if (entry?.target !== desktopPreview) return;
    const { width, height } = entry.contentRect;
    if (width !== desktopPreviewSize.width || height !== desktopPreviewSize.height) queueDesktopPreview();
  });

  function syncDesktopPreviewLayout(preview: HTMLButtonElement): void {
    const { width, height } = preview.getBoundingClientRect();
    if (!width || !height || (width === desktopPreviewSize.width && height === desktopPreviewSize.height)) return;
    desktopPreviewSize = { width, height };
    gallery.restorePosition();
    gallery.refreshCovers();
  }

  function queueDesktopPreview(): void {
    const preview = desktopPreview;
    if (!preview || desktopPreviewFrame) return;
    desktopPreviewFrame = requestAnimationFrame(() => {
      desktopPreviewFrame = 0;
      if (preview !== desktopPreview || !element.open) return;
      syncDesktopPreviewLayout(preview);
      const frame = gallery.desktopFrame();
      if (frame.children.length !== preview.children.length) {
        preview.replaceChildren(frame);
        return;
      }
      Array.from(frame.children).forEach((tile, index) => {
        const previous = preview.children[index];
        if (!previous.isEqualNode(tile)) previous.replaceWith(tile);
      });
    });
  }

  function stopDesktopPreviewRefresh(): void {
    desktopPreviewObserver.disconnect();
    cancelAnimationFrame(desktopPreviewFrame);
    desktopPreviewFrame = 0;
  }

  function setDesktopPreview(active: boolean, restoreFocus = true): void {
    if (active) {
      if (!element.open) return;
      if (!desktopPreview) {
        if (search) search.close(false);
        closeContextMenu();
        hideFileTree();
        const focus = document.activeElement;
        desktopReturnCardId = focus instanceof HTMLElement && gallery.element.contains(focus) ? focus.dataset.spaceId : undefined;
        gallery.savePosition(desktopReturnCardId);
      } else {
        syncDesktopPreviewLayout(desktopPreview);
        stopDesktopPreviewRefresh();
      }
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'ns-home-desktop-preview';
      preview.setAttribute('aria-label', '打开主界面');
      preview.style.backgroundColor = getComputedStyle(gallery.element).backgroundColor;
      preview.addEventListener('click', () => setDesktopPreview(false));
      preview.append(gallery.desktopFrame());
      desktopPreview?.remove();
      desktopPreview = preview;
      syncRecordButton();
      element.append(preview);
      gallery.element.inert = true;
      element.classList.add('is-desktop-preview');
      wordSea.setVisible(false);
      const { width, height } = preview.getBoundingClientRect();
      desktopPreviewSize = { width, height };
      desktopPreviewObserver.observe(preview);
      preview.focus({ preventScroll: true });
    } else if (desktopPreview) {
      stopDesktopPreviewRefresh();
      desktopPreview.remove();
      desktopPreview = null;
      syncRecordButton();
      gallery.element.inert = false;
      element.classList.remove('is-desktop-preview');
      if (restoreFocus && element.open) {
        gallery.restorePosition();
        gallery.refreshCovers();
        if (!gallery.focusCard(desktopReturnCardId)) gallery.element.focus({ preventScroll: true });
        wordSea.setVisible(true);
      }
      desktopReturnCardId = undefined;
    }
  }

  function update(nextModel: WorkbenchHomeModel): void {
    const previousLocation = galleryLocation();
    model = nextModel;
    syncRecordButton();
    storageStatus.textContent = model.workspaceUnavailable ?? '';
    storageStatus.hidden = !model.workspaceUnavailable;
    element.toggleAttribute('data-workspace-unavailable', Boolean(model.workspaceUnavailable));
    panePicker.hidden = !isPicking();
    paneTarget.textContent = model.choosingIdeaDestination ? '选择写入空间' : model.paneTarget
      ? model.pickingForExcerpt ? `为摘录选图 · ${model.paneTarget}` : `打开到${model.paneTarget}` : '';
    element.classList.toggle('is-picking-pane', isPicking());
    element.setAttribute('aria-label', model.choosingIdeaDestination ? '选择写入空间' : model.paneTarget ? `为${model.paneTarget}选图` : 'NodeSpace 主界面');
    const spaces = model.spaces ?? [];
    const { location } = model;
    const cards: readonly WorkbenchGalleryEntry[] = location
      ? [{ id: '\0workbench-back', title: `返回${location.parentTitle}`, detail: spaces.length ? undefined : '此文件夹为空', back: true }, ...spaces]
      : spaces;
    gallery.element.setAttribute('aria-label', location ? `浏览${location.title}` : '浏览空间');
    const nextLocation = galleryLocation();
    const locationChanged = previousLocation !== nextLocation;
    const cardsChanged = gallery.update(cards, model.current?.id, nextLocation);
    if (element.open) {
      if (desktopPreview && (locationChanged || isPicking() || model.workspaceUnavailable)) setDesktopPreview(false);
      else if (cardsChanged) {
        gallery.refreshCovers();
        queueDesktopPreview();
      }
    }
    if (locationChanged && element.open) {
      closeContextMenu();
      hideFileTree();
      if (!desktopPreview && !gallery.focusAfterNavigation(previousLocation)) gallery.element.focus({ preventScroll: true });
    } else if (tree.open) updateFileTree();
  }

  function finishDeparture(): void {
    const animation = departure;
    departure = null;
    animation?.cancel();
    element.classList.remove('is-departing');
    element.inert = false;
  }

  function setVisible(visible: boolean, restorePreviousFocus = true, animateDeparture = false): void {
    if (visible === element.open) return;
    if (!visible && !desktopPreview) gallery.savePosition();
    closeContextMenu();
    if (visible) {
      finishDeparture();
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      gallery.restorePosition();
      if (windowControls) element.prepend(windowControls);
      element.showModal();
      gallery.element.focus({ preventScroll: true });
      gallery.refreshCovers();
      wordSea.setVisible(true);
    } else {
      if (search) search.close(false);
      hideFileTree();
      setDesktopPreview(false, false);
      wordSea.setVisible(false);
      element.classList.remove('has-cover-return');
      if (windowControls && controlsHost) controlsHost.append(windowControls);
      if (animateDeparture) {
        element.classList.add('is-departing');
        element.inert = true;
      }
      element.close();
      if (restorePreviousFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
      if (animateDeparture) {
        const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
        departure = animation;
        animation.onfinish = () => {
          if (departure === animation) finishDeparture();
        };
      }
    }
  }

  update({});
  return {
    element, update, setVisible, finishDeparture, setDesktopPreview, desktopFrame: () => desktopPreview,
    resumeSearch: () => showSearch({ returning: true }),
    setCover(...args: Parameters<typeof gallery.setCover>) {
      gallery.setCover(...args);
      queueDesktopPreview();
    },
    setPrintCover(...args: Parameters<typeof gallery.setPrintCover>) {
      gallery.setPrintCover(...args);
      queueDesktopPreview();
    },
    refreshCovers: gallery.refreshCovers,
    restoreReadingFocus() {
      if (element.open) gallery.focusAfterNavigation();
    },
    focusCard: gallery.focusCard, visibleCover: gallery.visibleCover,
  };
}
