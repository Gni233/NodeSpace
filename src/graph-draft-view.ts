import './graph-draft-view.css';
import { Text, type Container, type Graphics } from 'pixi.js';
import { draftEdgeKey, draftReviewNeighborhood, draftReviewNodeIds, type DraftComparison, type DraftNode,
  type DraftReviewEntry, type DraftScene, type DraftSide, type GraphDraft } from './graph-drafts';
import type { SemanticEdgeRoute } from './semantic-edge-grammar';
import { WORLD_TEXT_SAMPLING } from './pixi-text-quality';

type Point = { x: number; y: number };
export const DRAFT_COMPACT_WIDTH = 600;

const previewRadius = (node: DraftNode, zoom: number) => Math.max(3 / zoom, Math.min(12 / zoom, node.radius));

function shortDashes(g: Graphics, a: Point, b: Point, zoom: number) {
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || distance < .01) return;
  const length = Math.max(9 / zoom, distance / 120);
  for (let offset = 0; offset < distance; offset += length) {
    const first = offset / distance, end = Math.min(distance, offset + length * .58) / distance;
    g.moveTo(a.x + dx * first, a.y + dy * first).lineTo(a.x + dx * end, a.y + dy * end);
  }
}

function paintEdge(g: Graphics, a?: DraftNode, b?: DraftNode, dashed = false, zoom = 1) {
  if (!a?.position || !b?.position) return;
  const start = a.position, end = b.position;
  const dx = end.x - start.x, dy = end.y - start.y, distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance)) return;
  if (a.id === b.id) {
    const r = a.radius + 4 / zoom;
    if (dashed) {
      g.moveTo(start.x + r, start.y - r).arc(start.x, start.y - r, r, 0, 1.16 * Math.PI);
    } else g.circle(start.x, start.y - r, r);
    return;
  }
  if (distance <= a.radius + b.radius) return;
  const source = { x: start.x + dx * a.radius / distance, y: start.y + dy * a.radius / distance };
  const target = { x: end.x - dx * b.radius / distance, y: end.y - dy * b.radius / distance };
  if (dashed) shortDashes(g, source, target, zoom);
  else g.moveTo(source.x, source.y).lineTo(target.x, target.y);
}

