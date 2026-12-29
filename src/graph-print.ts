import { sampleSemanticEdgeRoute, type EdgePoint, type SemanticEdgeRoute } from './semantic-edge-grammar';
import { samplePaintedEdge, type EdgeClearance } from './edge-clearance';
import { createEdgeCaptionLayout, type EdgeCaptionArea } from './edge-caption';
import { graphPrintNodeBodies, graphPrintPointKey } from './graph-print-targets';
import type { NodeTitleMathSnapshot } from './node-title-math';

export interface GraphPrintNode extends EdgePoint {
  id: string;
  label: string;
  radius: number;
  color: string;
  ring?: string;
  hollow?: boolean;
  card?: { width: number; height: number };
  formula?: NodeTitleMathSnapshot;
}
export interface GraphPrintEdge {
  source: string;
  target: string;
  label: string;
  color: string;
  lineStyle?: string;
  arrow?: boolean;
  route: SemanticEdgeRoute;
  clearance?: EdgeClearance;
}
export interface GraphPrintScene {
  nodes: GraphPrintNode[];
  edges: GraphPrintEdge[];
  palette: { paper: string; ink: string; accent: string };
  fontFamily: string;
}
export type GraphPrintFormat = 'landscape' | 'square';
export type GraphPrintBounds = { x: number; y: number; width: number; height: number };
export type GraphPrintSource = { ids: ReadonlySet<string> } | { viewport: GraphPrintBounds };

type PrintStroke = { color: string; width: number; opacity?: number; dash?: number[]; dashOffset?: number };
type PrintShape = { fill?: string; fillOpacity?: number; stroke?: PrintStroke };
type PrintRect = { kind: 'rect'; radius?: number } & GraphPrintBounds & PrintShape;
type PrintCircle = { kind: 'circle'; radius: number } & EdgePoint & PrintShape;
type PrintPath = { kind: 'path'; route: SemanticEdgeRoute; vertices?: EdgePoint[]; stroke: PrintStroke };
type PrintArrow = { kind: 'arrow'; points: [EdgePoint, EdgePoint, EdgePoint]; color: string };
type PrintText = EdgePoint & {
  kind: 'text'; size: number; color: string; align: 'center' | 'left'; opacity?: number;
  lineHeight: number; lines: { text: string; width: number }[];
};
export interface GraphPrintFormulaArtwork {
  width: number;
  height: number;
  dataUrl: string;
}
type PrintFormula = { kind: 'formula'; label: string; dataUrl: string } & GraphPrintBounds;
export type GraphPrintMark = PrintRect | PrintCircle | PrintPath | PrintArrow | PrintText | PrintFormula;
export interface GraphPrintAnchor extends EdgePoint {
  nodeId: string;
  label?: string;
  titleBounds?: GraphPrintBounds;
}
export interface GraphPrintComposition {
  width: number;
  height: number;
  palette: GraphPrintScene['palette'];
  fontFamily: string;
  caption: string;
  marks: GraphPrintMark[];
  anchors: GraphPrintAnchor[];
  framing?: { scale: number; offsetX: number; offsetY: number };
}

const contains = (rect: GraphPrintBounds, point: EdgePoint) => point.x >= rect.x && point.y >= rect.y
  && point.x <= rect.x + rect.width && point.y <= rect.y + rect.height;

export function cropGraphPrintScene(scene: GraphPrintScene, source: GraphPrintSource): GraphPrintScene {
  const nodes = scene.nodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y)
    && ('ids' in source ? source.ids.has(node.id) : contains(source.viewport, node)));
  const ids = new Set(nodes.map(node => node.id));
  return { ...scene, nodes, edges: scene.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) };
}

export function planGraphPrintRetake(scene: GraphPrintScene, previous: ReadonlySet<string>) {
  const positioned = new Set(scene.nodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y)).map(node => node.id));
  const retained = new Set([...previous].filter(id => positioned.has(id)));
  const candidates = new Set(retained);
  for (const edge of scene.edges) {
    if (retained.has(edge.source)) candidates.add(edge.target);
    if (retained.has(edge.target)) candidates.add(edge.source);
  }
  return { retained, scene: cropGraphPrintScene(scene, { ids: candidates }) };
}

