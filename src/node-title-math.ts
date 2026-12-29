import { Rectangle } from 'pixi.js';
import './node-title-math.css';
import { findMarkdownMath, renderMarkdownMath } from './markdown-math';
import { renderedNodeTitleCaret, type NodeTitlePointer } from './node-title-caret';
import { NODE_TITLE_VISIBLE_ALPHA, nodeTitleFontSize, semanticTitleFontSize } from './node-radius';
import type { SemanticCardForm, SemanticFormulaTitleMetrics } from './layouts/semantic';
import type { PixiLayers } from './pixi-app';
import type { NodeSprite } from './pixi-nodes';

const escapeText = (value: string) => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]!);

function buildFormulaTitle(source: string) {
  const ranges: Array<{ from: number; to: number }> = [];
  let start = 0;
  let html = '';
  for (const formula of findMarkdownMath(source)) {
    let rendered: string;
    try {
      rendered = renderMarkdownMath(formula.formula, false, true);
    } catch {
      // Keep unfinished or unsupported TeX in the surrounding title text.
      continue;
    }
    html += escapeText(source.slice(start, formula.from)) + rendered;
    ranges.push({ from: formula.from, to: formula.to });
    start = formula.to;
  }
  if (start > 0) return { html: html + escapeText(source.slice(start)), ranges };
}

type TitleAlign = 'left' | 'center';

const formulaMarkup = new Map<string, ReturnType<typeof buildFormulaTitle>>();
const formulaMeasurements = new Map<string, SemanticFormulaTitleMetrics>();
let measurementElement: HTMLSpanElement | undefined;

function remember<K, V>(cache: Map<K, V>, key: K, value: V): V {
  if (cache.size >= 512) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}

function getFormulaMarkup(source: string) {
  return formulaMarkup.has(source) ? formulaMarkup.get(source) : remember(formulaMarkup, source, buildFormulaTitle(source));
}

export function nodeTitleMathHtml(source: string): string | undefined {
  return getFormulaMarkup(source)?.html;
}

export function nodeTitleCaretIn(element: HTMLElement, source: string, point: NodeTitlePointer) {
  return renderedNodeTitleCaret(element, source, point, element.childElementCount ? getFormulaMarkup(source)?.ranges : undefined);
}

function styleTitle(element: HTMLSpanElement, family: string, size: number, weight: string, align: TitleAlign, wrapWidth?: number) {
  element.style.fontFamily = family;
  element.style.fontSize = `${size}px`;
  element.style.fontWeight = weight;
  element.style.textAlign = align;
  element.style.maxWidth = wrapWidth ? `${wrapWidth}px` : '';
  element.classList.toggle('ns-formula-wrap', wrapWidth !== undefined);
}

export function measureSemanticFormulaTitle(source: string, family: string, radius: number, form: SemanticCardForm): SemanticFormulaTitleMetrics | undefined {
  if (!source.includes('$')) return;
  const html = nodeTitleMathHtml(source);
  if (!html) return;
  const size = semanticTitleFontSize(nodeTitleFontSize(radius), form);
  const key = JSON.stringify([source, family, size, form]);
  const previous = formulaMeasurements.get(key);
  if (previous) return previous;
  if (!measurementElement) {
    const host = document.createElement('div');
    host.className = 'ns-formula-measure-host';
    host.setAttribute('aria-hidden', 'true');
    measurementElement = document.createElement('span');
    measurementElement.className = 'ns-formula-measure';
    host.append(measurementElement);
    document.body.append(host);
  }
  const wrapWidth = form === 'node' ? 204 : 268;
  const element = measurementElement;
  styleTitle(element, family, size, form === 'card' ? '600' : '400', form === 'card' ? 'left' : 'center', wrapWidth);
  element.innerHTML = html;
  const width = element.offsetWidth, height = element.offsetHeight;
  if (!width || !height) return;
  // A single unbreakable equation can be wider than the text measure.
  const scale = Math.min(1, wrapWidth / width);
  return remember(formulaMeasurements, key, { width: Math.ceil(width * scale), height: Math.ceil(height * scale), wrapWidth });
}

