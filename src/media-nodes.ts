import './image-reader-batch.css';
import { isStoredAttachment, resolveBrowserAttachment } from './media-assets';
import { bindMediaTextInput, type createMediaTextEditor } from './media-text-editor';
import { bindMediaMarkdownImages, bindMediaMarkdownNavigation, renderMediaMarkdown } from './media-markdown';
import type { VaultMarkdownImageResolver } from './vault-markdown-images';
import { hasOpenContextMenu } from './ui-contextmenu';
import { showToast } from './toast';
import { toFileUrl } from './media-file-url';
import { createImageReaderView, type ImageReaderNavigation } from './image-reader-view';
import { applyThemeVars, type ThemeConfig } from './theme';
export { toFileUrl } from './media-file-url';
/**
 * 多媒体节点：在画布上方叠加 HTML 元素显示图片/音频/视频/MD
 */

export type MediaType = 'image' | 'audio' | 'video' | 'pdf' | 'md';
export type MediaPresentation = 'reader' | 'preview' | 'hover';
type MediaCloseReason = 'dismiss' | 'replace';
type MediaTarget = string | {
  id: string;
  owner: object;
  pane?: HTMLElement;
  vaultMarkdownPath?: string;
  vaultMarkdownReferencePreview?: boolean;
  vaultMarkdownLinks?: VaultMarkdownReaderLinks;
};
export interface MediaSourceAction { label: string; onSelect: () => void; }
export interface VaultMarkdownReaderContent { title: string; markdown: string; }
export interface LinkedVaultMarkdown extends VaultMarkdownReaderContent {
  path: string;
  fragment?: string;
  resolveImage?: VaultMarkdownImageResolver;
}
export interface VaultMarkdownReaderLinks {
  sourcePath: string;
  isCurrent(): boolean;
  read(sourcePath: string, href: string): Promise<LinkedVaultMarkdown | null>;
}

interface MediaAnchor { x: number; y: number; radius?: number; scale?: number; }

interface MarkdownReadingPosition {
  source: string;
  scrollTop: number;
  anchor?: { index: number; fraction: number; gap: number };
}

export interface MediaOverlay {
  el: HTMLElement;
  nodeId: string;
  owner: object;
  pane?: HTMLElement;
  type: MediaType;
  presentation: MediaPresentation;
  offsetX: number;
  offsetY: number;
  onClose?: (reason: MediaCloseReason) => void;
  releaseAttachment?: () => void;
  endTextEdit?: () => void;
  disposeMedia?: () => void;
  disposePane?: () => void;
  refreshNavigation?: () => void;
  returnToMarkdownLink?: (target: EventTarget | null) => boolean;
  vaultMarkdownPath?: string;
  vaultMarkdownReferencePreview?: boolean;
  updateMarkdownReader?: (content: VaultMarkdownReaderContent) => void;
}

const MEDIA_LABELS: Record<MediaType, string> = {
  image: '图像', audio: '音频', video: '视频', pdf: 'PDF', md: '文档',
};

