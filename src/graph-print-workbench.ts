import { graphPrintSvg } from './graph-print-export';
import { graphPrintBodyRadius, graphPrintNodeBodies, graphPrintPointKey } from './graph-print-targets';
import type { SavedGraphPrint } from './graph-print-store';
import type { WorkbenchCoverAnchor, WorkbenchPrintCover } from './workbench-gallery';

export type GraphPrintOpening = 'saved' | 'current' | 'full' | { nodeId: string };
export type GraphPrintOpeningResult = 'opened' | 'missing' | 'hidden' | 'unavailable';

export function buildWorkbenchPrintCover(page: SavedGraphPrint, focusedNodeId?: string): WorkbenchPrintCover {
  const { composition } = page;
  const { paper, ink, accent } = composition.palette;
  const bodies = graphPrintNodeBodies(composition);
  const anchors = composition.anchors;
  const motionLimit = 80;
  const tracked = focusedNodeId !== undefined ? anchors.filter(anchor => anchor.nodeId === focusedNodeId)
    : anchors.length <= motionLimit ? anchors : Array.from({ length: motionLimit },
      (_, index) => anchors[Math.floor(index * (anchors.length - 1) / (motionLimit - 1))]);
  const dots = tracked.map(({ nodeId, x, y }) => {
    const body = bodies.get(graphPrintPointKey(x, y));
    return { nodeId, x, y, radius: body ? graphPrintBodyRadius(body) : 4, color: body?.stroke?.color ?? body?.fill ?? accent };
  });
  return {
    id: page.id,
    svg: graphPrintSvg(composition, dots),
    palette: { background: paper, ink, accent, edge: ink, levels: [] },
    motion: {
      points: dots.map(({ nodeId, x, y }) => ({ id: nodeId, x, y, level: 4 })),
      links: [], nodeCount: anchors.length, edgeCount: page.edgeCount,
    },
  };
}

export function workbenchPrintAnchor(print: WorkbenchPrintCover, rect: DOMRectReadOnly): WorkbenchCoverAnchor {
  const artwork = document.createElement('div');
  artwork.className = 'ns-home-cover-visual';
  artwork.innerHTML = print.svg;
  return { rect, artwork, cover: print.motion, palette: print.palette };
}
