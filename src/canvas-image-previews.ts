import './canvas-image-previews.css';
import { segmentRectangleSpan, type EdgeCaptionArea } from './edge-caption';
import { imagePreviewDimensions, type ImageThumbnail, type imagePreviewSource } from './image-preview-cache';
import type { EdgePoint } from './semantic-edge-grammar';

type ImageSource = NonNullable<ReturnType<typeof imagePreviewSource>>;
export type PreviewStroke = readonly [EdgePoint, EdgePoint];

export interface CanvasImageTarget {
  id: string;
  source?: ImageSource;
  version?: string;
  box: EdgeCaptionArea;
  title: string;
  open(): void;
}

interface PreviewScene {
  scope: string;
  frame: EdgeCaptionArea;
  targets: readonly CanvasImageTarget[];
  selected: boolean;
  obstacles: readonly EdgeCaptionArea[];
  strokes: readonly PreviewStroke[];
}

interface PreviewEntry {
  button: HTMLButtonElement;
  target: CanvasImageTarget;
  thumbnail?: ImageThumbnail | null;
  timer?: ReturnType<typeof setTimeout>;
  objectUrl?: string;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const overlaps = (a: EdgeCaptionArea, b: EdgeCaptionArea, gap: number) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;

export function placeCanvasImage(box: EdgeCaptionArea, width: number, height: number, frame: EdgeCaptionArea,
  obstacles: readonly EdgeCaptionArea[], strokes: readonly PreviewStroke[], selected: boolean): EdgeCaptionArea | undefined {
  if (frame.right - frame.left < width || frame.bottom - frame.top < height) return;
  const cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
  const x = clamp(cx - width / 2, frame.left, frame.right - width);
  const y = clamp(cy - height / 2, frame.top, frame.bottom - height);
  const gap = 10;
  const positions = [
    [x, box.bottom + gap], [box.right + gap, y], [box.left - width - gap, y], [x, box.top - height - gap],
    [box.right + gap, box.bottom + gap], [box.left - width - gap, box.bottom + gap],
    [box.right + gap, box.top - height - gap], [box.left - width - gap, box.top - height - gap],
  ];
  let best: EdgeCaptionArea | undefined, burden = Infinity;
  for (const [left, top] of positions) {
    const area = { left, top, right: left + width, bottom: top + height };
    if (left < frame.left || top < frame.top || area.right > frame.right || area.bottom > frame.bottom
      || obstacles.some(obstacle => overlaps(area, obstacle, 3))) continue;
    let crossed = 0;
    for (const [start, end] of strokes) {
      if (segmentRectangleSpan(area, start, end)) crossed++;
      if (crossed >= burden) break;
    }
    if (!crossed) return area;
    if (selected && crossed < burden) { best = area; burden = crossed; }
  }
  return best;
}

export function createCanvasImagePreviews(host: HTMLElement,
  load: (scope: string, source: ImageSource, version?: string) => Promise<ImageThumbnail | null>) {
  const root = document.createElement('div');
  root.className = 'ns-canvas-images';
  host.append(root);
  const entries = new Map<string, PreviewEntry>();
  let scene: PreviewScene | undefined;
  let frame = 0;

  function remove(key: string, entry: PreviewEntry) {
    clearTimeout(entry.timer);
    entries.delete(key);
    if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    entry.button.remove();
  }

  function size(thumbnail: ImageThumbnail | null | undefined, selected: boolean, compact: boolean) {
    if (!thumbnail) return { width: selected ? 112 : 98, height: selected ? 40 : 70 };
    const dimensions = imagePreviewDimensions(thumbnail.width, thumbnail.height, selected ? (compact ? 143 : 173) : 123,
      selected ? (compact ? 112 : 136) : 92);
    return { width: Math.max(54, dimensions.width), height: Math.max(44, dimensions.height) };
  }

  function build(key: string, target: CanvasImageTarget, scope: string, selected: boolean) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ns-canvas-image';
    button.dataset.imagePreviewId = target.id;
    button.hidden = true;
    const entry: PreviewEntry = { button, target, thumbnail: target.source ? undefined : null };
    button.onclick = () => { if (entry.thumbnail) entry.target.open(); };
    root.append(button);
    entries.set(key, entry);
    const source = target.source;
    if (source) {
      const request = () => {
        entry.timer = undefined;
        void load(scope, source, target.version).catch(() => null).then(thumbnail => {
          if (entries.get(key) !== entry) return;
          entry.thumbnail = thumbnail;
          queue();
        });
      };
      if (selected) request();
      else entry.timer = setTimeout(request, 150);
    }
    return entry;
  }

  function reconcile() {
    frame = 0;
    if (!scene) return;
    const retained = new Set<string>(), reserved = [...scene.obstacles];
    const compact = scene.frame.right - scene.frame.left < 500;
    let slots = 0;
    for (const target of scene.targets) {
      if (slots >= (scene.selected ? 1 : 2)) break;
      const key = JSON.stringify([scene.scope, target.id, target.source?.value, target.version]);
      const prior = entries.get(key);
      if (!scene.selected && prior?.thumbnail === null) { retained.add(key); continue; }
      let { width, height } = size(prior?.thumbnail, scene.selected, compact);
      let area = placeCanvasImage(target.box, width, height, scene.frame, reserved, scene.strokes, scene.selected);
      if (!area && prior?.thumbnail && scene.selected) {
        width = Math.max(54, Math.round(width * .75));
        height = Math.max(44, Math.round(height * .75));
        area = placeCanvasImage(target.box, width, height, scene.frame, reserved, scene.strokes, true);
      }
      if (!area) {
        // The selected image may fit once its actual proportions are known.
        if (scene.selected && target.source) {
          const entry = prior ?? build(key, target, scene.scope, true);
          entry.button.hidden = true;
          retained.add(key);
          slots++;
        }
        continue;
      }
      const entry = prior ?? build(key, target, scene.scope, scene.selected);
      entry.target = target;
      retained.add(key);
      slots++;
      reserved.push(area);
      const { button, thumbnail } = entry;
      button.hidden = !thumbnail && !scene.selected;
      button.disabled = !thumbnail;
      button.toggleAttribute('data-automatic', !scene.selected);
      button.dataset.imageState = thumbnail ? 'ready' : thumbnail === null ? 'missing' : 'loading';
      button.setAttribute('aria-label', thumbnail ? `打开图片 ${target.title}` : thumbnail === null ? '图片不可用' : '正在读取图片');
      button.title = thumbnail ? target.title : '';
      button.style.setProperty('left', `${Math.round(area.left)}px`);
      button.style.setProperty('top', `${Math.round(area.top)}px`);
      button.style.setProperty('width', `${width}px`);
      button.style.setProperty('height', `${height}px`);
      if (!thumbnail) button.textContent = thumbnail === null ? '图片不可用' : '正在读取图片…';
      else if (!button.firstElementChild) {
        const image = document.createElement('img');
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        if ('blob' in thumbnail) {
          entry.objectUrl = URL.createObjectURL(thumbnail.blob);
          image.src = entry.objectUrl;
        } else image.src = thumbnail.source;
        button.replaceChildren(image);
      }
    }
    for (const entry of entries) if (!retained.has(entry[0])) remove(...entry);
  }

  function queue() { if (!frame && scene) frame = requestAnimationFrame(reconcile); }

  function clear() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const entry of entries) remove(...entry);
  }
  return {
    sync(next?: PreviewScene) {
      scene = next;
      if (next) queue();
      else clear();
    },
    refresh() { clear(); queue(); },
  };
}