function mediaIconSvg(type: MediaType): string {
  const paths: Record<MediaType, string> = {
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m5 17 4-4 3 3 3-4 4 5"/>',
    audio: '<path d="M9 18V6l10-2v12"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3Z"/>',
    pdf: '<path d="M6 2h8l4 4v16H6Z"/><path d="M14 2v5h5M9 16h6M9 12h3"/>',
    md: '<path d="M5 3h14v18H5Z"/><path d="m8 15 2-3 2 3 2-3 2 3M8 8h8"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[type]}</svg>`;
}

// 全局拖拽状态：HarmonyOS WebView 不支持 pointer capture，用全局标记代替
let globalDragType: 'move' | 'resize' | null = null;
let globalDragTarget: HTMLElement | null = null;
let globalDragSX = 0, globalDragSY = 0, globalDragOX = 0, globalDragOY = 0;
let globalDragSW = 0, globalDragSH = 0;
let globalDragOV: MediaOverlay | null = null;
let globalDragOnStart: (() => void) | undefined;
let globalDragOnEnd: (() => void) | undefined;

// 全局 pointer/touch 监听（capture 阶段，viewport 之前拦截）
window.addEventListener('pointerdown', (e) => {
  if (globalDragType) return;
}, { capture: true });
window.addEventListener('touchstart', (e) => {
  if (globalDragType) return;
}, { capture: true });

window.addEventListener('pointermove', (e) => {
  if (!globalDragType || !globalDragTarget) return;
  e.preventDefault();
  if (globalDragType === 'move' && globalDragOV) {
    globalDragOV.offsetX = globalDragOX + (e.clientX - globalDragSX);
    globalDragOV.offsetY = globalDragOY + (e.clientY - globalDragSY);
    const el = globalDragTarget;
    el.style.left = (parseFloat(el.style.left) || 0) + (e.clientX - globalDragSX) + 'px';
    el.style.top = (parseFloat(el.style.top) || 0) + (e.clientY - globalDragSY) + 'px';
    globalDragSX = e.clientX; globalDragSY = e.clientY;
    globalDragOX = globalDragOV.offsetX; globalDragOY = globalDragOV.offsetY;
  } else if (globalDragType === 'resize') {
    const el = globalDragTarget!;
    const type = el.getAttribute('data-media-type') as string;
    let dw = Math.max(120, globalDragSW + (e.clientX - globalDragSX));
    let dh = Math.max(60, globalDragSH + (e.clientY - globalDragSY));
    if (type === 'image' || type === 'video') {
      const ratio = globalDragSW / Math.max(1, globalDragSH);
      if (Math.abs(e.clientX - globalDragSX) > Math.abs(e.clientY - globalDragSY)) {
        dh = Math.max(60, dw / ratio);
      } else {
        dw = Math.max(120, dh * ratio);
      }
    }
    el.style.width = dw + 'px';
    el.style.height = dh + 'px';
    el.style.setProperty('--media-preview-body-max', 'none');
  }
});
window.addEventListener('touchmove', (e) => {
  if (!globalDragType || !globalDragTarget) return;
  e.preventDefault();
  const pt = e.touches[0];
  if (!pt) return;
  if (globalDragType === 'move' && globalDragOV) {
    globalDragOV.offsetX = globalDragOX + (pt.clientX - globalDragSX);
    globalDragOV.offsetY = globalDragOY + (pt.clientY - globalDragSY);
    const el = globalDragTarget;
    el.style.left = (parseFloat(el.style.left) || 0) + (pt.clientX - globalDragSX) + 'px';
    el.style.top = (parseFloat(el.style.top) || 0) + (pt.clientY - globalDragSY) + 'px';
    globalDragSX = pt.clientX; globalDragSY = pt.clientY;
    globalDragOX = globalDragOV.offsetX; globalDragOY = globalDragOV.offsetY;
  }
}, { passive: false });

window.addEventListener('pointerup', () => { if (globalDragType) { globalDragOnEnd?.(); globalDragType = null; } });
window.addEventListener('touchend', () => { if (globalDragType) { globalDragOnEnd?.(); globalDragType = null; } });
window.addEventListener('touchcancel', () => { if (globalDragType) { globalDragOnEnd?.(); globalDragType = null; } });

function setGlobalDragState(type: 'move' | 'resize', el: HTMLElement, sx: number, sy: number, ov?: MediaOverlay, onStart?: () => void, onEnd?: () => void) {
  globalDragType = type;
  globalDragTarget = el;
  globalDragSX = sx; globalDragSY = sy;
  globalDragOnStart = onStart;
  globalDragOnEnd = onEnd;
  if (ov) { globalDragOV = ov; globalDragOX = ov.offsetX; globalDragOY = ov.offsetY; }
  if (type === 'resize') { globalDragSW = el.offsetWidth; globalDragSH = el.offsetHeight; }
  onStart?.();
}

function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return ['http:', 'https:', 'file:', 'blob:', 'data:'].includes(u.protocol);
  } catch {
    // For Windows paths like C:..., treat as file after toFileUrl conversion
    return /^[A-Z]:[\/]/.test(url);
  }
}

const unscopedOwner = {};
const overlays = new Map<object, Map<string, MediaOverlay>>();
const mediaPaneThemes = new WeakMap<HTMLElement, ThemeConfig>();
let markdownPositions = new WeakMap<object, Map<string, MarkdownReadingPosition>>();
const findOverlay = (nodeId: string, owner: object) => overlays.get(owner)?.get(nodeId);
function* activeOverlays() {
  for (const entries of overlays.values()) yield* entries.values();
}

export function setMediaPaneTheme(pane: HTMLElement, theme: ThemeConfig) {
  if (mediaPaneThemes.get(pane) === theme) return;
  mediaPaneThemes.set(pane, theme);
  for (const overlay of activeOverlays()) {
    if (overlay.pane === pane && overlay.presentation === 'reader' && overlay.type === 'md') {
      applyThemeVars(overlay.el, theme);
    }
  }
}

const syncReaderPresence = () => {
  document.documentElement.classList.toggle(
    'has-media-reader',
    [...activeOverlays()].some(overlay => overlay.presentation === 'reader' && !overlay.el.inert),
  );
};

