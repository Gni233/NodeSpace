export interface SidebarCallbacks {
  onSelectFile: (path: string) => void;
  onNewFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onRenameFile: (oldPath: string, newName: string) => void;
  onOpenFolder: () => void;
  onCopyFile?: (path: string) => void;
  onNewFolder?: (path: string) => void;
  onMoveFile?: (srcPath: string, dstDir: string) => void;
  onApplyPreset?: (presetName: string) => void;
  onResetPresets?: () => void;
  onSelectVaultFolder?: (path: string) => void;
  onSelectVaultResource?: (path: string) => void;
  onEditVaultMarkdown?: (path: string) => void;
  onReferenceVaultFolder?: (path: string) => void;
  onReferenceVaultResource?: (path: string) => void;
  onOpenVaultResourceInObsidian?: (path: string) => void;
}

export interface FileTreeItem {
  name: string;
  kind: 'file' | 'directory';
  children: FileTreeItem[];
}

interface GraphOriginLink {
  file: string;
  open: () => void;
}

import { safePrompt } from './dialog';
import { confirmAction } from './toast';
import { showActionWheel, type ContextMenuItem } from './ui-contextmenu';
import { revealFileTreeRow } from './file-tree-scroll';
import {SIDEBAR_WIDTH, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_MIN_WIDTH, getResponsiveSidebarWidth, V } from "./layout-constants";
import type { VaultIndex, VaultResource } from './vault';

// Shared CSS variable references used throughout the sidebar