export function wrapGraphPrintText(text: string, width: number, measure: (text: string) => number): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n').flatMap(paragraph => {
    const tokens = paragraph.match(/[^\S\n]+|[\p{Script=Latin}\p{N}]+|[^]/gu) ?? [];
    const wrap = (limit: number) => {
      const lines: string[] = [];
      let line = '';
      for (const token of tokens) {
        if (measure(line + token) <= limit) { line += token; continue; }
        if (line.trim()) lines.push(line.trimEnd());
        line = token.trimStart();
        if (measure(line) <= limit) continue;
        line = '';
        for (const character of Array.from(token.trimStart())) {
          if (line && measure(line + character) > limit) { lines.push(line); line = ''; }
          line += character;
        }
      }
      if (line.trim() || !paragraph.trim()) lines.push(line.trimEnd());
      return lines;
    };
    let lines = wrap(width);
    if (lines.length > 1 && measure(lines[lines.length - 1]) < width * .37) {
      let low = width * .62, high = width;
      for (let i = 0; i < 4; i++) {
        const target = (low + high) / 2;
        const attempt = wrap(target);
        if (attempt.length === lines.length) { lines = attempt; high = target; }
        else low = target;
      }
    }
    return lines;
  });
}

export function graphPrintSize(format: GraphPrintFormat) {
  return format === 'square' ? { width: 760, height: 760 } : { width: 960, height: 600 };
}

const DASHES: Record<string, number[]> = {
  'dash-2': [2, 5], 'dash-4': [4, 6], 'dash-8': [8, 6], dot: [2, 8], 'dot-dense': [2, 4],
};

function nodeBounds(node: GraphPrintNode): GraphPrintBounds {
  const width = node.card?.width ?? node.radius * 2;
  const height = node.card?.height ?? node.radius * 2;
  return { x: node.x - width / 2, y: node.y - height / 2, width, height };
}

function sceneBounds(scene: GraphPrintScene): GraphPrintBounds {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const include = (x: number, y: number) => {
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  };
  for (const node of scene.nodes) {
    const { x, y, width, height } = nodeBounds(node);
    include(x, y); include(x + width, y + height);
  }
  for (const { route, clearance } of scene.edges) {
    if (clearance) {
      for (const { x, y } of clearance.points) include(x, y);
      continue;
    }
    const points = [route.start, route.end];
    if (route.kind === 'quadratic') points.push(route.control);
    if (route.kind === 'cubic') points.push(route.control1, route.control2);
    for (const { x, y } of points) include(x, y);
  }
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
}

type PrintFraming = NonNullable<GraphPrintComposition['framing']>;

function estimatePreviousFraming(scene: GraphPrintScene, page: GraphPrintComposition, fallbackScale: number): PrintFraming | undefined {
  const anchors = new Map(page.anchors.map(anchor => [anchor.nodeId, anchor]));
  const matches = scene.nodes.flatMap(node => {
    const anchor = anchors.get(node.id);
    return anchor ? [{ node, anchor }] : [];
  });
  if (!matches.length) return;
  const bodies = graphPrintNodeBodies(page);
  const middle = (values: number[]) => {
    const sorted = values.sort((a, b) => a - b);
    const mid = (sorted.length - 1) / 2;
    return (sorted[Math.floor(mid)] + sorted[Math.ceil(mid)]) / 2;
  };
  const scales = matches.flatMap(({ node, anchor }) => {
    const body = bodies.get(graphPrintPointKey(anchor.x, anchor.y));
    if (node.card && body?.kind === 'rect') return [Math.min(body.width / node.card.width, body.height / node.card.height)];
    if (!node.card && node.radius > 0 && body?.kind === 'circle' && body.radius > 1.6) return [body.radius / node.radius];
    return [];
  }).filter(scale => Number.isFinite(scale) && scale > 0 && scale <= 2.2 + 1e-6);
  const scale = scales.length ? middle(scales) : fallbackScale;
  return {
    scale,
    offsetX: middle(matches.map(({ node, anchor }) => anchor.x - node.x * scale)),
    offsetY: middle(matches.map(({ node, anchor }) => anchor.y - node.y * scale)),
  };
}

