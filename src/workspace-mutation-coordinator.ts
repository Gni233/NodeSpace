/** Coordinates workspace-bound file mutations, independently of renderer save queues. */
export interface WorkspaceMutationState<A> {
  readonly adapter: A;
  readonly scope: string | null;
  readonly paused: boolean;
}

export interface WorkspaceMutationLease<A> {
  readonly adapter: A;
  readonly scope: string | null;
  /** False after release, a scope change, or a paused workspace. */
  isCurrent(): boolean;
}

export class WorkspaceMutationCoordinator<A> {
  private operationCount = 0;
  private switchActive = false;
  private epoch = 0;

  private readonly readState: () => WorkspaceMutationState<A>;
  constructor(readState: () => WorkspaceMutationState<A>) { this.readState = readState; }
  get pending(): number { return this.operationCount; }
  get switching(): boolean { return this.switchActive; }

  async run<T>(work: (lease: WorkspaceMutationLease<A>) => Promise<T>): Promise<T> {
    const { adapter, scope, paused } = this.readState();
    if (this.switchActive || paused) throw new Error('资料库正在切换，请稍后重试');
    const epoch = this.epoch;
    this.operationCount++;
    let active = true;
    let invalidated = false;
    const lease: WorkspaceMutationLease<A> = {
      adapter,
      scope,
      isCurrent: () => {
        if (!active || invalidated || epoch !== this.epoch || this.switchActive) return false;
        const state = this.readState();
        invalidated = state.paused || state.adapter !== adapter || state.scope !== scope;
        return !invalidated;
      },
    };
    try { return await work(lease); }
    finally {
      active = false;
      this.operationCount--;
    }
  }

  /** Reserve a switch before opening a picker; the caller may still drain queued saves. */
  tryBeginSwitch(): (() => void) | null {
    if (this.switchActive || this.operationCount || this.readState().paused) return null;
    this.switchActive = true;
    const epoch = ++this.epoch;
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      if (this.epoch === epoch) this.switchActive = false;
    };
  }
}
