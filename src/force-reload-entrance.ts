type Point = { x: number; y: number };
type EntranceNode = Point & { id: string; fixed?: boolean; _dying?: number };
type SimulationEntranceNode = EntranceNode & { fx: number | null; fy: number | null; _isNew?: boolean };

interface ForceReloadEntrance {
  simulation: object;
  simulationNodes: SimulationEntranceNode[];
  movingNodes: SimulationEntranceNode[];
  targets: Map<string, Point>;
  isCurrent: () => boolean;
  cancelNode: (id: string) => void;
  targetFor: (node: EntranceNode, draggedId: string | null) => Point | null;
  finish: () => boolean;
}

interface ForceReloadEntranceOptions {
  nodes: readonly EntranceNode[];
  origin: Point;
  draggedId: string | null;
  previous?: ForceReloadEntrance;
}

const activeEntrances = new WeakMap<object, ForceReloadEntrance>();

export function currentForceReloadEntrance(simulation: object | null | undefined): ForceReloadEntrance | undefined {
  return simulation ? activeEntrances.get(simulation) : undefined;
}

function positionInRevision(node: Point, fallback: Point): Point {
  return {
    x: Number.isFinite(node.x) ? node.x : fallback.x,
    y: Number.isFinite(node.y) ? node.y : fallback.y,
  };
}

const heldByUser = (node: EntranceNode, draggedId: string | null) => node.fixed || node._dying || node.id === draggedId;

/** The current disk revision owns the final coordinates. The force simulation owns the entrance. */
export function prepareForceReloadEntrance(
  simulation: object,
  addedNodes: readonly EntranceNode[],
  { nodes, origin, draggedId, previous }: ForceReloadEntranceOptions,
): ForceReloadEntrance {
  const targets = new Map<string, Point>();
  const simulationNodes = addedNodes.map(node => {
    const target = positionInRevision(node, origin);
    const start = node.fixed ? target : origin;
    if (!node.fixed) targets.set(node.id, target);
    return { ...node, _isNew: true, x: start.x, y: start.y, fx: start.x, fy: start.y };
  });
  const movingNodes: SimulationEntranceNode[] = simulationNodes.filter(node => targets.has(node.id));

  const preceding = currentForceReloadEntrance(simulation) ?? (previous?.simulation === simulation ? previous : undefined);
  if (preceding?.targets.size) {
    const revisedNodes = new Map(nodes.map(node => [node.id, node]));
    for (const moving of preceding.movingNodes) {
      const node = revisedNodes.get(moving.id);
      const oldTarget = preceding.targets.get(moving.id);
      if (!node || !oldTarget || heldByUser(moving, draggedId)) continue;
      const target = positionInRevision(node, oldTarget);
      const start = node.fixed ? target : positionInRevision(moving, target);
      Object.assign(moving, node, { x: start.x, y: start.y, fx: start.x, fy: start.y });
      if (!node.fixed && (start.x !== target.x || start.y !== target.y)) {
        targets.set(node.id, target);
        movingNodes.push(moving);
      }
    }
  }

  const entrance: ForceReloadEntrance = {
    simulation,
    simulationNodes,
    movingNodes,
    targets,
    isCurrent: () => currentForceReloadEntrance(simulation) === entrance,
    cancelNode: id => { if (entrance.isCurrent()) targets.delete(id); },
    targetFor: (node, activeDrag) => {
      if (!entrance.isCurrent()) return null;
      if (heldByUser(node, activeDrag)) targets.delete(node.id);
      return targets.get(node.id) ?? null;
    },
    finish: () => entrance.isCurrent() && activeEntrances.delete(simulation),
  };
  if (movingNodes.length) activeEntrances.set(simulation, entrance);
  else activeEntrances.delete(simulation);
  return entrance;
}
