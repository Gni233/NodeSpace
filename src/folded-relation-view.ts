import { Container } from 'pixi.js';
import type { GraphData } from './data/storage';
import type { FoldedRelationPath } from './graph-visibility';
import type { PixiLayers } from './pixi-app';
import { getNodeVisualRadius, updateEdges } from './pixi-edges';
import { applyNodeVisual, cancelSpriteAnimations, createNodeSprite, type NodeSprite } from './pixi-nodes';

interface PreviewStyle {
  semantic: boolean;
  dark: boolean;
  labelColor: string;
  fontFamily: string;
  labelSize: number;
  accent: number;
  secondaryAccent: number;
  paper: number;
  edgeColors?: Parameters<typeof updateEdges>[3]['semanticColors'];
  color: (node: GraphData['nodes'][number]) => string;
  label: (node: GraphData['nodes'][number]) => string;
  fixedHollow: boolean;
}

const present = new WeakMap<PixiLayers, {
  root: Container; edges: Container; nodes: Container; sprites: Map<string, NodeSprite>;
  path?: FoldedRelationPath; frame?: number;
}>();

export function hideFoldedRelationView(layers: PixiLayers) {
  const state = present.get(layers);
  if (!state) return;
  present.delete(layers);
  if (state.frame !== undefined) cancelAnimationFrame(state.frame);
  for (const sprite of state.sprites.values()) cancelSpriteAnimations(sprite);
  if (!state.root.destroyed) state.root.destroy({ children: true });
}

export function renderFoldedRelationView(layers: PixiLayers, graph: GraphData, path: FoldedRelationPath,
  nodes: GraphData['nodes'], style: PreviewStyle) {
  let state = present.get(layers);
  if (!state || state.path !== path) {
    hideFoldedRelationView(layers);
    const root = new Container({ label: 'folded-relation-preview', eventMode: 'none', interactiveChildren: false });
    const edges = new Container({ label: 'revealed-edges' });
    const projected = new Container({ label: 'revealed-nodes' });
    root.addChild(edges, projected);
    layers.viewport.addChild(root);
    const overlay = { root, edges, nodes: projected, sprites: new Map<string, NodeSprite>(), path, frame: undefined as number | undefined };
    present.set(layers, state = overlay);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const started = performance.now();
      root.alpha = .35;
      const fade = (now: number) => {
        if (root.destroyed) return;
        root.alpha = Math.min(1, .35 + (now - started) / 175);
        layers.app.render();
        overlay.frame = root.alpha < 1 ? requestAnimationFrame(fade) : undefined;
      };
      overlay.frame = requestAnimationFrame(fade);
    }
  }

  const ink = parseInt(style.labelColor.slice(1), 16);
  for (const node of nodes) {
    if (!path.revealedIds.has(node.id)) continue;
    const radius = getNodeVisualRadius(node), color = parseInt(style.color(node).slice(1), 16);
    let sprite = state.sprites.get(node.id);
    if (!sprite) {
      sprite = createNodeSprite(node.id, style.label(node), node.x, node.y, radius, color, ink, style.labelSize);
      state.sprites.set(node.id, sprite);
      state.nodes.addChild(sprite.container);
    }
    sprite.container.position.set(node.x, node.y);
    applyNodeVisual(sprite, color, ink, style.labelSize, {
      fontFamily: style.fontFamily, selected: false, edgeEndpoint: node.id === path.focusId, inFocus: true,
      boxSelected: false, searchMatch: false, fixed: !!node.fixed, fixedHollow: style.fixedHollow, animateFixed: false,
      collapsed: false, isNew: false, dying: false, collapsing: null, expanding: null,
      accentColor: style.accent, accentAltColor: style.secondaryAccent, surfaceColor: style.paper,
      semanticCard: style.semantic ? node._semanticCard : undefined, semanticZoom: layers.viewport.scale.x,
    });
  }
  updateEdges(state.edges, { ...graph, edges: path.edges }, nodes, {
    hiddenNodes: new Set(), alpha: .42,
    selectedEdgeIndex: path.edges.length - 1,
    semanticMode: style.semantic, semanticZoom: layers.viewport.scale.x, darkTheme: style.dark,
    labelColor: style.labelColor, fontFamily: style.fontFamily, semanticColors: style.edgeColors,
  });
}