function bindMarkdownReadingPosition(owner: object, nodeId: string, body: HTMLElement, content: HTMLElement,
  currentSource: () => string) {
  const viewportTop = () => body.getBoundingClientRect().top + body.clientTop;
  let width = body.clientWidth, height = body.clientHeight;
  let current: MarkdownReadingPosition | undefined;
  let adjustedScrollTop: number | undefined;

  function capture(): MarkdownReadingPosition {
    const position: MarkdownReadingPosition = { source: currentSource(), scrollTop: body.scrollTop };
    if (!(position.scrollTop > 0)) return position;
    const top = viewportTop(), blocks = content.children;
    let start = 0, end = blocks.length;
    while (start < end) {
      const middle = Math.floor((start + end) / 2);
      if (blocks[middle].getBoundingClientRect().bottom <= top) start = middle + 1;
      else end = middle;
    }
    const block = blocks[start]?.getBoundingClientRect();
    if (block?.height) {
      const offset = top - block.top;
      position.anchor = { index: start, fraction: Math.max(0, offset) / block.height, gap: Math.min(0, offset) };
    }
    return position;
  }

  function apply(position: MarkdownReadingPosition) {
    const { anchor } = position;
    const block = anchor && content.children[anchor.index]?.getBoundingClientRect();
    body.scrollTop = block && block.height
      ? body.scrollTop + block.top + block.height * anchor.fraction + anchor.gap - viewportTop()
      : position.scrollTop;
    current = position;
    adjustedScrollTop = body.scrollTop;
  }

  function rememberPosition(position: MarkdownReadingPosition) {
    const known = markdownPositions.get(owner);
    if (!(position.scrollTop > 0)) { known?.delete(nodeId); return; }
    const positions = known ?? new Map<string, MarkdownReadingPosition>();
    markdownPositions.set(owner, positions);
    positions.delete(nodeId);
    positions.set(nodeId, position);
    const oldest = positions.keys().next().value;
    if (positions.size > 24 && oldest !== undefined) positions.delete(oldest);
  }

  const rememberScroll = () => {
    if (body.clientWidth !== width || body.clientHeight !== height || !body.contains(content)
      || body.scrollTop === adjustedScrollTop) return;
    adjustedScrollTop = undefined;
    current = capture();
  };
  body.addEventListener('scroll', rememberScroll, { passive: true });
  const resizeObserver = new ResizeObserver(() => {
    const nextWidth = body.clientWidth, nextHeight = body.clientHeight;
    if (!nextWidth || !nextHeight || !body.contains(content) || (nextWidth === width && nextHeight === height)) return;
    width = nextWidth;
    height = nextHeight;
    if (current?.source === currentSource()) apply(current);
    else current = capture();
  });
  resizeObserver.observe(body);

  return {
    remember(original = true) {
      if (!body.contains(content)) return;
      const position = current && body.scrollTop === adjustedScrollTop ? current : capture();
      if (original) rememberPosition(position);
      else current = position;
    },
    replaceContent(visible: boolean, write: () => void) {
      const previous = visible ? capture() : markdownPositions.get(owner)?.get(nodeId);
      const position = previous?.source === currentSource() ? previous : undefined;
      const block = position?.anchor && content.children[position.anchor.index];
      const text = block?.textContent?.trim();
      write();
      if (!position) return;
      const next = { ...position, source: currentSource() };
      if (block && text && position.anchor) {
        const originalIndex = position.anchor.index;
        let index = originalIndex, distance = Infinity;
        Array.from(content.children).forEach((candidate, candidateIndex) => {
          const offset = Math.abs(originalIndex - candidateIndex);
          if (offset < distance && candidate.tagName === block.tagName && candidate.textContent?.trim() === text) {
            index = candidateIndex;
            distance = offset;
          }
        });
        next.anchor = { ...position.anchor, index };
      }
      if (visible) apply(next);
      else current = next;
      rememberPosition(next);
    },
    restore(original = true) {
      const saved = original ? markdownPositions.get(owner)?.get(nodeId) : current;
      if (!saved || saved.source !== currentSource() || !body.contains(content)) return;
      apply(saved);
    },
    dispose() {
      resizeObserver.disconnect();
      body.removeEventListener('scroll', rememberScroll);
    },
  };
}

function trackReaderPane(el: HTMLElement, pane: HTMLElement,
  reading?: Pick<ReturnType<typeof bindMarkdownReadingPosition>, 'remember' | 'restore'>) {
  let visible: boolean | undefined;
  const sync = () => {
    const bounds = pane.getBoundingClientRect();
    const hidden = !pane.isConnected || pane.inert || bounds.width === 0 || bounds.height === 0;
    if (visible && hidden) {
      reading?.remember();
      const player = el.querySelector<HTMLMediaElement>('audio, video');
      if (player && !player.paused) player.pause();
    }
    el.inert = hidden;
    const docked = !hidden && bounds.width < window.innerWidth - 2;
    el.classList.toggle('is-pane-docked', docked);
    if (docked) {
      el.style.setProperty('--ns-media-pane-width', `${bounds.width}px`);
      el.style.setProperty('--ns-media-pane-right', `${bounds.right}px`);
    }
    if (visible === false && !hidden) reading?.restore();
    visible = !hidden;
    syncReaderPresence();
  };
  const observer = new MutationObserver(sync);
  observer.observe(pane, { attributes: true, attributeFilter: ['style', 'inert'] });
  window.addEventListener('pane-resize', sync);
  sync();
  return () => {
    observer.disconnect();
    window.removeEventListener('pane-resize', sync);
  };
}

function isExternalEditor(reader: HTMLElement, target: EventTarget | null): boolean {
  return target instanceof Element && !reader.contains(target)
    && (target.matches('input, textarea, select') || (target as HTMLElement).isContentEditable);
}

window.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || hasOpenContextMenu()) return;
  const reader = [...activeOverlays()].find(overlay => overlay.presentation === 'reader' && !overlay.el.inert);
  if (!reader || isExternalEditor(reader.el, event.target)) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat && !reader.returnToMarkdownLink?.(event.target)) removeOverlay(reader, true, 'dismiss');
}, { capture: true });

function setMediaStatus(body: HTMLElement, text: string) {
  const status = document.createElement('p');
  status.className = 'fg-media-status';
  status.setAttribute('role', 'status');
  status.textContent = text;
  body.replaceChildren(status);
}