export function paintGraphDraftComparison(
  layer: Graphics, draft: DraftScene, current: DraftScene, diff: DraftComparison,
  colors: { ink: number; accent: number }, viewportScale: number,
  entry?: DraftReviewEntry, side: DraftSide = 'overlay',
  liveRoutes?: ReadonlyMap<string, SemanticEdgeRoute>,
) {
  layer.clear();
  const zoom = Math.max(.12, viewportScale);
  const pointIds = new Set(entry ? draftReviewNodeIds(entry) : []);
  if (entry && side !== 'overlay') {
    const selected = side === 'before' ? entry.edge?.before : entry.edge?.after;
    const context = draftReviewNeighborhood(side === 'before' ? draft : current, pointIds);
    const nodes = new Map(context.nodes.map(node => [node.id, { ...node, radius: previewRadius(node, zoom) }]));
    for (const edge of context.edges) {
      if (edge !== selected) paintEdge(layer, nodes.get(edge.source), nodes.get(edge.target), false, zoom);
    }
    layer.stroke({ color: colors.ink, width: 1 / zoom, alpha: .34 });
    if (selected) {
      paintEdge(layer, nodes.get(selected.source), nodes.get(selected.target), false, zoom);
      layer.stroke({ color: colors.accent, width: 2 / zoom, alpha: .89 });
    }
    for (const node of context.nodes) {
      if (!node.position) continue;
      const { x, y } = node.position;
      const radius = previewRadius(node, zoom);
      if (pointIds.has(node.id)) {
        layer.circle(x, y, radius).fill({ color: colors.accent, alpha: .85 });
        layer.circle(x, y, radius + 4 / zoom).stroke({ color: colors.accent, width: 1 / zoom, alpha: .54 });
      } else layer.circle(x, y, radius * .58).fill({ color: colors.ink, alpha: .53 });
    }
    return;
  }
  const edges = entry ? (entry.edge ? [entry.edge] : []) : diff.edges;
  const nodes = entry ? (entry.node ? [entry.node] : []) : diff.nodes;
  const old = new Map(draft.nodes.map(node => [node.id, node]));
  const live = new Map(current.nodes.map(node => [node.id, node]));
  for (const change of edges) {
    if (change.before) paintEdge(layer, old.get(change.before.source), old.get(change.before.target), true, zoom);
  }
  layer.stroke({ color: colors.ink, width: (entry ? 1.65 : 1.15) / zoom, alpha: entry ? .86 : .61 });
  for (const { before, after, moved } of nodes) {
    if (!before?.position || (after && !moved)) continue;
    const a = before.position;
    layer.circle(a.x, a.y, before.radius + 2 / zoom);
    if (moved && after?.position) shortDashes(layer, a, after.position, zoom);
  }
  layer.stroke({ color: colors.ink, width: 1.1 / zoom, alpha: .47 });
  for (const change of edges) {
    const route = change.after && liveRoutes?.get(draftEdgeKey(change.after));
    if (!route) continue;
    layer.moveTo(route.start.x, route.start.y);
    if (route.kind === 'cubic') layer.bezierCurveTo(route.control1.x, route.control1.y, route.control2.x, route.control2.y, route.end.x, route.end.y);
    else if (route.kind === 'quadratic') layer.quadraticCurveTo(route.control.x, route.control.y, route.end.x, route.end.y);
    else layer.lineTo(route.end.x, route.end.y);
  }
  layer.stroke({ color: colors.accent, width: 1.7 / zoom, alpha: .69 });
  if (entry?.edge) {
    for (const id of pointIds) {
      const before = old.get(id), after = live.get(id);
      if (before?.position && (!after?.position || Math.hypot(before.position.x - after.position.x, before.position.y - after.position.y) > 1)) {
        layer.circle(before.position.x, before.position.y, before.radius + 4 / zoom);
      }
    }
    layer.stroke({ color: colors.ink, width: 1.25 / zoom, alpha: .67 });
  }
  const activeNodes = entry?.edge ? [...pointIds].map(id => live.get(id)) : nodes.map(node => node.after);
  for (const node of activeNodes) {
    if (node?.position) layer.circle(node.position.x, node.position.y, node.radius + 5 / zoom);
  }
  layer.stroke({ color: colors.accent, width: (entry ? 1.6 : 1.2) / zoom, alpha: .78 });
}

export function paintDraftReviewLabels(
  layer: Container<Text>, before: DraftScene, after: DraftScene, entry: DraftReviewEntry | undefined,
  side: DraftSide, ink: number, viewportScale: number,
) {
  const ids = new Set(entry ? draftReviewNodeIds(entry) : []);
  const zoom = Math.max(.12, viewportScale);
  const nodes = side === 'after' ? after.nodes : before.nodes;
  const visible = nodes.filter(node => ids.has(node.id) && node.position && (
    side !== 'overlay' || !after.nodes.some(current => current.id === node.id) || (entry?.node?.moved ?? false)
  ));
  layer.children.forEach(label => { label.visible = false; });
  visible.forEach((node, index) => {
    const label = layer.children[index] ?? layer.addChild(new Text({
      style: { fontSize: 12, fontFamily: 'system-ui' }, ...WORLD_TEXT_SAMPLING,
    }));
    const shortened = Array.from(node.label);
    label.text = shortened.length > 16 ? `${shortened.slice(0, 16).join('')}…` : node.label;
    label.style.fill = ink;
    label.alpha = side === 'overlay' ? .65 : .94;
    label.anchor.set(.5, 0);
    label.scale.set(1 / zoom);
    const radius = side === 'overlay' ? node.radius : previewRadius(node, zoom);
    label.position.set(node.position!.x, node.position!.y + radius + 7 / zoom);
    label.visible = true;
  });
}

