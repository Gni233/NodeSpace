/** Identity of an operation's graph destination, independent of UI focus. */
export interface PaneGraphIdentity {
  readonly pane: object;
  readonly adapter: object;
  readonly runtime: object;
  readonly graph: object;
  readonly load: symbol | undefined;
  readonly focused?: boolean;
}

/** Identity of a projected/rendered view, potentially narrower than its graph. */
export interface PaneViewIdentity extends PaneGraphIdentity {
  readonly layers: object;
  readonly scopedGraph: object;
  readonly mode: string;
}

export interface PaneLeaseOptions {
  /** Background operations may still target their original pane by default. */
  readonly requireFocus?: boolean;
}

export interface PaneLease<T extends PaneGraphIdentity> {
  /** Call with the live identity, or null/undefined when the pane no longer exists. */
  isCurrent(current: T | null | undefined): boolean;
}

function sameGraph(captured: PaneGraphIdentity, current: PaneGraphIdentity): boolean {
  return captured.pane === current.pane
    && captured.adapter === current.adapter
    && captured.runtime === current.runtime
    && captured.graph === current.graph
    && captured.load === current.load;
}

function createLease<T extends PaneGraphIdentity>(
  identity: T,
  options: PaneLeaseOptions,
  matches: (captured: T, current: T) => boolean,
): PaneLease<T> {
  // Copy the identity tuple, not the graph/view objects it refers to. A caller
  // may reuse a mutable identity object without changing the captured lease.
  const captured = { ...identity };
  const requireFocus = options.requireFocus === true;
  return {
    isCurrent(current) {
      return current != null && (!requireFocus || current.focused === true)
        && matches(captured, current);
    },
  };
}

export function captureGraphLease(identity: PaneGraphIdentity, options: PaneLeaseOptions = {}): PaneLease<PaneGraphIdentity> {
  return createLease(identity, options, sameGraph);
}

export function captureViewLease(identity: PaneViewIdentity, options: PaneLeaseOptions = {}): PaneLease<PaneViewIdentity> {
  return createLease(identity, options, (captured, current) => sameGraph(captured, current)
    && captured.layers === current.layers
    && captured.scopedGraph === current.scopedGraph
    && captured.mode === current.mode);
}