export function createSidebar(
  parent: HTMLElement,
  callbacks: SidebarCallbacks,
  controlDock?: HTMLElement,
) {
  const { onSelectFile, onNewFile, onDeleteFile, onRenameFile, onOpenFolder, onCopyFile, onNewFolder, onMoveFile } = callbacks;

  const sidebar = document.createElement('nav');
  sidebar.setAttribute('aria-label', '空间与资料库');
  sidebar.className = 'fg-sidebar';
  // Outer styling (glass background) is set by caller via className; internal layout only
  sidebar.style.cssText = `width:${SIDEBAR_WIDTH}px;min-width:${SIDEBAR_MIN_WIDTH}px;display:flex;flex-direction:column;font-size:${V('--fg-font-md', '0.85em')};height:100%;overflow:hidden;`;

  const header = document.createElement('div');
  header.className = 'fg-sidebar-header';
  header.style.cssText = `display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid ${V('--fg-border-light', 'rgba(255,255,255,0.08)')};`;
  const identity = document.createElement('div');
  identity.className = 'fg-sidebar-identity';
  const mark = document.createElement('span');
  mark.className = 'fg-sidebar-mark';
  mark.textContent = 'N';
  identity.appendChild(mark);
  const titleGroup = document.createElement('span');
  titleGroup.className = 'fg-sidebar-title-group';
  const title = document.createElement('span');
  title.className = 'fg-sidebar-title';
  title.textContent = 'NodeSpace';
  title.style.cssText = `font-weight:700;font-size:${V('--fg-font-lg', '0.92em')};color:${V('--fg-text', '#e0e0e0')};letter-spacing:0.02em;`;
  const subtitle = document.createElement('span');
  subtitle.className = 'fg-sidebar-subtitle';
  subtitle.textContent = '思绪空间';
  titleGroup.appendChild(title);
  titleGroup.appendChild(subtitle);
  identity.appendChild(titleGroup);
  header.appendChild(identity);
  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  if (controlDock) {
    sidebar.id = 'fg-file-tree-panel';
    sidebar.classList.add('fg-shell-sidebar');
    collapseBtn.className = 'fg-action fg-shell-control fg-action-toggle';
    collapseBtn.setAttribute('aria-controls', sidebar.id);
    controlDock.appendChild(collapseBtn);
  } else {
    collapseBtn.className = 'fg-sidebar-collapse';
    collapseBtn.style.cssText = `background:none;border:none;color:${V('--fg-text-muted', '#aaa')};cursor:pointer;font-size:${V('--fg-font-lg', '0.92em')};padding:0;transition:color var(--fg-transition-fast,0.15s ease);`;
    header.appendChild(collapseBtn);
  }
  sidebar.appendChild(header);

  const content = document.createElement('div');
  content.className = 'fg-sidebar-content';
  content.style.cssText = 'display:flex;flex:1;flex-direction:column;min-height:0;';

  const paneSwitchControls = document.createElement('div');
  paneSwitchControls.className = 'fg-sidebar-pane-switch fg-sidebar-content-section';
  paneSwitchControls.hidden = true;
  paneSwitchControls.setAttribute('role', 'group');
  paneSwitchControls.setAttribute('aria-label', '切换窗格');

  const graphOrigin = document.createElement('div');
  graphOrigin.className = 'fg-sidebar-graph-origin fg-sidebar-content-section';
  graphOrigin.hidden = true;
  const graphOriginButton = (label: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    const title = document.createElement('span'), file = document.createElement('small');
    title.textContent = label;
    button.append(title, file);
    graphOrigin.appendChild(button);
    return (link?: GraphOriginLink, pending = false) => {
      button.hidden = !link;
      button.disabled = pending;
      button.onclick = link?.open ?? null;
      button.title = link?.file ?? '';
      file.textContent = link?.file.replace(/\.json$/i, '') ?? '';
    };
  };
  const setOriginBack = graphOriginButton('返回局部图');
  const setOriginSource = graphOriginButton('查看来源');
  sidebar.append(paneSwitchControls, graphOrigin, content);

  const newRow = document.createElement('div');
  newRow.className = 'fg-sidebar-new-row fg-sidebar-content-section';
  newRow.style.cssText = `padding:4px 10px;border-bottom:1px solid ${V('--fg-border-light', 'rgba(255,255,255,0.08)')};`;
  const newFileBtn = document.createElement('button');
  newFileBtn.type = 'button';
  newFileBtn.className = 'fg-sidebar-new';
  newFileBtn.textContent = '＋ 新建空间';
  newFileBtn.title = '在当前目录下创建新图';
  newFileBtn.style.cssText = `background:none;border:none;color:${V('--fg-text-muted', '#aaa')};cursor:pointer;padding:3px 0;width:100%;text-align:left;transition:color var(--fg-transition-fast,0.15s ease);`;
  newFileBtn.onclick = async () => {
    const name = await safePrompt('新空间名称');
    if (name) onNewFile(name.endsWith('.json') ? name : name + '.json');
  };
  newRow.appendChild(newFileBtn);
  content.appendChild(newRow);

  const vaultSection = document.createElement('section');
  vaultSection.className = 'fg-vault-explorer fg-sidebar-content-section';
  vaultSection.hidden = true;
  content.appendChild(vaultSection);

  const graphHeader = document.createElement('div');
  graphHeader.className = 'fg-sidebar-section-heading fg-sidebar-content-section';
  graphHeader.innerHTML = '<span>空间</span><span class="fg-sidebar-section-count"></span>';
  content.appendChild(graphHeader);

  const fileTree = document.createElement('div');
  fileTree.className = 'fg-file-tree fg-sidebar-content-section';
  fileTree.style.cssText = 'flex:1;overflow-y:auto;padding:4px 0;';
  content.appendChild(fileTree);

  let collapsed = true;
  let currentFile: string | null = null;
  let treeData: FileTreeItem[] = [];
  const openDirs = new Set<string>();
  let vaultData: VaultIndex | null = null;
  let currentVaultPath: string | null = null;
  const openVaultDirs = new Set<string>();
  const openVaultRoots = new Set<string>(['notes']);

  // Stable keys survive filesystem refreshes without inventing a single-select tree.
  const navigationRows = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLButtonElement>('[data-navigation-key]'));
  const rememberFocus = (root: HTMLElement) => {
    const focused = document.activeElement as HTMLElement | null;
    if (!focused || !root.contains(focused)) return null;
    return { key: focused.dataset.navigationKey, index: navigationRows(root).indexOf(focused as HTMLButtonElement) };
  };
  const restoreFocus = (root: HTMLElement, remembered: ReturnType<typeof rememberFocus>) => {
    if (!remembered) return;
    const rows = navigationRows(root);
    const next = rows.find(row => row.dataset.navigationKey === remembered.key)
      ?? rows[Math.max(0, Math.min(remembered.index, rows.length - 1))];
    (next ?? newFileBtn).focus({ preventScroll: true });
  };
  const identify = (row: HTMLButtonElement, key: string, label: string, parentKey = '') => {
    row.dataset.navigationKey = key;
    row.dataset.navigationParent = parentKey;
    row.setAttribute('aria-label', label);
  };
  content.addEventListener('keydown', event => {
    const row = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-navigation-key]');
    if (!row || event.altKey || event.ctrlKey || event.metaKey) return;
    const rows = navigationRows(content);
    const index = rows.indexOf(row);
    let next: HTMLButtonElement | undefined;
    if (event.key === 'ArrowDown') next = rows[Math.min(index + 1, rows.length - 1)];
    else if (event.key === 'ArrowUp') next = rows[Math.max(0, index - 1)];
    else if (event.key === 'Home') next = rows[0];
    else if (event.key === 'End') next = rows[rows.length - 1];
    else if (event.key === 'ArrowRight') {
      if (row.getAttribute('aria-expanded') === 'false') row.click();
      else if (rows[index + 1]?.dataset.navigationParent === row.dataset.navigationKey) next = rows[index + 1];
    } else if (event.key === 'ArrowLeft') {
      if (row.getAttribute('aria-expanded') === 'true') row.click();
      else next = rows.find(candidate => candidate.dataset.navigationKey === row.dataset.navigationParent);
    } else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      const rect = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: rect.left, clientY: rect.bottom }));
    } else return;
    event.preventDefault(); event.stopPropagation();
    next?.focus();
  });

  const showMenuAt = (screenX: number, screenY: number, items: ContextMenuItem[], opener: HTMLElement | null) => {
    const host = document.body;
    const { left, top } = host.getBoundingClientRect();
    const openerKey = opener?.dataset.navigationKey;
    showActionWheel(host, screenX - left, screenY - top, items, {
      label: '文件树操作',
      returnFocus: () => openerKey ? navigationRows(content).find(row => row.dataset.navigationKey === openerKey) : opener,
      clearSelection: false,
    });
  };

  const showMenu = (e: MouseEvent, items: ContextMenuItem[]) => {
    e.preventDefault();
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-navigation-key]');
    row?.focus({ preventScroll: true });
    showMenuAt(e.clientX, e.clientY, items, row ?? document.activeElement as HTMLElement | null);
  };

  interface VaultTreeNode {
    name: string;
    path: string;
    children: VaultTreeNode[];
    resource?: VaultResource;
  }

  const buildVaultTree = (resources: VaultResource[]): VaultTreeNode[] => {
    const root: VaultTreeNode = { name: '', path: '', children: [] };
    for (const resource of resources) {
      const parts = resource.path.split('/').filter(Boolean);
      let parent = root;
      for (let index = 0; index < parts.length; index++) {
        const childPath = parts.slice(0, index + 1).join('/');
        let child = parent.children.find(item => item.name === parts[index]);
        if (!child) {
          child = { name: parts[index], path: childPath, children: [] };
          parent.children.push(child);
        }
        if (index === parts.length - 1) child.resource = resource;
        parent = child;
      }
    }
    const sort = (nodes: VaultTreeNode[]) => {
      nodes.sort((left, right) => {
        const leftDir = left.children.length > 0 && !left.resource;
        const rightDir = right.children.length > 0 && !right.resource;
        return leftDir === rightDir ? left.name.localeCompare(right.name, 'zh-CN') : leftDir ? -1 : 1;
      });
      nodes.forEach(node => sort(node.children));
    };
    sort(root.children);
    return root.children;
  };

  const renderVaultResourceTree = (nodes: VaultTreeNode[], container: HTMLElement, depth: number, rootKey: string, parentKey = `vault-root:${rootKey}`) => {
    for (const node of nodes) {
      if (!node.resource && node.children.length > 0) {
        const directoryKey = `${rootKey}:${node.path}`;
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'fg-vault-directory';
        identify(row, 'vault-dir:' + directoryKey, node.name + '，资料库文件夹', parentKey);
        row.style.setProperty('--vault-depth', String(depth));
        const isOpen = openVaultDirs.has(directoryKey);
        row.setAttribute('aria-expanded', String(isOpen));
        row.innerHTML = `<span class="fg-vault-chevron">${isOpen ? '▾' : '▸'}</span><span class="fg-vault-row-label"></span>`;
        (row.querySelector('.fg-vault-row-label') as HTMLElement).textContent = node.name;
        row.onclick = () => {
          if (isOpen) openVaultDirs.delete(directoryKey); else openVaultDirs.add(directoryKey);
          renderVaultExplorer();
        };
        row.ondblclick = event => {
          event.preventDefault();
          event.stopPropagation();
          callbacks.onSelectVaultFolder?.(node.path);
        };
        row.oncontextmenu = event => showMenu(event, [
          { label: '进入文件夹空间', icon: 'open', action: () => callbacks.onSelectVaultFolder?.(node.path) },
          { label: '作为引用放入图', icon: 'link', action: () => callbacks.onReferenceVaultFolder?.(node.path) },
        ]);
        row.title = `${node.path}\n单击展开 · 双击进入空间`;
        container.appendChild(row);
        if (isOpen) renderVaultResourceTree(node.children, container, depth + 1, rootKey, 'vault-dir:' + directoryKey);
        continue;
      }
      if (!node.resource) continue;
      const resource = node.resource;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `fg-vault-resource${currentVaultPath === resource.path ? ' is-active' : ''}`;
      row.style.setProperty('--vault-depth', String(depth));
      const icon = resource.kind === 'markdown' ? '¶' : resource.kind === 'audio' ? '♪'
        : resource.kind === 'video' ? '▶' : resource.kind === 'pdf' ? '▤' : '▧';
      const label = resource.title || resource.name.replace(/\.[^.]+$/, '');
      const canEditOriginal = resource.kind === 'markdown' && !!callbacks.onEditVaultMarkdown;
      const canOpenOriginal = resource.kind === 'markdown' && !!callbacks.onOpenVaultResourceInObsidian;
      identify(row, 'vault-resource:' + resource.path, label + (canEditOriginal ? '，原文可编辑' : '，只读来源'), parentKey);
      if (currentVaultPath === resource.path) row.setAttribute('aria-current', 'page');
      const detail = resource.kind === 'markdown' && resource.headingCount
        ? `${resource.headingCount} 节`
        : resource.kind === 'markdown' ? '' : resource.kind.toUpperCase();
      row.innerHTML = '<span class="fg-vault-resource-icon"></span><span class="fg-vault-row-label"></span><span class="fg-vault-resource-detail"></span>';
      (row.querySelector('.fg-vault-resource-icon') as HTMLElement).textContent = icon;
      (row.querySelector('.fg-vault-row-label') as HTMLElement).textContent = label;
      (row.querySelector('.fg-vault-resource-detail') as HTMLElement).textContent = detail;
      row.title = `${resource.path}\n单击：查看空间${canEditOriginal ? '\n右键：编辑原文' : ''}${canOpenOriginal ? '\n双击：在 Obsidian 中打开' : ''}`;
      row.onclick = () => {
        currentVaultPath = resource.path;
        renderVaultExplorer();
        callbacks.onSelectVaultResource?.(resource.path);
      };
      if (resource.kind === 'markdown') {
        if (canOpenOriginal) row.ondblclick = event => {
          event.preventDefault();
          callbacks.onOpenVaultResourceInObsidian?.(resource.path);
        };
        row.oncontextmenu = event => showMenu(event, [
          ...(canEditOriginal ? [{ label: '编辑原文', icon: 'edit', action: () => callbacks.onEditVaultMarkdown?.(resource.path) }] : []),
          { label: '在 NodeSpace 中查看', icon: 'open', action: () => callbacks.onSelectVaultResource?.(resource.path) },
          { label: '作为引用放入图', icon: 'link', action: () => callbacks.onReferenceVaultResource?.(resource.path) },
          ...(canOpenOriginal ? [{ label: '在 Obsidian 中打开', icon: 'open', action: () => callbacks.onOpenVaultResourceInObsidian?.(resource.path) }] : []),
        ]);
      } else {
        row.oncontextmenu = event => showMenu(event, [
          { label: '在 NodeSpace 中查看', icon: 'open', action: () => callbacks.onSelectVaultResource?.(resource.path) },
          { label: '作为引用放入图', icon: 'link', action: () => callbacks.onReferenceVaultResource?.(resource.path) },
        ]);
      }
      container.appendChild(row);
    }
  };

  function renderVaultExplorer() {
    const remembered = rememberFocus(vaultSection);
    vaultSection.innerHTML = '';
    if (!vaultData || (vaultData.notes.length === 0 && vaultData.attachments.length === 0)) {
      vaultSection.hidden = true;
      restoreFocus(vaultSection, remembered);
      return;
    }
    vaultSection.hidden = false;
    const heading = document.createElement('button');
    heading.type = 'button';
    heading.className = 'fg-sidebar-section-heading fg-vault-heading';
    identify(heading, 'vault-overview', '打开资料库总览');
    const sourceLabel = vaultData.isObsidianVault ? 'Obsidian 资料库' : '资料库';
    heading.innerHTML = '<span class="fg-vault-heading-label"></span><span class="fg-sidebar-section-count"></span>';
    (heading.querySelector('.fg-vault-heading-label') as HTMLElement).textContent = sourceLabel;
    (heading.querySelector('.fg-sidebar-section-count') as HTMLElement).textContent = vaultData.name;
    heading.title = `${vaultData.rootPath}\n进入资料库总览`;
    heading.onclick = () => callbacks.onSelectVaultFolder?.('');
    vaultSection.appendChild(heading);
    const accessHint = document.createElement('p');
    accessHint.className = 'fg-vault-access-note';
    accessHint.textContent = callbacks.onEditVaultMarkdown && vaultData.notes.length
      ? '可编辑原文与投影中的 Markdown 内容'
      : '只读来源 · 可引用到空间';
    vaultSection.appendChild(accessHint);

    const roots = [
      { key: 'notes', label: '笔记', count: vaultData.notes.length, resources: vaultData.notes },
      { key: 'media', label: '媒体与 PDF', count: vaultData.attachments.length, resources: vaultData.attachments },
    ].filter(root => root.count > 0);
    for (const root of roots) {
      const rootButton = document.createElement('button');
      rootButton.type = 'button';
      rootButton.className = 'fg-vault-root';
      const isOpen = openVaultRoots.has(root.key);
      identify(rootButton, 'vault-root:' + root.key, root.label, 'vault-overview');
      rootButton.setAttribute('aria-expanded', String(isOpen));
      rootButton.innerHTML = `<span>${isOpen ? '▾' : '▸'}</span><span class="fg-vault-row-label"></span><span class="fg-sidebar-section-count">${root.count}</span>`;
      (rootButton.querySelector('.fg-vault-row-label') as HTMLElement).textContent = root.label;
      rootButton.onclick = () => {
        if (isOpen) openVaultRoots.delete(root.key); else openVaultRoots.add(root.key);
        renderVaultExplorer();
      };
      vaultSection.appendChild(rootButton);
      if (isOpen) renderVaultResourceTree(buildVaultTree(root.resources), vaultSection, 0, root.key);
    }
    restoreFocus(vaultSection, remembered);
  }

  // --- 触屏长按菜单（移动端无右键）---
  let sidebarLongPressTimer: ReturnType<typeof setTimeout> | null = null;
  const clearSidebarLongPress = () => { if (sidebarLongPressTimer) { clearTimeout(sidebarLongPressTimer); sidebarLongPressTimer = null; } };

  function addLongPress(el: HTMLElement, buildItems: () => ContextMenuItem[], stopBubble = false) {
    let sx = 0, sy = 0;
    let elTarget: EventTarget | null = null;
    el.addEventListener('touchstart', (e: TouchEvent) => {
      if (stopBubble) e.stopPropagation();
      clearSidebarLongPress();
      elTarget = e.target;
      sx = e.touches[0]?.clientX ?? 0; sy = e.touches[0]?.clientY ?? 0;
      sidebarLongPressTimer = setTimeout(() => {
        // 只在触摸的是自身（非子元素冒泡）时弹出菜单
        if (elTarget && el.contains(elTarget as Node)) showMenuAt(sx, sy, buildItems(), el);
      }, 500);
    }, { passive: true });
    el.addEventListener('touchmove', (e: TouchEvent) => {
      const x = e.touches[0]?.clientX ?? 0, y = e.touches[0]?.clientY ?? 0;
      if (Math.hypot(x - sx, y - sy) > 10) clearSidebarLongPress();
    }, { passive: true });
    el.addEventListener('touchend', () => { clearSidebarLongPress(); });
    el.addEventListener('touchcancel', () => { clearSidebarLongPress(); });
  }

  const renderTree = (items: FileTreeItem[], container: HTMLElement, parentPath: string) => {
    items.forEach(item => {
      const fullPath = parentPath ? `${parentPath}/${item.name}` : item.name;

      if (item.kind === 'directory') {
        const dirItem = document.createElement('button');
        dirItem.type = 'button';
        identify(dirItem, 'graph:' + fullPath, item.name + '，文件夹', parentPath ? 'graph:' + parentPath : '');
        dirItem.className = 'fg-tree-directory';
        const toggle = document.createElement('span');
        const isOpen = openDirs.has(fullPath);
        dirItem.setAttribute('aria-expanded', String(isOpen));
        toggle.setAttribute('aria-hidden', 'true');
        toggle.className = 'fg-tree-row-icon';
        dirItem.onclick = () => {
          if (openDirs.has(fullPath)) openDirs.delete(fullPath);
          else openDirs.add(fullPath);
          dirItem.setAttribute('aria-expanded', String(openDirs.has(fullPath)));
          renderChildren();
        };
        dirItem.appendChild(toggle);

        const nameSpan = document.createElement('span');
        nameSpan.textContent = item.name;
        nameSpan.className = 'fg-tree-row-label';
        dirItem.title = item.name;
        dirItem.appendChild(nameSpan);

        // 右键菜单（文件夹）
        dirItem.oncontextmenu = (e) => {
          showMenu(e, [
            { label: '新建图', icon: 'child', action: async () => {
              const name = await safePrompt('图文件名：');
              if (name) onNewFile(fullPath + '/' + (name.endsWith('.json') ? name : name + '.json'));
            }},
            { label: '新建文件夹', icon: 'child', action: async () => {
              const name = await safePrompt('文件夹名：');
              if (name) onNewFolder?.(fullPath + '/' + name);
            }},
            { label: '删除文件夹', icon: 'delete', destructive: true, action: async () => {
              if (await confirmAction(`确定删除文件夹 "${item.name}" 及其内容？`)) onDeleteFile(fullPath);
            }},
          ]);
        };
        // 触屏长按菜单
        addLongPress(dirItem, () => [
          { label: '新建图', icon: 'child', action: async () => {
            const name = await safePrompt('图文件名：');
            if (name) onNewFile(fullPath + '/' + (name.endsWith('.json') ? name : name + '.json'));
          }},
          { label: '新建文件夹', icon: 'child', action: async () => {
            const name = await safePrompt('文件夹名：');
            if (name) onNewFolder?.(fullPath + '/' + name);
          }},
          { label: '删除文件夹', icon: 'delete', destructive: true, action: async () => {
            if (await confirmAction(`确定删除文件夹 "${item.name}" 及其内容？`)) onDeleteFile(fullPath);
          }},
        ], true);

        // 拖放目标
        dirItem.addEventListener('dragover', (ev) => { ev.preventDefault(); dirItem.classList.add('is-drop-target'); });
        dirItem.addEventListener('dragleave', () => { dirItem.classList.remove('is-drop-target'); });
        dirItem.addEventListener('drop', (ev) => {
          ev.preventDefault(); dirItem.classList.remove('is-drop-target');
          const src = (ev.dataTransfer?.getData('text/plain') || '');
          if (src && src !== fullPath) onMoveFile?.(src, fullPath);
        });

        container.appendChild(dirItem);

        const childrenContainer = document.createElement('div');
        childrenContainer.className = 'fg-tree-children';
        container.appendChild(childrenContainer);

        function renderChildren() {
          childrenContainer.innerHTML = '';
          if (openDirs.has(fullPath)) {
            renderTree(item.children, childrenContainer, fullPath);
          }
        }
        renderChildren();
      } else {
        const fileItem = document.createElement('button');
        fileItem.type = 'button';
        identify(fileItem, 'graph:' + fullPath, '打开空间 ' + item.name.replace(/\.json$/, ''), parentPath ? 'graph:' + parentPath : '');
        fileItem.draggable = true;
        const isActive = fullPath === currentFile;
        if (isActive) fileItem.setAttribute('aria-current', 'page');
        fileItem.className = 'fg-tree-file' + (isActive ? ' is-active' : '');

        fileItem.addEventListener('dragstart', (ev) => {
          ev.dataTransfer?.setData('text/plain', fullPath);
        });

        const dot = document.createElement('span');
        dot.setAttribute('aria-hidden', 'true');
        dot.className = 'fg-tree-row-icon';
        fileItem.appendChild(dot);

        const label = document.createElement('span');
        label.textContent = item.name.replace(/\.json$/i, '');
        fileItem.title = label.textContent;
        label.className = 'fg-tree-row-label';
        fileItem.appendChild(label);

        fileItem.onclick = () => {
          currentFile = fullPath;
          updateFileTree(treeData, fullPath);
          onSelectFile(fullPath);
        };

        fileItem.oncontextmenu = (e) => {
          showMenu(e, [
            { label: '重命名', icon: 'edit', action: async () => {
              const newName = await safePrompt('新文件名：', item.name);
              if (newName && newName !== item.name) onRenameFile(fullPath, newName);
            }},
            { label: '创建副本', icon: 'duplicate', action: () => { onCopyFile?.(fullPath); } },
            { label: '删除', icon: 'delete', destructive: true, action: async () => {
              if (await confirmAction(`确定删除 ${item.name}？`)) onDeleteFile(fullPath);
            }},
          ]);
        };
        // 触屏长按菜单
        addLongPress(fileItem, () => {
          const items: ContextMenuItem[] = [
            { label: '重命名', icon: 'edit', action: async () => {
              const newName = await safePrompt('新文件名：', item.name);
              if (newName && newName !== item.name) onRenameFile(fullPath, newName);
            }},
            { label: '创建副本', icon: 'duplicate', action: () => { onCopyFile?.(fullPath); } },
            { label: '删除', icon: 'delete', destructive: true, action: async () => {
              if (await confirmAction(`确定删除 ${item.name}？`)) onDeleteFile(fullPath);
            }},
          ];
          // 移动到文件夹选项（收集所有目录）
          if (onMoveFile) {
            const dirs: { name: string; path: string }[] = [];
            const walkDirs = (items2: typeof treeData, prefix: string) => {
              for (const it of items2) {
                if (it.kind === 'directory') {
                  const p = prefix ? `${prefix}/${it.name}` : it.name;
                  dirs.push({ name: it.name, path: p });
                  walkDirs(it.children, p);
                }
              }
            };
            walkDirs(treeData, '');
            for (const d of dirs) {
              items.push({ id: `move:${d.path}`, label: `移动到 ${d.name}`, action: () => onMoveFile(fullPath, d.path) });
            }
          }
          return items;
        }, true);

        container.appendChild(fileItem);
      }
    });
  };

  const updateFileTree = (items: FileTreeItem[], activeFile?: string | null) => {
    const remembered = rememberFocus(fileTree);
    treeData = items;
    const count = (values: FileTreeItem[]): number => values.reduce((sum, value) => sum + (value.kind === 'file' ? 1 : count(value.children)), 0);
    const countElement = graphHeader.querySelector('.fg-sidebar-section-count') as HTMLElement | null;
    if (countElement) countElement.textContent = String(count(treeData));
    if (activeFile !== undefined) currentFile = activeFile;
    fileTree.innerHTML = '';
    if (treeData.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = '（无文件）';
      empty.style.cssText = `padding:20px;color:${V('--fg-text-dim', '#666')};text-align:center;`;
      fileTree.appendChild(empty);
    } else {
      renderTree(treeData, fileTree, '');
    }
    restoreFocus(fileTree, remembered);
  };

  // 空白区右键：新建文件夹或图
  fileTree.oncontextmenu = (e) => {
    if ((e.target as HTMLElement) !== fileTree) return;
    showMenu(e, [
      { label: '新建图', icon: 'child', action: async () => {
        const name = await safePrompt('输入图文件名：');
        if (name) onNewFile(name.endsWith('.json') ? name : name + '.json');
      }},
      { label: '新建文件夹', icon: 'child', action: async () => {
        const name = await safePrompt('文件夹名：');
        if (name) onNewFolder?.(name);
      }},
    ]);
  };
  // 触屏长按（空白区域，仅 fileTree 本身）
  addLongPress(fileTree, () => [
    { label: '新建图', icon: 'child', action: async () => {
      const name = await safePrompt('输入图文件名：');
      if (name) onNewFile(name.endsWith('.json') ? name : name + '.json');
    }},
    { label: '新建文件夹', icon: 'child', action: async () => {
      const name = await safePrompt('文件夹名：');
      if (name) onNewFolder?.(name);
    }},
  ]);

  function expandAncestors(path: string, opened: Set<string>, prefix = ''): boolean {
    const parts = path.split('/');
    let changed = false;
    for (let depth = 1; depth < parts.length; depth++) {
      const key = prefix + parts.slice(0, depth).join('/');
      if (!opened.has(key)) {
        opened.add(key);
        changed = true;
      }
    }
    return changed;
  }

  function revealCurrent(): HTMLButtonElement | undefined {
    let key: string;
    if (currentVaultPath && vaultData) {
      const path = currentVaultPath;
      const root = vaultData.notes.some(note => note.path === path) ? 'notes'
        : vaultData.attachments.some(attachment => attachment.path === path) ? 'media' : undefined;
      if (!root) return;
      const expandRoot = !openVaultRoots.has(root);
      openVaultRoots.add(root);
      const expandFolders = expandAncestors(path, openVaultDirs, `${root}:`);
      if (expandRoot || expandFolders) renderVaultExplorer();
      key = 'vault-resource:' + path;
    } else if (currentFile) {
      if (expandAncestors(currentFile, openDirs)) updateFileTree(treeData, currentFile);
      key = 'graph:' + currentFile;
    } else return;
    const row = navigationRows(content).find(candidate => candidate.dataset.navigationKey === key);
    if (row) {
      const heading = currentVaultPath ? vaultSection.querySelector('.fg-vault-heading') : null;
      revealFileTreeRow(content, row, heading?.getBoundingClientRect().height ?? 0);
    }
    return row;
  }

  const applyCollapsed = () => {
    sidebar.classList.toggle('is-collapsed', collapsed);
    sidebar.style.width = `${collapsed ? SIDEBAR_COLLAPSED_WIDTH : getResponsiveSidebarWidth()}px`;
    sidebar.style.minWidth = `${collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_MIN_WIDTH}px`;
    collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    const stateLabel = collapsed ? '文件树' : '收起文件树';
    collapseBtn.textContent = controlDock ? '文件树' : collapsed ? '▤' : '‹';
    collapseBtn.setAttribute('aria-pressed', String(!collapsed));
    collapseBtn.title = stateLabel;
    collapseBtn.setAttribute('aria-label', stateLabel);
    window.dispatchEvent(new CustomEvent('sidebar-toggle', { detail: { collapsed } }));
  };

  collapseBtn.onclick = () => {
    collapsed = !collapsed;
    applyCollapsed();
    if (!collapsed) revealCurrent();
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || collapsed) return;
    event.preventDefault();
    collapsed = true;
    applyCollapsed();
    collapseBtn.focus();
  };
  sidebar.addEventListener('keydown', closeOnEscape);
  if (controlDock) {
    collapseBtn.addEventListener('keydown', closeOnEscape);
    parent.addEventListener('pointerdown', event => {
      if (collapsed || sidebar.contains(event.target as Node) || collapseBtn.contains(event.target as Node)) return;
      collapsed = true;
      applyCollapsed();
    });
  }

  // --- 设置按钮 ---
  const settingsSection = document.createElement('div');
  settingsSection.className = 'fg-sidebar-settings fg-sidebar-content-section';
  settingsSection.style.cssText = `border-top:1px solid ${V('--fg-border-light', 'rgba(255,255,255,0.08)')};margin-top:auto;`;
  const presetHeader = document.createElement('button');
  presetHeader.type = 'button';
  presetHeader.className = 'fg-sidebar-settings-trigger';
  presetHeader.style.cssText = 'display:flex;align-items:center;justify-content:space-between;width:100%;padding:8px 10px;cursor:pointer;background:transparent;border:0;text-align:left;';
  presetHeader.innerHTML = '<span class="fg-sidebar-settings-icon" aria-hidden="true">⌘</span><span class="fg-sidebar-settings-label">应用与默认值</span>';
  presetHeader.onclick = (event) => {
    event.stopPropagation();
    callbacks.onApplyPreset?.('');
  };
  settingsSection.appendChild(presetHeader);

  content.appendChild(settingsSection);
  parent.appendChild(sidebar);
  // 默认折叠
  applyCollapsed();
  return { sidebar, paneSwitchControls, updateFileTree, getCurrentFile: () => currentFile,
    close: () => {
      if (collapsed) return;
      collapsed = true;
      applyCollapsed();
    },
    setGraphOriginLinks(source?: GraphOriginLink, back?: GraphOriginLink, pending = false) {
      graphOrigin.hidden = !source && !back;
      setOriginSource(source, pending);
      setOriginBack(back, pending);
    },
    open: () => {
      let current: HTMLButtonElement | undefined;
      if (collapsed) {
        collapsed = false;
        applyCollapsed();
        current = revealCurrent();
      }
      (current ?? navigationRows(sidebar)[0] ?? collapseBtn).focus({ preventScroll: true });
    },
    updateVaultIndex: (index: VaultIndex | null) => { vaultData = index; renderVaultExplorer(); },
    syncActiveVault: (path: string | null) => { currentVaultPath = path; renderVaultExplorer(); },
    syncActiveFile: (name: string) => {
      if (name.startsWith('vault-space:')) {
        currentFile = null;
        currentVaultPath = null;
        renderVaultExplorer();
        if (treeData.length > 0) updateFileTree(treeData, null);
        return;
      }
      if (name.startsWith('vault:')) {
        currentFile = null;
        currentVaultPath = name.slice('vault:'.length).replace(/\\/g, '/');
        renderVaultExplorer();
        if (treeData.length > 0) updateFileTree(treeData, null);
        return;
      }
      currentVaultPath = null;
      renderVaultExplorer();
      currentFile = name;
      expandAncestors(name, openDirs);
      if (treeData.length > 0) updateFileTree(treeData, name);
    },
  };
}