function fillPlayableMedia(body: HTMLElement, type: 'image' | 'audio' | 'video', source: string, label: string, presentation: MediaPresentation) {
  const media = document.createElement(type === 'image' ? 'img' : type);
  if (media instanceof HTMLImageElement) media.alt = label;
  else {
    media.controls = true;
    media.preload = 'metadata';
    media.setAttribute('aria-label', label);
    if (media instanceof HTMLVideoElement) media.playsInline = true;
  }
  const showError = () => {
    if (!body.contains(media)) return;
    setMediaStatus(body, `无法加载${MEDIA_LABELS[type]}。`);
  };
  media.addEventListener('error', showError, { once: true });
  if (type === 'audio') {
    const artwork = document.createElement('div');
    artwork.className = 'fg-media-audio-art';
    artwork.innerHTML = mediaIconSvg(type);
    body.replaceChildren(artwork, media);
  } else body.replaceChildren(media);
  media.src = source;
  if (media instanceof HTMLImageElement) return;
  if (presentation === 'reader') {
    const playback = document.createElement('button');
    playback.type = 'button';
    playback.className = 'fg-media-reader-action fg-media-compact-toggle';
    const update = () => {
      playback.setAttribute('aria-label', `${media.paused ? '播放' : '暂停'}${MEDIA_LABELS[type]}`);
      playback.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${media.paused
        ? '<path d="M8 5L19 12 8 19Z"/>'
        : '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>'}</svg>`;
    };
    update();
    media.addEventListener('play', update);
    media.addEventListener('pause', update);
    media.addEventListener('ended', update);
    playback.addEventListener('keydown', event => {
      if (event.key !== 'Escape') event.stopPropagation();
    });
    playback.addEventListener('click', () => {
      if (media.paused) void media.play().catch(() => {});
      else media.pause();
    });
    body.appendChild(playback);
  }
  return () => {
    media.removeEventListener('error', showError);
    media.pause();
    media.removeAttribute('src');
    media.load();
  };
}

export function showMedia(
  container: HTMLElement,
  target: MediaTarget,
  label: string,
  type: MediaType,
  url: string,
  borderColor: string,
  getWorldPos: () => MediaAnchor,
  onDragStart?: () => void,
  onDragEnd?: () => void,
  readOnly = false,
  onClose?: (reason: MediaCloseReason) => void,
  presentation: MediaPresentation = 'reader',
  sourceAction?: MediaSourceAction,
  textEditor?: ReturnType<typeof createMediaTextEditor> | null,
  editSource?: MediaSourceAction,
  imageNavigation?: ImageReaderNavigation,
  markdownImageResolver?: VaultMarkdownImageResolver,
) {
  const nodeId = typeof target === 'string' ? target : target.id;
  const owner = typeof target === 'string' ? unscopedOwner : target.owner;
  const pane = typeof target === 'string' ? undefined : target.pane;
  const vaultMarkdownPath = typeof target === 'string' || !readOnly ? undefined : target.vaultMarkdownPath;
  const vaultMarkdownReferencePreview = typeof target !== 'string' && target.vaultMarkdownReferencePreview;
  const vaultLinks = typeof target !== 'string' && readOnly && presentation === 'reader' && type === 'md'
    ? target.vaultMarkdownLinks : undefined;
  const sourceEditor = presentation === 'reader' && type === 'md' ? editSource : undefined;
  let endTextEdit: (() => void) | undefined;
  let disposeMedia: (() => void) | undefined;
  let reading: ReturnType<typeof bindMarkdownReadingPosition> | undefined;
  let linkedDocument: LinkedVaultMarkdown | undefined;
  let markdownNavigation: ReturnType<typeof bindMediaMarkdownNavigation> | undefined;
  let updateMarkdownReader: MediaOverlay['updateMarkdownReader'];
  if (presentation === 'reader') {
    for (const overlay of [...activeOverlays()]) {
      if (overlay.presentation === 'reader') removeOverlay(overlay, true, 'replace');
    }
  }
  hideMedia(target);
  const el = document.createElement('div');
  el.setAttribute('data-media-id', nodeId);
  el.setAttribute('data-media-presentation', presentation);
  el.className = presentation === 'reader' ? 'fg-media-reader' : 'fg-media-preview';
  if (imageNavigation?.continuing) el.classList.add('is-switching-image');
  if (presentation === 'hover') {
    el.className += ' fg-media-hover';
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }
  if (presentation === 'reader') {
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', `${MEDIA_LABELS[type]} · ${label}`);
    const theme = pane && type === 'md' ? mediaPaneThemes.get(pane) : undefined;
    if (theme) applyThemeVars(el, theme);
  }
  el.style.setProperty('--media-accent', borderColor);
  const storedAttachment = type !== 'md' && isStoredAttachment(url);
  const fileUrl = storedAttachment ? '' : toFileUrl(url);

  const handle = document.createElement('div');
  handle.className = presentation === 'reader' ? 'fg-media-reader-header' : 'fg-media-preview-handle';
  const identity = document.createElement('div');
  identity.className = 'fg-media-reader-identity';
  const icon = document.createElement('span');
  icon.className = 'fg-media-reader-icon';
  icon.innerHTML = mediaIconSvg(type);
  const titles = document.createElement('span');
  titles.className = 'fg-media-reader-titles';
  if (presentation === 'reader') {
    const eyebrow = document.createElement('span');
    eyebrow.className = 'fg-media-reader-eyebrow';
    eyebrow.textContent = readOnly && !sourceEditor ? `${MEDIA_LABELS[type]} · 只读` : MEDIA_LABELS[type];
    titles.appendChild(eyebrow);
  }
  const title = document.createElement('strong');
  title.className = 'fg-media-reader-title';
  title.textContent = label;
  title.title = label;
  titles.appendChild(title);
  identity.append(icon, titles);
  const headerActions = document.createElement('div');
  headerActions.className = 'fg-media-reader-actions';
  const originActions: HTMLButtonElement[] = [];
  if (presentation === 'reader') {
    for (const action of [sourceEditor, sourceAction]) {
      if (!action) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fg-media-reader-action';
      button.textContent = action.label;
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        action.onSelect();
      });
      headerActions.appendChild(button);
      originActions.push(button);
    }
  }
  handle.append(identity, headerActions);
  el.appendChild(handle);

  // 内容
  const body = document.createElement('div');
  body.className = `media-body fg-media-body fg-media-body-${type}`;
  const imageView = presentation === 'reader' && type === 'image' ? createImageReaderView(body, label, imageNavigation) : null;
  if (imageView?.batchControls) headerActions.appendChild(imageView.batchControls);
  const addPdfDownload = (source: string) => {
    if (presentation !== 'reader') return;
    const download = document.createElement('a');
    download.className = 'fg-media-reader-action';
    download.textContent = '下载 PDF';
    download.href = source;
    download.download = /\.pdf$/i.test(label) ? label : `${label}.pdf`;
    headerActions.insertBefore(download, headerActions.firstChild);
    if (navigator.pdfViewerEnabled !== false) {
      const fallback = document.createElement('button');
      fallback.type = 'button'; fallback.className = 'fg-media-reader-action';
      fallback.textContent = '无法预览？';
      fallback.onclick = () => {
        const wasFocused = document.activeElement === fallback;
        const next = fillPdfBody(source, false);
        if (wasFocused) next?.focus({ preventScroll: true });
        fallback.remove();
      };
      headerActions.insertBefore(fallback, download.nextSibling);
    }
  };
  const fillPdfBody = (source: string, inline = navigator.pdfViewerEnabled !== false) => {
    if (inline) {
      body.innerHTML = `<iframe src="${escapeAttr(source)}" title="${escapeAttr(label)}"></iframe>`;
      return;
    }
    const fallback = document.createElement('div');
    fallback.className = 'fg-media-pdf-fallback';
    const icon = document.createElement('div');
    icon.className = 'fg-media-pdf-icon'; icon.innerHTML = mediaIconSvg('pdf');
    const title = document.createElement('strong'); title.textContent = '下载后阅读';
    const description = document.createElement('p');
    description.textContent = '当前环境不支持直接预览 PDF，可以下载后用阅读器打开。';
    const download = document.createElement('a');
    download.className = 'fg-media-reader-action'; download.textContent = '下载 PDF';
    download.href = source; download.download = /\.pdf$/i.test(label) ? label : `${label}.pdf`;
    fallback.append(icon, title, description, download);
    body.replaceChildren(fallback);
    return download;
  };
  if (storedAttachment) {
    if (!imageView) setMediaStatus(body, '正在读取附件…');
    body.setAttribute('aria-busy', 'true');
  } else if (type === 'video' && /bilibili\.com|b23\.tv/i.test(url)) {
    const bv = url.match(/BV\w+/)?.[0] || '';
    body.innerHTML = `<iframe src="//player.bilibili.com/player.html?bvid=${bv}&page=1&high_quality=1&autoplay=0"
      title="${escapeAttr(label)}" allow="autoplay;encrypted-media" allowfullscreen></iframe>`;
  } else if (type === 'video' && /youtube\.com|youtu\.be/i.test(url)) {
    const vid = url.match(/(?:v=|be\/)([\w-]+)/)?.[1] || '';
    body.innerHTML = `<iframe src="//www.youtube.com/embed/${vid}" title="${escapeAttr(label)}" allowfullscreen></iframe>`;
  } else if (type === 'pdf') {
    const pdfSrc = fileUrl;
    if (!isSafeUrl(pdfSrc)) return;
    addPdfDownload(pdfSrc);
    fillPdfBody(pdfSrc);
  } else if (type === 'md') {
    let rawMd = url || '';
    let originalTitle = label;
    let deferredOriginal: VaultMarkdownReaderContent | undefined;
    const excerpt = presentation === 'hover' ? rawMd.slice(0, 2400) : rawMd;
    const mdDiv = document.createElement('div');
    mdDiv.className = sourceEditor ? 'fg-media-markdown fg-media-markdown-editable' : 'fg-media-markdown';
    const renderDocument = (source: string, resolveImage?: VaultMarkdownImageResolver) => source
      ? renderMediaMarkdown(source, presentation === 'reader', resolveImage, Boolean(vaultLinks))
      : '<p class="fg-media-empty-document">空文档</p>';
    if (presentation === 'reader' && (markdownImageResolver || vaultLinks)) bindMediaMarkdownImages(mdDiv);
    mdDiv.innerHTML = renderDocument(excerpt, markdownImageResolver);
    body.appendChild(mdDiv);
    if (presentation === 'reader') {
      const backButton = document.createElement('button');
      backButton.type = 'button';
      backButton.className = 'fg-media-reader-action fg-media-reader-back';
      backButton.setAttribute('aria-label', '回到跳转处');
      backButton.title = '回到跳转处';
      backButton.textContent = '←';
      const showDocumentIdentity = () => {
        const nextTitle = linkedDocument?.title ?? originalTitle;
        title.textContent = nextTitle;
        title.title = linkedDocument?.path ?? nextTitle;
        el.setAttribute('aria-label', `${MEDIA_LABELS.md} · ${nextTitle}`);
        for (const button of originActions) button.hidden = Boolean(linkedDocument);
        mdDiv.classList.toggle('fg-media-markdown-editable', Boolean(sourceEditor) && !linkedDocument);
      };
      markdownNavigation = bindMediaMarkdownNavigation(mdDiv, body, available => {
        if (available === headerActions.contains(backButton)) return;
        if (available) headerActions.insertBefore(backButton, headerActions.firstChild);
        else backButton.remove();
      }, vaultLinks && {
        isCurrent: () => findOverlay(nodeId, owner) === ov && !el.inert && vaultLinks.isCurrent(),
        open: async href => {
          const next = await vaultLinks.read(linkedDocument?.path ?? vaultLinks.sourcePath, href);
          if (!next || el.inert || findOverlay(nodeId, owner) !== ov) return null;
          const content = document.createElement('div');
          content.innerHTML = renderDocument(next.markdown, next.resolveImage);
          return { content, fragment: next.fragment, enter: () => {
            const previous = linkedDocument;
            if (!previous) reading?.remember();
            linkedDocument = next;
            showDocumentIdentity();
            return () => {
              linkedDocument = previous;
              showDocumentIdentity();
              if (!previous && deferredOriginal) {
                const pending = deferredOriginal;
                deferredOriginal = undefined;
                updateMarkdownReader?.(pending);
              }
            };
          } };
        },
        onUnavailable: () => showToast('找不到这条链接指向的笔记或章节', 'info'),
      });
      backButton.onclick = () => markdownNavigation?.back();
      reading = bindMarkdownReadingPosition(owner, nodeId, body, mdDiv, () =>
        linkedDocument ? `${linkedDocument.path}\0${linkedDocument.markdown}` : rawMd);
      disposeMedia = () => {
        if (!el.inert && !linkedDocument) reading?.remember();
        reading?.dispose();
        markdownNavigation?.reset();
      };
      if (vaultMarkdownPath) updateMarkdownReader = incoming => {
        if (linkedDocument) { deferredOriginal = incoming; return; }
        const { title: nextTitle, markdown } = incoming;
        originalTitle = nextTitle;
        showDocumentIdentity();
        if (markdown === rawMd) return;
        const active = document.activeElement;
        const focused = active && mdDiv.contains(active) ? active : null;
        const matchingFocus = () => [...mdDiv.querySelectorAll<HTMLElement>('a[href], a[data-vault-markdown-link], h1, h2, h3, h4, h5, h6')].filter(candidate =>
          candidate.tagName === focused?.tagName && candidate.getAttribute('href') === focused.getAttribute('href')
          && candidate.getAttribute('data-vault-markdown-link') === focused.getAttribute('data-vault-markdown-link')
          && candidate.textContent === focused.textContent);
        const focusIndex = focused ? matchingFocus().indexOf(focused as HTMLElement) : -1;
        reading?.replaceContent(!el.inert, () => {
          rawMd = markdown;
          mdDiv.innerHTML = renderDocument(markdown, markdownImageResolver);
        });
        markdownNavigation?.reset();
        if (!el.inert && focused) {
          const nextFocus = focusIndex >= 0 ? matchingFocus()[focusIndex] : undefined;
          if (nextFocus && nextFocus.tagName !== 'A') nextFocus.tabIndex = -1;
          (nextFocus ?? closeBtn).focus({ preventScroll: true });
        }
      };
    }
    if (sourceEditor) {
      mdDiv.addEventListener('click', event => {
        if (linkedDocument || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (event.target instanceof Element && event.target.closest('a')) return;
        if (document.getSelection()?.isCollapsed === false) return;
        event.stopPropagation();
        sourceEditor.onSelect();
      });
    }
    if (!readOnly && textEditor && !sourceEditor) {
      let isEditMode = false;
      let sourceBeforeEdit = rawMd;
      const input = document.createElement('textarea');
      input.className = 'fg-media-text-input';
      input.setAttribute('aria-label', '编辑文档内容');
      input.spellcheck = false;
      const finishEdit = () => {
        if (!isEditMode) return;
        if (!input.readOnly && textEditor.update(input.value)) rawMd = input.value;
        textEditor.end();
      };
      endTextEdit = finishEdit;
      bindMediaTextInput(input, value => {
        const saved = textEditor.update(value);
        if (saved) rawMd = value;
        return saved;
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.className = presentation === 'reader' ? 'fg-media-reader-action' : 'fg-media-preview-edit';
      toggleBtn.type = 'button';
      toggleBtn.textContent = '编辑';
      toggleBtn.onclick = () => {
        if (!isEditMode) {
          const value = textEditor.begin();
          if (value === null) { toggleBtn.textContent = '请重新打开'; toggleBtn.disabled = true; return; }
          reading?.remember();
          sourceBeforeEdit = rawMd;
          rawMd = value; input.value = value; input.readOnly = false;
          isEditMode = true;
          toggleBtn.textContent = '预览';
          body.replaceChildren(input);
          markdownNavigation?.refresh();
          input.focus({ preventScroll: true });
        } else {
          finishEdit(); isEditMode = false;
          toggleBtn.textContent = '编辑';
          mdDiv.innerHTML = renderDocument(rawMd, markdownImageResolver);
          body.replaceChildren(mdDiv);
          if (rawMd === sourceBeforeEdit) markdownNavigation?.refresh();
          else markdownNavigation?.reset();
          reading?.restore();
        }
      };
      headerActions.appendChild(toggleBtn);
    }
  } else if (imageView) {
    if (isSafeUrl(fileUrl)) imageView.load(fileUrl);
    else imageView.setStatus('无法加载图像。');
  } else if (isSafeUrl(fileUrl)) disposeMedia = fillPlayableMedia(body, type, fileUrl, label, presentation);
  else return;
  el.appendChild(body);
  if (imageView) el.appendChild(imageView.tools);

  // 收起按钮
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = presentation === 'reader' ? 'fg-media-reader-close' : 'fg-media-preview-close';
  closeBtn.setAttribute('aria-label', '关闭内容');
  closeBtn.title = '关闭内容 (Esc)';
  closeBtn.textContent = '\u2715';
  closeBtn.addEventListener('pointerdown', event => {
    if (presentation === 'reader' && isExternalEditor(el, document.activeElement)) event.preventDefault();
  });
  closeBtn.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    removeOverlay(ov, true, 'dismiss');
  };
  if (presentation !== 'hover') headerActions.appendChild(closeBtn);

  // 存储 media type 到 DOM，resize 需要
  el.setAttribute('data-media-type', type);

  // 预览浮窗可伸缩；正式阅读面板由响应式布局接管尺寸。
  const resizer = document.createElement('div');
  resizer.className = 'fg-media-preview-resizer';
  resizer.addEventListener('dblclick', () => {
    el.style.width = ''; el.style.height = '';
    el.style.removeProperty('--media-preview-body-max');
  });

  const startResize = (pt: { clientX: number; clientY: number }) => {
    setGlobalDragState('resize', el, pt.clientX, pt.clientY, undefined, onDragStart, onDragEnd);
  };
  resizer.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    startResize(e);
  });
  resizer.addEventListener('touchstart', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (e.touches[0]) startResize(e.touches[0]);
  }, { passive: false });
  if (presentation === 'preview') el.appendChild(resizer);

  container.appendChild(el);

  const ov: MediaOverlay = {
    el, nodeId, owner, pane, type, presentation, offsetX: 0, offsetY: 0,
    onClose, endTextEdit, disposeMedia: imageView?.dispose ?? disposeMedia, refreshNavigation: imageView?.refreshNavigation,
    returnToMarkdownLink: markdownNavigation?.back, vaultMarkdownPath, vaultMarkdownReferencePreview, updateMarkdownReader,
  };
  let entries = overlays.get(owner);
  if (!entries) {
    entries = new Map();
    overlays.set(owner, entries);
  }
  entries.set(nodeId, ov);
  if (presentation === 'reader' && pane) ov.disposePane = trackReaderPane(el, pane, reading && {
    remember: () => { markdownNavigation?.cancelPending(); reading?.remember(!linkedDocument); },
    restore: () => reading?.restore(!linkedDocument),
  });
  syncReaderPresence();
  if (!el.inert) {
    reading?.restore();
    imageView?.focus();
  }
  if (storedAttachment) {
    void resolveBrowserAttachment(url).then(source => {
      if (findOverlay(nodeId, owner) !== ov) { source.release(); return; }
      ov.releaseAttachment = source.release;
      body.removeAttribute('aria-busy');
      if (type === 'pdf') { addPdfDownload(source.value); fillPdfBody(source.value); }
      else if (imageView) imageView.load(source.value);
      else ov.disposeMedia = fillPlayableMedia(body, type, source.value, label, presentation);
      if (presentation !== 'reader') positionMedia(nodeId, getWorldPos, owner);
    }).catch(() => {
      if (findOverlay(nodeId, owner) !== ov) return;
      body.removeAttribute('aria-busy');
      const message = '当前设备找不到这个附件，请在节点中重新选择文件。';
      if (imageView) imageView.setStatus(message);
      else setMediaStatus(body, message);
      if (presentation !== 'reader') positionMedia(nodeId, getWorldPos, owner);
    });
  }

  // 拖拽逻辑 - 使用全局状态，不依赖 pointer capture
  const isHeaderAction = (event: Event) => event.target instanceof Node && headerActions.contains(event.target);
  handle.addEventListener('dblclick', event => {
    if (isHeaderAction(event)) return;
    ov.offsetX = 0; ov.offsetY = 0;
    if (presentation !== 'reader') positionMedia(nodeId, getWorldPos, owner);
  });

  const startDrag = (pt: { clientX: number; clientY: number }) => {
    setGlobalDragState('move', el, pt.clientX, pt.clientY, ov, onDragStart, onDragEnd);
  };
  handle.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (presentation === 'reader' || isHeaderAction(e)) return;
    e.preventDefault();
    startDrag(e);
  });
  handle.addEventListener('touchstart', (e) => {
    e.stopPropagation();
    if (presentation === 'reader' || isHeaderAction(e)) return;
    e.preventDefault();
    if (e.touches[0]) startDrag(e.touches[0]);
  }, { passive: false });

  if (presentation !== 'reader') positionMedia(nodeId, getWorldPos, owner);
  return ov;
}

export function positionMedia(nodeId: string, getWorldPos: () => MediaAnchor, owner = unscopedOwner) {
  const ov = findOverlay(nodeId, owner);
  if (!ov || ov.presentation === 'reader') return;
  const pos = getWorldPos();
  const w = ov.el.offsetWidth || 200;
  const h = ov.el.offsetHeight || 100;
  if (ov.presentation === 'hover') {
    const viewport = window.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + 12;
    const top = (viewport?.offsetTop ?? 0) + 12;
    const right = left + (viewport?.width ?? window.innerWidth) - 24;
    const bottom = top + (viewport?.height ?? window.innerHeight) - 24;
    const gap = Math.max(26, (pos.radius ?? 0) + 12);
    const x = pos.x + w + gap <= right || right - pos.x >= pos.x - left ? pos.x + gap : pos.x - w - gap;
    ov.el.style.left = `${Math.max(left, Math.min(x, right - w))}px`;
    ov.el.style.top = `${Math.max(top, Math.min(pos.y - h / 3, bottom - h))}px`;
    return;
  }
  ov.el.style.left = (pos.x - w / 2 + ov.offsetX) + 'px';
  ov.el.style.top = (pos.y - h / 2 + ov.offsetY) + 'px';
  if (pos.scale !== undefined) ov.el.style.transform = `scale(${pos.scale})`;
}

function removeOverlay(ov: MediaOverlay, notify: boolean, reason: MediaCloseReason) {
  const entries = overlays.get(ov.owner);
  if (entries?.get(ov.nodeId) !== ov) return;
  const focusPane = notify && reason === 'dismiss' && ov.presentation === 'reader' && ov.type === 'pdf'
    && ov.el.contains(document.activeElement) ? ov.pane : undefined;
  entries.delete(ov.nodeId);
  if (!entries.size) overlays.delete(ov.owner);
  ov.disposePane?.();
  ov.endTextEdit?.();
  ov.disposeMedia?.();
  ov.el.remove();
  ov.releaseAttachment?.();
  syncReaderPresence();
  if (notify) ov.onClose?.(reason);
  if (focusPane?.isConnected && !focusPane.inert && (!document.activeElement || document.activeElement === document.body)) {
    focusPane.tabIndex = -1;
    focusPane.focus({ preventScroll: true });
  }
}

export function hideMedia(target: MediaTarget, notify = false, presentation?: MediaPresentation, reason: MediaCloseReason = 'dismiss') {
  const ov = typeof target === 'string' ? findOverlay(target, unscopedOwner) : findOverlay(target.id, target.owner);
  if (ov && (!presentation || ov.presentation === presentation)) removeOverlay(ov, notify, reason);
}

export function getMediaSize(nodeId: string, owner = unscopedOwner): { w: number; h: number } | null {
  const ov = findOverlay(nodeId, owner);
  if (!ov) return null;
  return { w: ov.el.offsetWidth || 200, h: ov.el.offsetHeight || 100 };
}

export function isExpanded(nodeId: string, owner = unscopedOwner) {
  return Boolean(findOverlay(nodeId, owner));
}

export function hasMedia(owner: object) {
  return overlays.has(owner);
}

export function refreshMediaReaderNavigation(owner?: object) {
  for (const overlay of activeOverlays()) {
    if (!owner || overlay.owner === owner) overlay.refreshNavigation?.();
  }
}

export function openedMediaIds(owner: object): string[] {
  return [...(overlays.get(owner)?.values() ?? [])].filter(overlay => overlay.presentation !== 'hover').map(overlay => overlay.nodeId);
}

export function reconcileVaultMarkdownMedia(owner: object,
  resolve: (id: string, vaultMarkdownPath: string, referencePreview: boolean) => VaultMarkdownReaderContent | undefined) {
  const retained = new Set<string>();
  for (const overlay of [...(overlays.get(owner)?.values() ?? [])]) {
    const { nodeId, vaultMarkdownPath, updateMarkdownReader } = overlay;
    if (vaultMarkdownPath && updateMarkdownReader) {
      const content = resolve(nodeId, vaultMarkdownPath, !!overlay.vaultMarkdownReferencePreview);
      if (content) {
        updateMarkdownReader(content);
        retained.add(nodeId);
        continue;
      }
    }
    removeOverlay(overlay, false, 'replace');
  }
  const positions = markdownPositions.get(owner);
  if (positions) for (const id of positions.keys()) if (!retained.has(id)) positions.delete(id);
}

export function clearAllMedia(owner?: object) {
  const toClose = owner ? [...(overlays.get(owner)?.values() ?? [])] : [...activeOverlays()];
  for (const overlay of toClose) removeOverlay(overlay, false, 'replace');
  if (owner) markdownPositions.delete(owner);
  else markdownPositions = new WeakMap();
}

function escapeAttr(s: string) {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