function frameGraphPrint(scene: GraphPrintScene, width: number, viewBottom: number, previous?: GraphPrintComposition): PrintFraming {
  const bounds = sceneBounds(scene);
  const insetX = 104, insetY = 79.5;
  const fitScale = Math.min(2.2, (width - 2 * insetX) / bounds.width, (viewBottom - 2 * insetY) / bounds.height);
  const prior = previous?.framing ?? (previous && estimatePreviousFraming(scene, previous, fitScale));
  const scale = prior ? Math.min(prior.scale, fitScale) : fitScale;
  const offset = (center: number, inset: number, start: number, length: number, before?: number) => {
    if (before === undefined || !prior) return center - (start + length / 2) * scale;
    const ideal = center + (before - center) * scale / prior.scale;
    return Math.max(inset - start * scale, Math.min(center * 2 - inset - (start + length) * scale, ideal));
  };
  return {
    scale,
    offsetX: offset(width / 2, insetX, bounds.x, bounds.width, prior?.offsetX),
    offsetY: offset(viewBottom / 2, insetY, bounds.y, bounds.height, prior?.offsetY),
  };
}

function composePrintEdge(marks: GraphPrintMark[], edge: GraphPrintEdge, project: (point: EdgePoint) => EdgePoint) {
  const { route, clearance } = edge;
  const start = project(route.start), end = project(route.end);
  const projected: SemanticEdgeRoute = route.kind === 'cubic'
    ? { kind: 'cubic', start, end, control1: project(route.control1), control2: project(route.control2) }
    : route.kind === 'quadratic'
      ? { kind: 'quadratic', start, end, control: project(route.control) }
      : { kind: 'line', start, end };
  const stroke = { color: edge.color, width: 1.45, opacity: .76, dash: DASHES[edge.lineStyle ?? ''] };
  const vertices = clearance?.points.map(project);
  if (vertices && clearance && vertices.length > 1) {
    let first = 0, distance = 0, dashOffset = 0;
    const opacityAt = (i: number) => (clearance.points[i - 1].opacity + clearance.points[i].opacity) / 2;
    for (let i = 1; i < vertices.length; i++) {
      distance += Math.hypot(vertices[i].x - vertices[i - 1].x, vertices[i].y - vertices[i - 1].y);
      const opacity = opacityAt(i);
      if (i + 1 < vertices.length && opacity === opacityAt(i + 1)) continue;
      marks.push({ kind: 'path', route: projected, vertices: vertices.slice(first, i + 1),
        stroke: { ...stroke, opacity: stroke.opacity * opacity, dashOffset } });
      first = i;
      dashOffset = -distance;
    }
  } else marks.push({ kind: 'path', route: projected, stroke });
  const { point, tangent } = samplePaintedEdge(route, clearance, 1);
  const magnitude = Math.hypot(tangent.x, tangent.y);
  if (edge.arrow && magnitude) {
    const tip = project(point), x = tangent.x / magnitude, y = tangent.y / magnitude;
    marks.push({ kind: 'arrow', color: edge.color, points: [tip,
      { x: tip.x - 7 * x + 3.2 * y, y: tip.y - 7 * y - 3.2 * x },
      { x: tip.x - 7 * x - 3.2 * y, y: tip.y - 7 * y + 3.2 * x }] });
  }
  return vertices ?? sampleSemanticEdgeRoute(projected, projected.kind === 'line' ? 2 : 24);
}

/** A small occupancy grid keeps label placement bounded even for a dense crop. */
function createLabelPlacement(width: number, height: number) {
  const step = 6;
  const columns = Math.ceil(width / step), rows = Math.ceil(height / step);
  const cells = new Uint8Array(columns * rows);
  const footprint = (rect: GraphPrintBounds, occupy = false) => {
    const startX = Math.max(0, Math.floor(rect.x / step));
    const startY = Math.max(0, Math.floor(rect.y / step));
    const stopX = Math.min(columns, Math.ceil((rect.x + rect.width) / step));
    const stopY = Math.min(rows, Math.ceil((rect.y + rect.height) / step));
    let used = 0;
    for (let y = startY; y < stopY; y++) {
      for (let x = startX; x < stopX; x++) {
        const index = y * columns + x;
        if (occupy) cells[index] = 1;
        else used += cells[index];
      }
    }
    return used;
  };
  return footprint;
}

