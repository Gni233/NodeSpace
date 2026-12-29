import type { GraphData } from './data/storage';
import { buildLocalContext, localContextInternalEdgeIndexes } from './local-context';
import { getExplicitGraphColor } from './utils/color';
import type { WorkbenchCoverAnchor, WorkbenchCoverPalette } from './workbench-gallery';

type Point = { x: number; y: number };
interface PreviewPoint extends Point { id: string; label: string; color: string; anchor: boolean }
interface PreviewLink { from: PreviewPoint; to: PreviewPoint; color: string; primary: boolean }
export interface WorkspaceRelationPreview {
  points: PreviewPoint[];
  links: PreviewLink[];
  omitted: number;
  palette: WorkbenchCoverPalette;
}

const width = 320;
const height = 200;
const center = { x: width / 2, y: height / 2 - 5 };
const labelFor = (node: GraphData['nodes'][number]) => String(node.label || '').trim() || '未命名节点';
const positionOf = (node: GraphData['nodes'][number]): Point | null =>
  Number.isFinite(node.x) && Number.isFinite(node.y) ? { x: node.x, y: node.y } : null;
const endpointId = (endpoint: unknown) =>
  String(endpoint && typeof endpoint === 'object' && 'id' in endpoint ? endpoint.id : endpoint);

/** A small drawing of actual neighboring nodes, using bearings from saved positions. */
export function buildWorkspaceRelationPreview(
  graph: GraphData, id: string, palette: WorkbenchCoverPalette,
  colorFor: (node: GraphData['nodes'][number]) => string,
): WorkspaceRelationPreview | null {
  const source: GraphData = {
    ...graph,
    nodes: graph.nodes.filter(node => node && !node._dying),
    edges: graph.edges.filter(edge => edge && !edge._dyingAt && !edge._structureMembership),
  };
  const context = buildLocalContext(source, [], [id], { maxPerStep: 6, maxMembers: 7 });
  if (!context) return null;
  const nodes = new Map(source.nodes.map(node => [String(node.id), node]));
  const anchor = nodes.get(id)!;
  const start = positionOf(anchor);
  const neighbors = context.members.slice(1).map((member, index) => {
    const node = nodes.get(member.id)!;
    const position = positionOf(node);
    const dx = start && position ? position.x - start.x : 0;
    const dy = start && position ? position.y - start.y : 0;
    const length = Math.hypot(dx, dy);
    const distance = Number.isFinite(length) ? length : 0;
    const angle = distance ? Math.atan2(dy, dx) : index * Math.PI * 2 / Math.max(1, context.members.length - 1) - Math.PI / 2;
    return { id: member.id, node, angle, distance };
  });
  const furthest = Math.max(1, ...neighbors.map(point => point.distance));
  const positions: Point[] = [];
  const points: PreviewPoint[] = [{ ...center, id, label: labelFor(anchor), color: colorFor(anchor), anchor: true }];
  for (const neighbor of neighbors) {
    let point = center;
    // Nudge crowded bearings by the smallest angle that gives each mark room.
    for (let step = 0; step <= 12; step++) {
      const turn = Math.ceil(step / 2) * (step % 2 ? 1 : -1) * Math.PI / 12;
      const x = Math.cos(neighbor.angle + turn), y = Math.sin(neighbor.angle + turn);
      const edge = Math.min(100 / Math.abs(x), 58 / Math.abs(y));
      const radius = edge * (.77 + .23 * Math.sqrt(neighbor.distance / furthest));
      point = { x: center.x + x * radius, y: center.y + y * radius };
      if (positions.every(previous => Math.hypot(previous.x - point.x, previous.y - point.y) >= 40)) break;
    }
    positions.push(point);
    points.push({ ...point, id: neighbor.id, label: labelFor(neighbor.node), color: colorFor(neighbor.node), anchor: false });
  }
  const byId = new Map(points.map(point => [point.id, point]));
  const links: PreviewLink[] = [];
  const pairs = new Set<string>();
  for (const index of localContextInternalEdgeIndexes(source, context)) {
    const edge = source.edges[index];
    const from = byId.get(endpointId(edge.source)), to = byId.get(endpointId(edge.target));
    if (!from || !to || from === to) continue;
    const pair = JSON.stringify([from.id, to.id].sort());
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    links.push({ from, to, primary: from.anchor || to.anchor, color: getExplicitGraphColor(edge, 'edge') ?? palette.edge });
  }
  return { points, links, omitted: context.omittedCount, palette };
}

const svgNamespace = 'http://www.w3.org/2000/svg';
function svgElement<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

function displayLabel(label: string, max: number): string {
  let length = 0, text = '';
  for (const character of label) {
    length += character.codePointAt(0)! < 128 ? .55 : 1;
    if (length > max) return `${text}…`;
    text += character;
  }
  return text;
}

export function createWorkspaceRelationArtwork(preview: WorkspaceRelationPreview): {
  element: HTMLDivElement; anchor: () => WorkbenchCoverAnchor;
} {
  const { points, links, palette } = preview;
  const element = document.createElement('div');
  element.className = 'ns-search-relation-art';
  element.style.backgroundColor = palette.background;
  element.style.color = palette.ink;
  const svg = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': points.map(point => point.label).join('，') });
  const artwork = svgElement('g', { class: 'ns-print-artwork' });
  const origins = svgElement('g', { class: 'ns-print-motion-anchors', visibility: 'hidden', 'aria-hidden': 'true' });
  for (const link of links) {
    artwork.append(svgElement('line', {
      x1: link.from.x, x2: link.to.x, y1: link.from.y, y2: link.to.y,
      stroke: link.color, 'stroke-width': link.primary ? 1.35 : .85, opacity: link.primary ? .62 : .29,
    }));
  }
  for (const point of points) {
    const attrs = { cx: point.x, cy: point.y, r: point.anchor ? 7 : 4.5, fill: point.color };
    if (point.anchor) artwork.append(svgElement('circle', {
      cx: point.x, cy: point.y, r: 11, fill: 'none', stroke: point.color, 'stroke-width': 1.1, opacity: .6,
    }));
    artwork.append(svgElement('circle', attrs));
    origins.append(svgElement('circle', attrs));
  }
  for (const point of points) {
    const label = svgElement('text', {
      x: point.x, y: point.y + (point.anchor ? 24 : 17), 'text-anchor': 'middle',
      fill: palette.ink, stroke: palette.background, 'stroke-width': 3, 'paint-order': 'stroke',
      'font-size': point.anchor ? 13 : 11.5, 'font-weight': point.anchor ? 650 : 500,
    });
    const title = svgElement('title', {});
    title.textContent = point.label;
    label.append(document.createTextNode(displayLabel(point.label, point.anchor ? 12 : 8)), title);
    artwork.append(label);
  }
  svg.append(artwork, origins);
  element.append(svg);
  const cover = {
    points: points.map(({ id, x, y }) => ({ id, x, y, level: 4 })),
    links: [], nodeCount: points.length, edgeCount: links.length,
  };
  return { element, anchor: () => ({ rect: element.getBoundingClientRect(), artwork: element, cover, palette }) };
}
