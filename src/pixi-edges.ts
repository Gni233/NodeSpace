import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Viewport } from 'pixi-viewport';
import { GraphData } from './data/storage';
import { WORLD_TEXT_SAMPLING } from './pixi-text-quality';
import { getNodeVisualRadius } from './node-radius';
import { HIERARCHY_VISIBLE_ALPHA } from './hierarchy-motion';
import { getExplicitGraphColor } from './utils/color';
import { createEdgeCaptionLayout, edgeCaptionText, type EdgeCaptionArea, type EdgeCaptionPlacement } from './edge-caption';
import { createEdgeClearance, samplePaintedEdge, type EdgeClearance, type EdgeObstacle } from './edge-clearance';
import { buildParallelEdgeRoute, planParallelEdgeLanes } from './parallel-edge-routes';
import { sameRelationPair } from './rendered-relation-hit';
import type { GraphPathBand } from './graph-path';
export { getNodeVisualRadius } from './node-radius';
import {
  buildSemanticEdgeRoute,
  inferSemanticEdgeGrammar,
  sampleSemanticEdgeRoute,
  semanticEdgeDisclosure,
  semanticEdgeTangent,
  type EdgePoint,
  type SemanticEdgeRoute,
  type SemanticEdgeRole,
} from './semantic-edge-grammar';

const DASH_PATTERNS: Record<string, [number, number]> = {
  solid: [0, 0],
  'dash-2': [2, 5],
  'dash-4': [4, 6],
  'dash-8': [8, 6],
  dot: [2, 8],
  'dot-dense': [2, 4],
};

type EdgeStroke = { width: number; color: string; alpha: number };

function drawDashedPolyline(g: Graphics, points: readonly EdgePoint[], dashLen: number, gapLen: number,
  width: number, color: string, alpha: number, segmentStyle?: (index: number) => EdgeStroke) {
  let on = true;
  let phaseRemaining = dashLen;
  for (let index = 1; index < points.length; index++) {
    let from = points[index - 1];
    const to = points[index];
    let dx = to.x - from.x, dy = to.y - from.y;
    let remaining = Math.hypot(dx, dy);
    const style = segmentStyle?.(index - 1) ?? { color, width, alpha };
    while (remaining > 1e-4) {
      const take = Math.min(remaining, phaseRemaining);
      const ratio = take / remaining;
      const next = { x: from.x + dx * ratio, y: from.y + dy * ratio };
      if (on) g.moveTo(from.x, from.y).lineTo(next.x, next.y).stroke({ ...style, cap: 'round' });
      from = next;
      remaining -= take;
      phaseRemaining -= take;
      if (phaseRemaining <= 1e-4) {
        on = !on;
        phaseRemaining = on ? dashLen : gapLen;
      }
      dx = to.x - from.x;
      dy = to.y - from.y;
    }
  }
}

function drawClearedRoute(g: Graphics, { points }: EdgeClearance, dashLen: number, gapLen: number,
  styleAt: (progress: number) => EdgeStroke) {
  const style = (i: number) => {
    const a = points[i], b = points[i + 1];
    const base = styleAt((a.progress + b.progress) / 2);
    return { ...base, alpha: base.alpha * (a.opacity + b.opacity) / 2 };
  };
  if (dashLen > 0) {
    drawDashedPolyline(g, points, dashLen, gapLen, 0, '', 0, style);
    return;
  }
  let current = style(0);
  g.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    g.lineTo(points[i].x, points[i].y);
    if (i === points.length - 1) break;
    const next = style(i);
    if (next.width === current.width && next.color === current.color && next.alpha === current.alpha) continue;
    g.stroke({ ...current, cap: 'butt', join: 'round' });
    g.moveTo(points[i].x, points[i].y);
    current = next;
  }
  g.stroke({ ...current, cap: 'butt', join: 'round' });
}

function drawSolidRoute(g: Graphics, route: SemanticEdgeRoute, width: number, color: string, alpha: number) {
  g.moveTo(route.start.x, route.start.y);
  if (route.kind === 'quadratic') g.quadraticCurveTo(route.control.x, route.control.y, route.end.x, route.end.y);
  else if (route.kind === 'cubic') g.bezierCurveTo(route.control1.x, route.control1.y, route.control2.x, route.control2.y, route.end.x, route.end.y);
  else g.lineTo(route.end.x, route.end.y);
  g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
}