export function clearFormulaTitleMeasurements() {
  formulaMeasurements.clear();
}

interface FormulaTitle {
  element: HTMLSpanElement;
  html: string;
  appearance: string;
  originalBoundsArea: Rectangle;
  maxWidth: number;
  maxHeight: number;
  width: number;
  height: number;
}

export interface NodeTitleMathSnapshot {
  element: HTMLSpanElement;
  maxWidth: number;
  maxHeight: number;
}

const parsed = new WeakMap<NodeSprite, { source: string; markup: ReturnType<typeof buildFormulaTitle> }>();
const views = new WeakMap<PixiLayers, ReturnType<typeof createFormulaTitles>>();

function createFormulaTitles(layers: PixiLayers) {
  const { app, viewport, labelLayer } = layers;
  const canvas = app.canvas;
  const overlay = document.createElement('div');
  overlay.className = 'ns-formula-titles';
  overlay.setAttribute('aria-hidden', 'true');
  canvas.after(overlay);

  const entries = new Map<NodeSprite, FormulaTitle>();
  const sizes = new ResizeObserver(() => {
    for (const [sprite, title] of entries) measure(sprite, title);
    positionTitles();
  });

  function measure(sprite: NodeSprite, title: FormulaTitle) {
    if (sprite.label.destroyed) return;
    const { label } = sprite;
    const { anchor } = label;
    const width = title.element.offsetWidth || title.width;
    const height = title.element.offsetHeight || title.height;
    if (!width || !height) return;
    title.width = width;
    title.height = height;
    const scale = Math.min(1, title.maxWidth / width, title.maxHeight / height);
    const bounds = { x: -anchor.x * width * scale, y: -anchor.y * height * scale, width: width * scale,
      height: height * scale, scale };
    sprite.formulaTitleBounds = bounds;
    // Container bounds also drive selection reveal. Exclude the hidden TeX source.
    label.boundsArea = new Rectangle(bounds.x, bounds.y, bounds.width, bounds.height);
    label.renderable = false;
  }

  function remove(sprite: NodeSprite) {
    const title = entries.get(sprite);
    if (!title) return;
    entries.delete(sprite);
    sizes.unobserve(title.element);
    title.element.remove();
    sprite.formulaTitleBounds = undefined;
    if (!sprite.label.destroyed) {
      sprite.label.boundsArea = title.originalBoundsArea;
      if (!sprite.titleEditing && !sprite.titleExpanded) sprite.label.renderable = true;
    }
  }

  function positionTitles() {
    if (!entries.size) return;
    const { offsetLeft, offsetTop } = canvas;
    const sx = canvas.clientWidth / (viewport.screenWidth || 1), sy = canvas.clientHeight / (viewport.screenHeight || 1);
    for (const [sprite, title] of entries) {
      const { container, label, formulaTitleBounds: bounds } = sprite;
      if (container.destroyed || !container.parent || label.destroyed) { remove(sprite); continue; }
      const alpha = container.alpha * label.alpha;
      const visible = bounds && !sprite.titleEditing && !sprite.titleExpanded && container.visible
        && !container.culled && label.visible && alpha > NODE_TITLE_VISIBLE_ALPHA && sx && sy;
      // A compact split can hide the owning pane independently of the sprite.
      title.element.style.visibility = visible ? 'inherit' : 'hidden';
      if (!visible || !bounds) continue;
      const x = (container.x + (label.x + bounds.x * label.scale.x) * container.scale.x) * viewport.scale.x + viewport.x;
      const y = (container.y + (label.y + bounds.y * label.scale.y) * container.scale.y) * viewport.scale.y + viewport.y;
      const kx = bounds.scale * label.scale.x * container.scale.x * viewport.scale.x * sx;
      const ky = bounds.scale * label.scale.y * container.scale.y * viewport.scale.y * sy;
      title.element.style.transform = `translate(${offsetLeft + x * sx}px, ${offsetTop + y * sy}px) scale(${kx}, ${ky})`;
      title.element.style.opacity = String(alpha);
    }
  }

  labelLayer.onRender = positionTitles;
  labelLayer.once('destroyed', () => { sizes.disconnect(); overlay.remove(); entries.clear(); });

  function update(sprite: NodeSprite, html: string, color: string, formula?: SemanticFormulaTitleMetrics) {
    const { style, anchor } = sprite.label;
    let title = entries.get(sprite);
    if (!title) {
      const element = document.createElement('span');
      element.className = 'ns-formula-title';
      title = { element, html: '', appearance: '', originalBoundsArea: sprite.label.boundsArea,
        maxWidth: Infinity, maxHeight: Infinity, width: 0, height: 0 };
      entries.set(sprite, title);
      overlay.append(element);
      sizes.observe(element);
    }
    const maxWidth = formula?.wrapWidth ?? (style.wordWrap ? Math.max(20, style.wordWrapWidth)
      : Math.max(20, (sprite.compactCardSize?.width ?? Infinity) - 10));
    const maxHeight = style.wordWrap && !formula ? Math.max(style.lineHeight, style.fontSize * 1.55) : Infinity;
    const align = style.align === 'center' ? 'center' : 'left';
    const weight = formula && sprite.compactCardSize ? '400' : style.fontWeight;
    const key = JSON.stringify([style.fontFamily, style.fontSize, weight, color, align, maxWidth, maxHeight, anchor.x, anchor.y, formula?.wrapWidth]);
    if (title.appearance === key && title.html === html) return;
    title.appearance = key;
    title.maxWidth = maxWidth;
    title.maxHeight = maxHeight;
    const element = title.element;
    if (title.html !== html) { element.innerHTML = html; title.html = html; }
    styleTitle(element, String(style.fontFamily), style.fontSize, weight, align, formula?.wrapWidth);
    element.style.color = color;
    measure(sprite, title);
  }

  function snapshot(sprite: NodeSprite): NodeTitleMathSnapshot | undefined {
    const title = entries.get(sprite);
    if (!title) return;
    const element = title.element.cloneNode(true) as HTMLSpanElement;
    element.classList.replace('ns-formula-title', 'ns-formula-measure');
    element.style.removeProperty('transform');
    element.style.removeProperty('visibility');
    element.style.removeProperty('opacity');
    return { element, maxWidth: title.maxWidth, maxHeight: title.maxHeight };
  }

  function caretAt(sprite: NodeSprite, source: string, point: NodeTitlePointer) {
    const title = entries.get(sprite);
    const value = parsed.get(sprite);
    if (!title || value?.source !== source || !value.markup || title.element.style.visibility === 'hidden') return;
    return renderedNodeTitleCaret(title.element, source, point, value.markup.ranges);
  }

  return { update, remove, snapshot, caretAt };
}

export function nodeTitleMathCaretAt(layers: PixiLayers, sprite: NodeSprite, source: string, point: NodeTitlePointer) {
  return views.get(layers)?.caretAt(sprite, source, point);
}

export function snapshotNodeTitleMath(layers: PixiLayers, sprite: NodeSprite) {
  return views.get(layers)?.snapshot(sprite);
}

export function syncNodeTitleMath(layers: PixiLayers, sprite: NodeSprite, source: string, color: string, formula?: SemanticFormulaTitleMetrics) {
  if (!source.includes('$')) { views.get(layers)?.remove(sprite); return; }
  let value = parsed.get(sprite);
  if (value?.source !== source) {
    value = { source, markup: getFormulaMarkup(source) };
    parsed.set(sprite, value);
  }
  if (!value.markup) { views.get(layers)?.remove(sprite); return; }
  let view = views.get(layers);
  if (!view) { view = createFormulaTitles(layers); views.set(layers, view); }
  view.update(sprite, value.markup.html, color, formula);
}
