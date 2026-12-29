import { segmentRectangleSpan, type EdgeCaptionArea, type EdgeCaptionPoint } from '../edge-caption';

type Endpoint = string | { id: string };
type BoxEdge = { source: Endpoint; target: Endpoint; _structureMembership?: boolean; _dyingAt?: number };
type BoxNode = EdgeCaptionPoint & { id: string };

interface BoxEdgeGeometry<Edge, Node> {
  /** When available, the renderer owns which edges and routes can be hit. */
  renderedRoute?: (edge: Edge) => readonly EdgeCaptionPoint[] | undefined;
  routePoints?: (edge: Edge, source: Node, target: Node) => readonly EdgeCaptionPoint[] | undefined;
  hiddenEdges?: ReadonlySet<object>;
}

const endpointId = (endpoint: Endpoint) => typeof endpoint === 'string' ? endpoint : endpoint?.id;

function routeIntersectsBox(box: EdgeCaptionArea, route: readonly EdgeCaptionPoint[]): boolean {
  for (let index = 1; index < route.length; index++) {
    const start = route[index - 1], end = route[index];
    if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) continue;
    if ((start.x < box.left && end.x < box.left) || (start.x > box.right && end.x > box.right)
      || (start.y < box.top && end.y < box.top) || (start.y > box.bottom && end.y > box.bottom)) continue;
    if (segmentRectangleSpan(box, start, end)) return true;
  }
  return false;
}

export function findBoxEdges<Edge extends BoxEdge, Node extends BoxNode>(
  box: EdgeCaptionArea, edges: readonly Edge[], nodes: readonly Node[], geometry: BoxEdgeGeometry<Edge, Node>,
): { edge: Edge; idx: number }[] {
  const { renderedRoute, routePoints, hiddenEdges } = geometry;
  const endpoints = new Map<string, Node>();
  if (!renderedRoute) for (const node of nodes) {
    if (!endpoints.has(node.id)) endpoints.set(node.id, node);
  }
  const selected: { edge: Edge; idx: number }[] = [];
  edges.forEach((edge, idx) => {
    if (!edge || edge._dyingAt != null || edge._structureMembership || hiddenEdges?.has(edge)) return;
    let route = renderedRoute?.(edge);
    if (!renderedRoute) {
      const source = endpoints.get(endpointId(edge.source)), target = endpoints.get(endpointId(edge.target));
      if (source && target) route = routePoints?.(edge, source, target) ?? [source, target];
    }
    if (route && routeIntersectsBox(box, route)) selected.push({ edge, idx });
  });
  return selected;
}