export function createGraphDraftPanel(host: HTMLElement, actions: {
  close: () => void; remove: () => void; locate: (key: string) => void; clear: () => void; changeSide: (side: DraftSide) => void;
}) {
  const element = document.createElement('section');
  element.className = 'ns-draft';
  element.setAttribute('aria-label', '底稿对照');
  element.hidden = true;
  const heading = document.createElement('header');
  const title = document.createElement('strong');
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '结束对照');
  close.onclick = actions.close;
  heading.append(title, close);
  const focus = document.createElement('div');
  focus.className = 'ns-draft-focus';
  const focusText = document.createElement('span');
  focusText.className = 'ns-draft-focus-text';
  focusText.setAttribute('aria-live', 'polite');
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = '查看全部';
  clear.onclick = actions.clear;
  const sides = document.createElement('div');
  sides.className = 'ns-draft-sides';
  sides.setAttribute('role', 'group');
  sides.setAttribute('aria-label', '局部对照视图');
  const sideButtons = new Map<DraftSide, HTMLButtonElement>();
  for (const [side, label] of [['overlay', '叠加'], ['before', '底稿'], ['after', '当前']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = () => actions.changeSide(side);
    sides.append(button);
    sideButtons.set(side, button);
  }
  focus.append(focusText, clear, sides);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const list = document.createElement('ul');
  list.className = 'ns-draft-change-list';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'ns-draft-remove';
  remove.textContent = '删除底稿';
  remove.onclick = actions.remove;
  details.append(summary, list, remove);
  element.append(heading, focus, details);
  host.append(element);
  let signature = '';
  let activeId: string | undefined;
  let entries: DraftReviewEntry[] = [];
  let focusedKey: string | undefined;

  const renderRows = () => {
    if (!details.open) return;
    const next = JSON.stringify(entries.map(({ key, type, text }) => [key, type, text]));
    if (next !== signature) {
      const previousFocus = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
      signature = next;
      const fragment = document.createDocumentFragment();
      for (const { key, type, text } of entries) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.key = key;
        button.onclick = () => actions.locate(key);
        const tag = document.createElement('span');
        tag.textContent = type;
        const body = document.createElement('span');
        body.textContent = text;
        button.append(tag, body);
        item.append(button);
        fragment.append(item);
      }
      list.replaceChildren(fragment);
      if (previousFocus) {
        const nextFocus = Array.from(list.querySelectorAll('button')).find(button => button.dataset.key === previousFocus);
        (nextFocus ?? summary).focus({ preventScroll: true });
      }
    }
    for (const button of list.querySelectorAll('button')) {
      const pressed = String(button.dataset.key === focusedKey);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    }
    list.hidden = !entries.length;
  };
  details.addEventListener('toggle', renderRows);
  element.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    if (focusedKey) actions.clear();
    else actions.close();
  });

  return {
    element,
    hide() {
      element.hidden = true;
      activeId = undefined;
      focusedKey = undefined;
      entries = [];
    },
    show(draft: GraphDraft, diff: DraftComparison, rows: DraftReviewEntry[], entry: DraftReviewEntry | undefined, side: DraftSide) {
      if (activeId !== draft.id) {
        activeId = draft.id;
        details.open = false;
        title.textContent = draft.title;
      }
      entries = rows;
      focusedKey = entry?.key;
      focus.hidden = !entry;
      const caption = entry ? side === 'overlay' ? entry.text : entry[side] : '';
      if (focusText.textContent !== caption) {
        focusText.textContent = caption;
        focusText.title = caption;
      }
      element.dataset.side = side;
      for (const [value, button] of sideButtons) {
        const pressed = String(value === side);
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      }
      const counts = [
        diff.nodes.length ? `${diff.nodes.length} 个节点` : '',
        diff.edges.length ? `${diff.edges.length} 条连线` : '',
      ].filter(Boolean).join(' · ') || '图面与底稿一致';
      if (summary.textContent !== counts) summary.textContent = counts;
      element.hidden = false;
      renderRows();
    },
    focus() { summary.focus({ preventScroll: true }); },
    collapseChanges() {
      const wasInList = list.contains(document.activeElement);
      details.open = false;
      if (wasInList) sideButtons.get('overlay')?.focus({ preventScroll: true });
    },
  };
}