function semanticDefaultColor(role: SemanticEdgeRole, dark: boolean): string {
  if (dark) {
    if (role === 'structure') return '#83B6A8';
    if (role === 'directional') return '#C5A181';
    if (role === 'reference') return '#B2A9D5';
    return '#8DA5B8';
  }
  if (role === 'structure') return '#4F8F7D';
  if (role === 'directional') return '#B97846';
  if (role === 'reference') return '#6F73B8';
  return '#71838F';
}

/** 在两颜色间线性插值 */
function lerpColor(c1: number, c2: number, t: number): number {
  const r = ((c1 >> 16) & 0xff) + (((c2 >> 16) & 0xff) - ((c1 >> 16) & 0xff)) * t;
  const g = ((c1 >> 8) & 0xff) + (((c2 >> 8) & 0xff) - ((c1 >> 8) & 0xff)) * t;
  const b = (c1 & 0xff) + ((c2 & 0xff) - (c1 & 0xff)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

const LEVEL_WIDTHS = [5, 4, 3, 2.5, 2, 1.5]; // headingLevel 1~6
const GRADIENT_SEGMENTS = 3;

export interface RenderedEdgeGeometry {
  sourceId: string;
  targetId: string;
  route: SemanticEdgeRoute;
  clearance?: EdgeClearance;
  labelAlpha: number;
  showLabel: boolean;
  color: string;
  captionTone?: string;
  labelPriority: number;
  mandatoryLabel: boolean;
  caption?: Text;
  captionPlacement?: EdgeCaptionPlacement;
}

function boundaryDistance(node: any, ux: number, uy: number): number {
  const card = node?._semanticCard;
  if (!card || !Number.isFinite(card.width) || !Number.isFinite(card.height)) return getNodeVisualRadius(node);
  if (card.form === 'node') return getNodeVisualRadius(node);
  const halfWidth = Math.max(1, card.width / 2);
  const halfHeight = Math.max(1, card.height / 2);
  const tx = Math.abs(ux) > 1e-6 ? halfWidth / Math.abs(ux) : Infinity;
  const ty = Math.abs(uy) > 1e-6 ? halfHeight / Math.abs(uy) : Infinity;
  return Math.min(tx, ty);
}

export function updateEdges(
  edgeLayer: Container,
  graph: GraphData,
  nodes: any[],
  opts: {
    hiddenNodes: Set<string>;
    focusNeighborIds?: Set<string>;
    focusEdgeIndices?: Set<number>;
    pathFocusEdgeIndices?: Set<number>;
    neighborComparison?: { index: number; color: string };
    pathComparison?: {
      colors: Record<GraphPathBand, string>;
      active: 'first' | 'second';
      bands: ReadonlyMap<number, GraphPathBand>;
    };
    collapsedEdgeIndices?: Set<number>;
    alpha?: number;
    selectedEdgeIndex?: number | null;
    editingEdgeIndex?: number;
    boxSelectedEdgeIndices?: Set<number>;
    collapseEdgeFade?: Map<number, number>;
    foldedLinks?: ReadonlyMap<number, { sourceFolded: boolean; targetFolded: boolean }>;
    nodeColorMap?: Map<string, number>;
    edgeColorGradient?: boolean;
    edgeWidthByLevel?: boolean;
    semanticMode?: boolean;
    treeMode?: boolean;
    semanticZoom?: number;
    semanticFocusNodeId?: string | null;
    routeFocusNodeId?: string;
    semanticLabelBudget?: number;
    darkTheme?: boolean;
    labelColor?: string;
    fontFamily?: string;
    edgeObstacles?: () => Iterable<EdgeObstacle>;
    semanticColors?: Partial<Record<SemanticEdgeRole, string>>;
  }
) {
  const { hiddenNodes, focusNeighborIds, focusEdgeIndices, collapsedEdgeIndices, alpha = 0.6, selectedEdgeIndex, boxSelectedEdgeIndices, collapseEdgeFade, nodeColorMap, edgeColorGradient, edgeWidthByLevel, semanticMode = false, treeMode = false, semanticZoom = 1, semanticFocusNodeId = null, semanticLabelBudget } = opts;
  const viewportZoom = Math.max(.1, Number.isFinite(semanticZoom) ? semanticZoom : 1);
  const isFocusActive = focusNeighborIds && focusNeighborIds.size > 0;
  const semanticFocusId = semanticMode && semanticFocusNodeId ? String(semanticFocusNodeId) : null;
  const useGradient = edgeColorGradient && nodeColorMap;
  const useWidthLvl = edgeWidthByLevel;

  // 复用 Graphics 对象，只 clear 内容（避免每帧 new Graphics 导致的 GC 堆积）
  let g = (edgeLayer as any)._lineGfx;
  if (!g || g.destroyed) { g = new Graphics(); (edgeLayer as any)._lineGfx = g; }
  let glowG = (edgeLayer as any)._glowGfx;
  if (!glowG || glowG.destroyed) { glowG = new Graphics(); (edgeLayer as any)._glowGfx = glowG; }
  let leaders = (edgeLayer as any)._captionLeaders as Graphics;
  if (!leaders || leaders.destroyed) {
    leaders = new Graphics({ label: 'edge-caption-leaders' });
    (edgeLayer as any)._captionLeaders = leaders;
  }
  let selectedCaptionLeader = (edgeLayer as any)._selectedCaptionLeader as Graphics | undefined;
  if (selectedCaptionLeader?.destroyed) selectedCaptionLeader = undefined;
  selectedCaptionLeader?.clear();
  let selectedLines = (edgeLayer as any)._selectedLineGfx as Graphics;
  if (!selectedLines || selectedLines.destroyed) {
    selectedLines = new Graphics({ label: 'selected-edge' });
    (edgeLayer as any)._selectedLineGfx = selectedLines;
  }
  g.clear(); glowG.clear(); leaders.clear(); selectedLines.clear();
  // 收集所有需要保留的对象（复用的 Graphics + 缓存的标签 Text）
  const preserve = new Set<any>([g, glowG, leaders, selectedLines, selectedCaptionLeader, (edgeLayer as any)._linkGfx]);
  const cachedLabels = (edgeLayer as any)._labelCache as Map<number, Text> | undefined;
  if (cachedLabels) { for (const t of cachedLabels.values()) preserve.add(t); }
  for (const child of edgeLayer.children.slice()) {
    if (!preserve.has(child)) child.destroy({ children: true });
  }
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const renderedEdges = new Map<number, RenderedEdgeGeometry>();
  const routes = new Map<number, { s: any; t: any; route: SemanticEdgeRoute; grammar: ReturnType<typeof inferSemanticEdgeGrammar>;
    length: number; ux: number; uy: number }>();
  graph.edges.forEach((e, idx) => {
    if (collapsedEdgeIndices?.has(idx)) return;
    const s = nodeMap.get(typeof e.source === 'object' ? e.source.id : e.source);
    const t = nodeMap.get(typeof e.target === 'object' ? e.target.id : e.target);
    if (!s || !t) return;
    if (hiddenNodes.has(s.id) || hiddenNodes.has(t.id)) return;

    const grammar = semanticMode || (treeMode && e._treeRoute)
      ? inferSemanticEdgeGrammar(e)
      : { role: 'explicit' as const, tentative: false, cue: 'explicit' };
    const dx = t.x - s.x, dy = t.y - s.y;
    const length = Math.hypot(dx, dy);
    const ux = length > 1 ? dx / length : 0, uy = length > 1 ? dy / length : 0;
    const sr = boundaryDistance(s, ux, uy) + 1;
    const tr = boundaryDistance(t, ux, uy) + (e.arrow ? 7 : 1);
    const start = { x: s.x + ux * sr, y: s.y + uy * sr };
    const end = { x: t.x - ux * tr, y: t.y - uy * tr };
    const folded = opts.foldedLinks?.has(idx);
    const bend = Math.min(64, Math.max(18, length * .19)) * (e.arrow ? 1 : 1.75);
    const route: SemanticEdgeRoute = folded && length > 12
      ? { kind: 'quadratic', start, end, control: {
        x: (start.x + end.x) / 2 - uy * bend,
        y: (start.y + end.y) / 2 + ux * bend,
      } }
      : semanticMode || (treeMode && e._treeRoute)
      ? buildSemanticEdgeRoute(start, end, grammar, `${String(s.id)}\u0000${String(t.id)}\u0000${String(e.label || '')}`)
      : { kind: 'line', start, end };
    routes.set(idx, { s, t, grammar, route, length, ux, uy });
  });
  function* parallelCandidates() {
    for (const [index, { s, t }] of routes) {
      const edge = graph.edges[index];
      if (!edge._structureMembership) {
        yield { index, sourceId: String(s.id), targetId: String(t.id), arrow: Boolean(edge.arrow), folded: opts.foldedLinks?.has(index) };
      }
    }
  }
  const parallelLanes = planParallelEdgeLanes(parallelCandidates());
  for (const [index, lane] of parallelLanes) {
    const entry = routes.get(index)!;
    const { s, t } = entry;
    const endPadding = graph.edges[index].arrow ? 7 : 1;
    const route = buildParallelEdgeRoute(s, t, String(s.id) < String(t.id), lane,
      (ux, uy) => boundaryDistance(s, ux, uy) + 1, (ux, uy) => boundaryDistance(t, ux, uy) + endPadding);
    if (route) entry.route = route;
  }
  const obstacles = routes.size && opts.edgeObstacles ? [...opts.edgeObstacles()] : [];
  const clearRoute = createEdgeClearance(obstacles, routes);
  const selectedParallel = selectedEdgeIndex != null && parallelLanes.has(selectedEdgeIndex) ? routes.get(selectedEdgeIndex) : undefined;

  for (const [idx, { s, t, route, grammar, length, ux, uy }] of routes) {
    const e = graph.edges[idx];
    const motionAlpha = collapseEdgeFade?.get(idx) ?? 1;
    if (motionAlpha <= HIERARCHY_VISIBLE_ALPHA) continue;
    const isSelected = selectedEdgeIndex === idx;
    const onPath = opts.pathFocusEdgeIndices?.has(idx) ?? false;
    const comparingNeighbor = opts.neighborComparison?.index === idx;
    const band = opts.pathComparison?.bands.get(idx);
    const comparisonTone = band && opts.pathComparison?.colors[band];
    const currentBranch = band !== undefined && band === opts.pathComparison?.active;
    const stroke = isSelected || onPath || comparingNeighbor ? selectedLines : g;
    const isBoxSelected = boxSelectedEdgeIndices?.has(idx) ?? false;
    const clearance = clearRoute?.(idx, route, String(s.id), String(t.id));
    const semanticIncident = !!semanticFocusId && (String(s.id) === semanticFocusId || String(t.id) === semanticFocusId);
    const routeIncident = opts.routeFocusNodeId === String(s.id) || opts.routeFocusNodeId === String(t.id);
    const focusedEdge = onPath || comparingNeighbor || routeIncident || semanticIncident || !!focusEdgeIndices?.has(idx);
    const anyFocusActive = !!isFocusActive || !!semanticFocusId;
    const disclosure = semanticMode
      ? semanticEdgeDisclosure(grammar, semanticZoom, focusedEdge, anyFocusActive, isSelected || isBoxSelected)
      : { alphaMultiplier: 1, widthMultiplier: 1, showLabel: true, labelAlpha: 1 };

    let edgeAlpha = alpha;
    if (isFocusActive) edgeAlpha = focusEdgeIndices?.has(idx) || isSelected || isBoxSelected ? 0.8 : 0.12;
    // Selection remains legible even outside the current neighbourhood.
    if (isSelected || isBoxSelected) edgeAlpha = Math.max(edgeAlpha, 0.88);
    edgeAlpha *= disclosure.alphaMultiplier;
    if (routeIncident) edgeAlpha = Math.max(edgeAlpha, 0.72);
    if (onPath) edgeAlpha = Math.max(edgeAlpha, band ? currentBranch ? .98 : band === 'shared' ? .72 : .8 : .86);
    else if (opts.pathFocusEdgeIndices?.size && !isSelected) edgeAlpha = Math.min(edgeAlpha, .4);
    if (comparingNeighbor) edgeAlpha = Math.max(edgeAlpha, .84);
    if (selectedParallel && !isSelected && !isBoxSelected && !onPath && !comparingNeighbor && parallelLanes.has(idx)
      && sameRelationPair({ sourceId: s.id, targetId: t.id }, { sourceId: selectedParallel.s.id, targetId: selectedParallel.t.id })) edgeAlpha *= .62;
    edgeAlpha *= motionAlpha;
    if ((e as any)._createdAt) {
      edgeAlpha *= Math.min(1, (performance.now() - (e as any)._createdAt) / 300);
    }
    if ((e as any)._dyingAt) {
      edgeAlpha *= Math.max(0, 1 - (performance.now() - (e as any)._dyingAt) / 350);
    }
    // Pixi packs stroke opacity into one byte, so values above 1 wrap.
    edgeAlpha = Math.max(0, Math.min(1, edgeAlpha));

    const conflict = e._conflict === true;
    const userDashed = (e.lineStyle || 'solid') !== 'solid';
    const explicitColor = getExplicitGraphColor(e, 'edge');
    const graphColor = (conflict && !userDashed)
      ? '#DD7733'
      : explicitColor ?? opts.semanticColors?.[grammar.role]
        ?? (semanticMode ? semanticDefaultColor(grammar.role, opts.darkTheme ?? false) : '#BFBFBF');
    const comparisonAccent = comparingNeighbor ? opts.neighborComparison?.color : undefined;
    const baseColor = comparisonAccent ?? comparisonTone ?? graphColor;
    const baseColorNum = parseInt(baseColor.replace('#', ''), 16);
    const style: string = conflict ? 'dot' : (userDashed ? e.lineStyle! : 'solid');
    const [dashLen, gapLen] = DASH_PATTERNS[style] || DASH_PATTERNS.solid;

    // 渐变颜色：从源节点色到目标节点色
    const edgeGradient = Boolean(useGradient && !explicitColor && !comparisonTone && !comparisonAccent);
    const sColor = edgeGradient ? (nodeColorMap!.get(s.id) ?? baseColorNum) : baseColorNum;
    const tColor = edgeGradient ? (nodeColorMap!.get(t.id) ?? baseColorNum) : baseColorNum;

    // 渐变粗细：根据端点等级
    const sw2 = useWidthLvl ? (LEVEL_WIDTHS[(s.headingLevel || 6) - 1] || 1.5) : 1.5;
    const tw2 = useWidthLvl ? (LEVEL_WIDTHS[(t.headingLevel || 6) - 1] || 1.5) : 1.5;
    const needsGradient = edgeGradient || (useWidthLvl && Math.abs(sw2 - tw2) > 0.1);

    const gradientSegments = needsGradient ? GRADIENT_SEGMENTS : 1;

    const pathWidth = onPath ? (currentBranch ? 1.35 : .65) : comparingNeighbor ? .8 : 0;
    const contentWidth = (1.35 + Math.min(0.9, String(e.label || '').trim().length * 0.025)) * disclosure.widthMultiplier + pathWidth;
    const gradientStyle = (progress: number): EdgeStroke => ({
      color: '#' + lerpColor(sColor, tColor, progress).toString(16).padStart(6, '0'),
      width: (sw2 + (tw2 - sw2) * progress) * disclosure.widthMultiplier + pathWidth,
      alpha: edgeAlpha,
    });
    const drawTo = (target: Graphics, width: number, col: string, a: number) => {
      if (clearance) {
        drawClearedRoute(target, clearance, dashLen, gapLen, () => ({ width, color: col, alpha: a }));
      } else if (dashLen === 0) {
        drawSolidRoute(target, route, width, col, a);
      } else {
        drawDashedPolyline(target, sampleSemanticEdgeRoute(route, route.kind === 'line' ? 2 : 22), dashLen, gapLen, width, col, a);
      }
    };

    // A very soft under-stroke gives semantic solid routes some visual depth
    // on both light and dark themes without turning them into neon ribbons.
    if (semanticMode && dashLen === 0 && (focusedEdge || isSelected || isBoxSelected)) {
      drawTo(glowG, contentWidth + 2.8, baseColor, edgeAlpha * 0.12);
    }

    // 渐变连线：分段绘制（使用半径偏移端点）
    if (needsGradient && clearance) {
      drawClearedRoute(stroke, clearance, dashLen, gapLen, gradientStyle);
    } else if (needsGradient) {
      const points = sampleSemanticEdgeRoute(route, route.kind !== 'line' ? 24 : gradientSegments);
      const segmentStyle = (index: number) => gradientStyle(index / (points.length - 1));
      if (dashLen > 0) {
        drawDashedPolyline(stroke, points, dashLen, gapLen, 0, '', 0, segmentStyle);
      } else {
        for (let i = 0; i < points.length - 1; i++) {
          stroke.moveTo(points[i].x, points[i].y).lineTo(points[i + 1].x, points[i + 1].y)
            .stroke({ ...segmentStyle(i), cap: 'butt' });
        }
      }
    } else {
      drawTo(stroke, contentWidth, baseColor, edgeAlpha);
    }

    // 发光保持单色（不做渐变）
    if (isSelected) {
      drawTo(glowG, 6, baseColor, 0.13);
      drawTo(stroke, Math.max(contentWidth, 2.1, 1.2 / viewportZoom), baseColor, edgeAlpha);
    } else if (isBoxSelected) {
      drawTo(glowG, 5, baseColor, 0.11);
      drawTo(stroke, Math.max(contentWidth, 1.9), baseColor, edgeAlpha);
    }

    const folded = opts.foldedLinks?.get(idx);
    const tangent = semanticEdgeTangent(route, 1);
    const tangentLength = Math.hypot(tangent.x, tangent.y);
    const endUx = tangentLength > 1e-4 ? tangent.x / tangentLength : ux;
    const endUy = tangentLength > 1e-4 ? tangent.y / tangentLength : uy;
    if (e.arrow) {
      if (length < 1) continue;
      const ax = route.end.x, ay = route.end.y;
      const widthAtTip = needsGradient ? tw2 * disclosure.widthMultiplier + pathWidth : contentWidth;
      const size = Math.max(6, widthAtTip * 1.65, isSelected ? 3 / viewportZoom : 0);
      const arrowColor = edgeGradient ? '#' + tColor.toString(16).padStart(6, '0') : baseColor;
      stroke.moveTo(ax, ay)
       .lineTo(ax - endUx * size + endUy * size * 0.5, ay - endUy * size - endUx * size * 0.5)
       .lineTo(ax - endUx * size - endUy * size * 0.5, ay - endUy * size + endUx * size * 0.5)
       .closePath()
       .fill({ color: arrowColor, alpha: edgeAlpha });
    } else if (!folded && semanticMode && grammar.role === 'directional') {
      // Text-derived direction stays visibly tentative: an open mid-line chevron,
      // never a filled endpoint arrow that could be mistaken for graph data.
      const { point: marker, tangent: markerTangent, opacity } = samplePaintedEdge(route, clearance, .72);
      const markerLength = Math.hypot(markerTangent.x, markerTangent.y) || 1;
      const mux = markerTangent.x / markerLength, muy = markerTangent.y / markerLength;
      const size = 4.2;
      stroke.moveTo(marker.x - mux * size + muy * size * 0.65, marker.y - muy * size - mux * size * 0.65)
        .lineTo(marker.x, marker.y)
        .lineTo(marker.x - mux * size - muy * size * 0.65, marker.y - muy * size + mux * size * 0.65)
        .stroke({ color: baseColor, width: 1.1, alpha: edgeAlpha * opacity * (grammar.tentative ? 0.72 : 0.9), cap: 'round', join: 'round' });
    } else if (!folded && semanticMode && grammar.role === 'structure') {
      stroke.circle(route.end.x, route.end.y, 2.1)
        .fill({ color: baseColor, alpha: edgeAlpha * (grammar.tentative ? 0.58 : 0.78) });
    }
    if (folded) {
      const radius = Math.max(Math.min(5, Math.max(2.5, 3 / Math.max(.25, semanticZoom))), isSelected ? 1.8 / viewportZoom : 0);
      if (folded.sourceFolded) stroke.circle(route.start.x, route.start.y, radius);
      if (folded.targetFolded) {
        const inset = e.arrow ? 4 : 0;
        stroke.circle(route.end.x + endUx * inset, route.end.y + endUy * inset, radius);
      }
      stroke.stroke({ color: baseColor, width: Math.max(1.2, isSelected ? .75 / viewportZoom : 0), alpha: Math.min(1, edgeAlpha * 1.18) });
    }
    renderedEdges.set(idx, {
      sourceId: String(s.id),
      targetId: String(t.id),
      route,
      clearance,
      labelAlpha: comparingNeighbor ? Math.max(.86, disclosure.labelAlpha) * motionAlpha
        : Math.min(motionAlpha, edgeAlpha + 0.14 * motionAlpha) * disclosure.labelAlpha,
      showLabel: (disclosure.showLabel && (!parallelLanes.has(idx) || semanticZoom >= .48 || isSelected || isBoxSelected))
        || comparingNeighbor || Boolean(folded && isSelected),
      color: graphColor,
      captionTone: comparisonAccent ?? comparisonTone,
      labelPriority: (isSelected ? 1000 : isBoxSelected ? 900 : onPath ? 620 : 0)
        + (focusedEdge ? 420 : 0)
        + (grammar.role === 'structure' ? 80 : grammar.role === 'reference' ? 68 : grammar.role === 'directional' ? 55 : 30)
        + Math.min(24, String(e.label || '').trim().length),
      mandatoryLabel: isSelected || isBoxSelected || comparingNeighbor,
    });
  }

  edgeLayer.addChildAt(glowG, 0);
  edgeLayer.addChildAt(g, 1);
  edgeLayer.addChildAt(selectedLines, 2);
  edgeLayer.addChildAt(leaders, 3);

  // 边标签（复用 Text 对象，只更新位置和文字）
  const labelCache: Map<number, Text> = (edgeLayer as any)._labelCache || new Map();
  (edgeLayer as any)._labelCache = labelCache;
  const labelStyle = (edgeLayer as any)._labelStyle as TextStyle
    || new TextStyle({ fontSize: 11, fill: '#77746e', fontFamily: 'system-ui, -apple-system, sans-serif' });
  (edgeLayer as any)._labelStyle = labelStyle;
  // Canvas fonts cannot resolve CSS var(); use the same resolved family and
  // theme ink as node titles, with disclosure alpha providing the hierarchy.
  labelStyle.fontFamily = opts.fontFamily || 'system-ui, -apple-system, sans-serif';
  labelStyle.fill = opts.labelColor || (opts.darkTheme ? '#c3beb5' : '#666159');
  const activeLabels = new Set<number>();
  const labelCandidates = graph.edges
    .map((edge, index) => ({ edge, index, rendered: renderedEdges.get(index) }))
    .filter(({ edge, rendered }) => edge.label && rendered?.showLabel)
    .sort((a, b) => (b.rendered?.labelPriority || 0) - (a.rendered?.labelPriority || 0) || a.index - b.index);
  const mandatoryLabels = labelCandidates.filter(item => item.rendered?.mandatoryLabel);
  const labelLimit = semanticMode && Number.isFinite(semanticLabelBudget)
    ? Math.max(mandatoryLabels.length, Math.max(0, Math.floor(Number(semanticLabelBudget))))
    : labelCandidates.length;
  const visibleLabelIndices = new Set(labelCandidates.slice(0, labelLimit).map(item => item.index));
  function* captionRoutes() {
    for (const [index, { route, clearance }] of renderedEdges) {
      yield [index, clearance?.points ?? (route.kind === 'line' ? [route.start, route.end] : sampleSemanticEdgeRoute(route, 8))] as const;
    }
  }
  const captionLayout = visibleLabelIndices.size
    ? createEdgeCaptionLayout(obstacles, renderedEdges.size > 1 ? captionRoutes() : [])
    : undefined;
  const viewport = edgeLayer.parent as Viewport | null;
  let positionSelectedCaption: (() => void) | null = null;
  graph.edges.forEach((e, idx) => {
    if (!e.label) return;
    const rendered = renderedEdges.get(idx);
    if (!captionLayout || !rendered || !visibleLabelIndices.has(idx)) return;
    const captionText = edgeCaptionText(String(e.label));
    if (!captionText) return;
    let label = labelCache!.get(idx);
    // 缓存对象可能已被外层 destroy 销毁，检查 validity
    if (!label || !label.position) {
      label = new Text({ text: captionText, style: labelStyle, ...WORLD_TEXT_SAMPLING });
      label.anchor.set(0.5);
      edgeLayer.addChild(label);
      labelCache!.set(idx, label);
    }
    label.text = captionText;
    activeLabels.add(idx);
    const selected = idx === selectedEdgeIndex;
    const scale = selected ? Math.max(1, 10 / (labelStyle.fontSize * viewportZoom)) : 1;
    if (label.scale.x !== scale) label.scale.set(scale);
    const { route, clearance } = rendered;
    const { x, y, width, height } = label.bounds;
    const length = Math.hypot(route.end.x - route.start.x, route.end.y - route.start.y);
    const parallel = parallelLanes.has(idx);
    const sample = (progress: number) => samplePaintedEdge(route, clearance, progress);
    const captionOptions = { avoidStrokes: parallel, minimumGap: selected ? 3 / viewportZoom : undefined };
    const placement = captionLayout.place(idx, width * scale, height * scale, length,
      sample, rendered.mandatoryLabel, captionOptions);
    if (!placement) { label.visible = false; return; }
    const motionAlpha = collapseEdgeFade?.get(idx) ?? 1;
    label.alpha = selected ? Math.max(.9 * motionAlpha, rendered.labelAlpha) : rendered.labelAlpha;
    label.visible = label.alpha > 0.015;
    label.renderable = opts.editingEdgeIndex !== idx;
    rendered.caption = label;
    let leader = leaders;
    if (selected) {
      if (!selectedCaptionLeader) {
        selectedCaptionLeader = new Graphics({ label: 'selected-caption-leader' });
        (edgeLayer as any)._selectedCaptionLeader = selectedCaptionLeader;
      }
      edgeLayer.addChildAt(selectedCaptionLeader, 4);
      leader = selectedCaptionLeader;
    }
    const positionCaption = (next: EdgeCaptionPlacement) => {
      const { bounds, point } = next;
      label.position.set(bounds.left - x * scale, bounds.top - y * scale);
      rendered.captionPlacement = next;
      if (selected) leader.clear();
      if (!label.visible || !label.renderable || !(next.displaced || parallel || selected)) return;
      const endX = Math.max(bounds.left, Math.min(bounds.right, point.x));
      const endY = Math.max(bounds.top, Math.min(bounds.bottom, point.y));
      const alpha = label.alpha * (selected ? .86 : .55);
      leader.moveTo(point.x, point.y).lineTo(endX, endY)
        .stroke({ color: rendered.captionTone ?? rendered.color, width: Math.max(1, selected ? .75 / viewportZoom : 0), alpha, cap: 'round' });
    };
    positionCaption(placement);
    if (selected && label.visible && typeof viewport?.getVisibleBounds === 'function') {
      let previous: EdgeCaptionArea | undefined;
      positionSelectedCaption = () => {
        if (label.destroyed || leader.destroyed) return;
        const view = viewport.getVisibleBounds();
        const { left, right, top, bottom } = view;
        if (previous && left === previous.left && top === previous.top && right === previous.right && bottom === previous.bottom) return;
        previous = { left, right, top, bottom };
        const inset = 4 / viewport.scale.x;
        const frame = { left: left + inset, top: top + inset, right: right - inset, bottom: bottom - inset };
        const { bounds } = placement;
        const next = bounds.left >= frame.left && bounds.right <= frame.right
          && bounds.top >= frame.top && bounds.bottom <= frame.bottom ? placement
          : captionLayout.place(idx, width * scale, height * scale, length, sample, true,
            { ...captionOptions, avoidStrokes: true, frame, pointFrame: previous, reserveSpace: false }) ?? placement;
        const current = rendered.captionPlacement;
        if (current?.bounds.left !== next.bounds.left || current.bounds.top !== next.bounds.top
          || current.point.x !== next.point.x || current.point.y !== next.point.y) positionCaption(next);
      };
    }
  });
  // A viewport-only frame can reposition one selected label without rebuilding edge routes.
  edgeLayer.onRender = positionSelectedCaption;
  // 清理不再有标签的旧 Text
  for (const [idx, label] of labelCache) {
    if (!activeLabels.has(idx)) {
      label.destroy({ children: true });
      labelCache!.delete(idx);
    }
  }
  return renderedEdges;
}
