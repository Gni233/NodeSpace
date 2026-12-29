import { Application, Container, Graphics, Rectangle, Texture } from 'pixi.js';
import type { MagnifierCaptureRegion } from './canvas-magnifier';
import { Viewport } from 'pixi-viewport';

export interface PixiLayers {
  app: Application;
  viewport: Viewport;
  gridLayer: Container;
  semanticLayer: Container;
  groupLayer: Container;
  /** Structure boundary overlays; independent from group redraw/clearing. */
  structureLayer: Container;
  edgeLayer: Container;
  blobLayer: Container;
  nodeLayer: Container;
  labelLayer: Container;
  cardLayer: Container;
  /** Renders only the requested screen-space patch for the temporary lens. */
  captureMagnifierRegion: (region: MagnifierCaptureRegion) => CanvasImageSource;
  onContextRestored?: (() => void) | null;
  /** Reusable Graphics cache for blob/glow effects to avoid per-frame allocation */
  blobLayerGfx?: Graphics | null;
  /** Reusable Graphics cache for grid rendering */
  gridLayerGfx?: Graphics | null;
}

export function clearBlobLayer(layers: Pick<PixiLayers, 'blobLayer' | 'blobLayerGfx'>): void {
  for (const child of layers.blobLayer.children.slice()) child.destroy({ children: true });
  layers.blobLayer.removeChildren();
  layers.blobLayerGfx = null;
  layers.blobLayer.visible = false;
}

/** Shared white falloff, tinted and sized independently for each node. */
export function createNodeGlowTexture(): Texture {
  const canvas = document.createElement('canvas');
  const center = 64;
  canvas.width = canvas.height = center * 2;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center - 2);
  const stops = [[0, 1], [.25, .96], [.43, .76], [.6, .46], [.75, .18], [.89, .03], [1, 0]];
  for (const [offset, alpha] of stops) gradient.addColorStop(offset, `rgba(255, 255, 255, ${alpha})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return Texture.from(canvas);
}

export async function createPixiApp(container: HTMLElement): Promise<PixiLayers> {
  const app = new Application();

  const dpr = Math.max(1, window.devicePixelRatio || 1);
  await app.init({
    preference: 'webgl',
    // NodeSpace renders on graph/view changes. Keeping the application ticker
    // alive while an automatic layout is idle wastes GPU time without changing
    // the framebuffer.
    autoStart: false,
    resizeTo: container,
    resolution: dpr,
    autoDensity: true,
    antialias: true,
    backgroundAlpha: 0,
    hello: false,
  });

  container.appendChild(app.canvas);

  // pixi-viewport: zoom/pan/drag/wheel
  // 用容器实际尺寸；布局前 clientWidth 可能为 0，用 window 尺寸兜底
  const cw = container.clientWidth || window.innerWidth / 2;
  const ch = container.clientHeight || window.innerHeight;
  const viewport = new Viewport({
    screenWidth: cw,
    screenHeight: ch,
    worldWidth: 3000,
    worldHeight: 2000,
    events: app.renderer.events,
  });

  viewport
    .drag({ clampWheel: false })
    .wheel()
    .pinch()
    .decelerate()
    .clampZoom({ minScale: 0.1, maxScale: 4 });

  app.stage.addChild(viewport);

  // 原点(0,0)居容器正中央
  viewport.position.set(cw / 2, ch / 2);

  // 图层（从后到前）
  const gridLayer = new Container({ label: 'grid' });
  const semanticLayer = new Container({ label: 'semantic-regions' });
  const groupLayer = new Container({ label: 'groups' });
  // Kept outside groupLayer so updateGroups may clear its own children safely.
  const structureLayer = new Container({ label: 'structure-boundaries' });
  const edgeLayer = new Container({ label: 'edges' });
  const blobLayer = new Container({ label: 'blobs' });
  // Rebuilding the visible node list must not also rebuild the edge buffers.
  const nodeLayer = new Container({ label: 'nodes', isRenderGroup: true });
  const labelLayer = new Container({ label: 'labels' });

  viewport.addChild(gridLayer);
  viewport.addChild(semanticLayer);
  viewport.addChild(groupLayer);
  viewport.addChild(structureLayer);
  viewport.addChild(edgeLayer);
  viewport.addChild(blobLayer);
  viewport.addChild(nodeLayer);
  viewport.addChild(labelLayer);

  // 卡片层：屏幕空间（不在 viewport 内），缩放时卡片边界保持不变
  const cardLayer = new Container({ label: 'cards' });
  app.stage.addChild(cardLayer);

  // WebGL context loss recovery
  let contextLost = false;
  const captureMagnifierRegion = (region: MagnifierCaptureRegion): CanvasImageSource =>
    app.renderer.extract.canvas({
      target: app.stage,
      frame: new Rectangle(region.x, region.y, region.width, region.height),
      resolution: region.resolution,
      antialias: true,
    }) as CanvasImageSource;
  const result: PixiLayers = { app, viewport, gridLayer, semanticLayer, groupLayer, structureLayer, edgeLayer, blobLayer, nodeLayer, labelLayer, cardLayer, captureMagnifierRegion };
  app.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });
  app.canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    result.onContextRestored?.();
  });

  return result;
}