export function composeGraphPrint(
  scene: GraphPrintScene, caption: string, format: GraphPrintFormat, measureText: (text: string, font: string) => number,
  formulas?: ReadonlyMap<string, GraphPrintFormulaArtwork>,
  previous?: GraphPrintComposition,
): GraphPrintComposition {
  const { width, height } = graphPrintSize(format);
  const { paper, ink, accent } = scene.palette;
  const fontFamily = scene.fontFamily || 'system-ui, sans-serif';
  const marks: GraphPrintMark[] = [];
  const trimmedCaption = caption.trim();
  const composition: GraphPrintComposition = { width, height, palette: scene.palette, fontFamily, caption: trimmedCaption, marks, anchors: [] };
  if (!scene.nodes.length) return composition;
  const margin = 46;
  const measureAt = (size: number) => (text: string) => measureText(text, `${size}px ${fontFamily}`);
  const captionMeasure = measureAt(19);
  const captionLines = trimmedCaption ? wrapGraphPrintText(trimmedCaption, width - 2 * margin - 24, captionMeasure) : [];
  const captionHeight = captionLines.length ? captionLines.length * 28 + 41 : 0;
  const viewBottom = height - captionHeight;
  const framing = frameGraphPrint(scene, width, viewBottom,
    previous?.width === width && previous.height === height ? previous : undefined);
  composition.framing = framing;
  const { scale, offsetX, offsetY } = framing;
  const project = ({ x, y }: EdgePoint) => ({ x: x * scale + offsetX, y: y * scale + offsetY });

  const edgePaths = scene.edges.map((edge, index) => [index, composePrintEdge(marks, edge, project)] as const);
  const occupy = createLabelPlacement(width, viewBottom);
  const captionObstacles: EdgeCaptionArea[] = [];
  const addCaptionObstacle = ({ x, y, width, height }: GraphPrintBounds) => captionObstacles.push({ left: x, top: y, right: x + width, bottom: y + height });
  const shapes = scene.nodes.map(node => {
    const raw = nodeBounds(node);
    const corner = project(raw);
    const rect = { ...corner, width: raw.width * scale, height: raw.height * scale };
    occupy({ x: rect.x - 4, y: rect.y - 4, width: rect.width + 8, height: rect.height + 8 }, true);
    addCaptionObstacle(rect);
    const center = project(node);
    const anchor: GraphPrintAnchor = { nodeId: node.id, label: node.label, ...center };
    composition.anchors.push(anchor);
    if (node.card) {
      marks.push({ kind: 'rect', ...rect, radius: Math.min(14, rect.height * .22), fill: node.color, fillOpacity: .16,
        stroke: { color: node.ring || node.color, width: 1.4, opacity: .55 } });
    } else {
      const radius = Math.max(1.6, node.radius * scale);
      if (node.hollow) {
        marks.push({ kind: 'circle', ...center, radius, stroke: { color: node.ring || node.color, width: Math.max(1.3, radius * .2) } },
          { kind: 'circle', ...center, radius: Math.max(1, radius * .28), fill: node.color });
      } else {
        marks.push({ kind: 'circle', ...center, radius, fill: node.color, stroke: node.ring ? { color: node.ring, width: 1.6 } : undefined });
      }
    }
    return { node, center, rect, anchor };
  });

  for (const { node, center, rect, anchor } of shapes) {
    if (!node.label) continue;
    const formula = formulas?.get(node.id);
    const formulaScale = formula ? Math.min(1, 260 / formula.width, (viewBottom - 52) / formula.height) : 1;
    const size = Math.min(18, Math.max(14, 12 + node.radius / 4));
    const measure = measureAt(size);
    const lines = formula ? [] : wrapGraphPrintText(node.label, 180, measure);
    const lineHeight = size * 1.28;
    const labelWidth = (formula ? formula.width * formulaScale : lines.reduce((max, line) => Math.max(max, measure(line)), 0)) + 10;
    const labelHeight = (formula ? formula.height * formulaScale : lines.length * lineHeight) + 5;
    const insideCard = node.card && labelWidth + 12 <= rect.width && labelHeight + 12 <= rect.height;
    const candidates = insideCard ? [{ x: center.x - labelWidth / 2, y: center.y - labelHeight / 2 }] : [
      { x: center.x - labelWidth / 2, y: rect.y + rect.height + 7 },
      { x: center.x - labelWidth / 2, y: rect.y - labelHeight - 7 },
      { x: rect.x + rect.width + 8, y: center.y - labelHeight / 2 },
      { x: rect.x - labelWidth - 8, y: center.y - labelHeight / 2 },
      { x: center.x - labelWidth / 2 + 42, y: rect.y + rect.height + 18 },
      { x: center.x - labelWidth / 2 - 42, y: rect.y + rect.height + 18 },
    ];
    let best: GraphPrintBounds | undefined, least = Infinity;
    for (const candidate of candidates) {
      const box = { x: Math.max(18, Math.min(width - labelWidth - 18, candidate.x)),
        y: Math.max(12, Math.min(viewBottom - labelHeight - 10, candidate.y)), width: labelWidth, height: labelHeight };
      const score = insideCard ? 0 : occupy(box);
      if (score >= least) continue;
      best = box;
      least = score;
      if (!score) break;
    }
    if (!best) continue;
    occupy(best, true);
    addCaptionObstacle(best);
    const nearestX = Math.max(best.x, Math.min(center.x, best.x + best.width));
    const nearestY = Math.max(best.y, Math.min(center.y, best.y + best.height));
    const dx = nearestX - center.x, dy = nearestY - center.y;
    const distance = Math.hypot(dx, dy);
    if (!insideCard) {
      anchor.titleBounds = best;
      if (distance > 12) {
        const bodyDistance = Math.min(rect.width / 2 / Math.max(.001, Math.abs(dx / distance)),
          rect.height / 2 / Math.max(.001, Math.abs(dy / distance)));
        if (distance - bodyDistance > 12) {
          marks.push({ kind: 'path', route: { kind: 'line',
            start: { x: center.x + dx * bodyDistance / distance, y: center.y + dy * bodyDistance / distance },
            end: { x: nearestX, y: nearestY } }, stroke: { color: ink, opacity: .32, width: .8 } });
        }
      }
      marks.push({ kind: 'rect', ...best, fill: paper });
    }
    if (formula) {
      marks.push({ kind: 'formula', label: node.label, dataUrl: formula.dataUrl,
        x: best.x + 5, y: best.y + 2, width: formula.width * formulaScale, height: formula.height * formulaScale });
    } else {
      marks.push({ kind: 'text', x: best.x + best.width / 2, y: best.y + 2,
        size, color: ink, align: 'center', lineHeight, lines: lines.map(text => ({ text, width: measure(text) })) });
    }
  }

  const measure = measureAt(12);
  const captions = createEdgeCaptionLayout(captionObstacles, edgePaths);
  const frame = { left: 12, top: 10, right: width - 12, bottom: viewBottom - 10 };
  for (const [index, edge] of scene.edges.entries()) {
    if (!edge.label) continue;
    const lines = wrapGraphPrintText(edge.label, 134, measure);
    const labelWidth = lines.reduce((max, line) => Math.max(max, measure(line)), 0) + 8;
    const labelHeight = 14 * lines.length;
    const length = Math.hypot(edge.route.end.x - edge.route.start.x, edge.route.end.y - edge.route.start.y) * scale;
    const placement = captions.place(index, labelWidth, labelHeight, length, progress => {
      const sample = samplePaintedEdge(edge.route, edge.clearance, progress);
      return { ...sample, point: project(sample.point) };
    }, false, { avoidStrokes: true, frame });
    if (!placement) continue;
    const { bounds, point } = placement;
    const rect = { x: bounds.left, y: bounds.top, width: labelWidth, height: labelHeight };
    marks.push({ kind: 'path', route: { kind: 'line', start: point, end: {
      x: Math.max(bounds.left, Math.min(bounds.right, point.x)), y: Math.max(bounds.top, Math.min(bounds.bottom, point.y)),
    } }, stroke: { color: edge.color, width: .75, opacity: .5 } });
    marks.push({ kind: 'rect', ...rect, fill: paper }, { kind: 'text', x: rect.x + rect.width / 2, y: rect.y,
      size: 12, color: ink, opacity: .8, align: 'center', lineHeight: 14, lines: lines.map(text => ({ text, width: measure(text) })) });
  }

  if (captionLines.length) {
    marks.push({ kind: 'rect', x: margin, y: viewBottom + 10, width: 26, height: 1.5, fill: accent },
      { kind: 'text', x: margin, y: viewBottom + 22, size: 19, color: ink, align: 'left', lineHeight: 28,
        lines: captionLines.map(text => ({ text, width: captionMeasure(text) })) });
  }
  return composition;
}

export function drawGraphPrint(ctx: CanvasRenderingContext2D, page: GraphPrintComposition,
  formulas?: ReadonlyMap<string, CanvasImageSource>) {
  ctx.save();
  ctx.clearRect(0, 0, page.width, page.height);
  ctx.fillStyle = page.palette.paper;
  ctx.fillRect(0, 0, page.width, page.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'top';
  const strokePath = (stroke: PrintStroke) => {
    ctx.strokeStyle = stroke.color;
    ctx.globalAlpha = stroke.opacity ?? 1;
    ctx.lineWidth = stroke.width;
    ctx.setLineDash(stroke.dash ?? []);
    ctx.lineDashOffset = stroke.dashOffset ?? 0;
    ctx.stroke();
  };
  for (const mark of page.marks) {
    ctx.globalAlpha = 1;
    if (mark.kind === 'formula') {
      const image = formulas?.get(mark.dataUrl);
      if (image) ctx.drawImage(image, mark.x, mark.y, mark.width, mark.height);
      continue;
    }
    if (mark.kind === 'text') {
      ctx.font = `${mark.size}px ${page.fontFamily}`;
      ctx.fillStyle = mark.color;
      ctx.textAlign = mark.align;
      ctx.globalAlpha = mark.opacity ?? 1;
      mark.lines.forEach(({ text }, index) => ctx.fillText(text, mark.x, mark.y + mark.lineHeight * index));
      continue;
    }
    ctx.beginPath();
    if (mark.kind === 'path') {
      const { route } = mark;
      if (mark.vertices?.length) {
        ctx.moveTo(mark.vertices[0].x, mark.vertices[0].y);
        for (const { x, y } of mark.vertices.slice(1)) ctx.lineTo(x, y);
      } else {
        ctx.moveTo(route.start.x, route.start.y);
        if (route.kind === 'cubic') ctx.bezierCurveTo(route.control1.x, route.control1.y, route.control2.x, route.control2.y, route.end.x, route.end.y);
        else if (route.kind === 'quadratic') ctx.quadraticCurveTo(route.control.x, route.control.y, route.end.x, route.end.y);
        else ctx.lineTo(route.end.x, route.end.y);
      }
      strokePath(mark.stroke);
      continue;
    }
    if (mark.kind === 'arrow') {
      const [tip, a, b] = mark.points;
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.closePath();
      ctx.fillStyle = mark.color;
      ctx.globalAlpha = .76;
      ctx.fill();
      continue;
    }
    if (mark.kind === 'circle') ctx.arc(mark.x, mark.y, mark.radius, 0, 2 * Math.PI);
    else if (mark.radius) ctx.roundRect(mark.x, mark.y, mark.width, mark.height, mark.radius);
    else ctx.rect(mark.x, mark.y, mark.width, mark.height);
    if (mark.fill) {
      ctx.fillStyle = mark.fill;
      ctx.globalAlpha = mark.fillOpacity ?? 1;
      ctx.fill();
    }
    if (mark.stroke) strokePath(mark.stroke);
  }
  ctx.restore();
}
