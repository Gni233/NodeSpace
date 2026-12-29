/** The resolver owns any provisional resources until it returns a prepared edit.
 * A ready edit has already passed its domain validation (Vault, space or media).
 */
export type ReferenceEditPreparation =
  | { status: 'ready'; apply: () => void; discard?: () => void | Promise<void> }
  | { status: 'cancelled' | 'missing' | 'incompatible' };

export type ReferenceEditOutcome =
  | 'committed' | 'cancelled' | 'missing' | 'incompatible' | 'stale' | 'closed';

/** A single confirmed reference change. The caller supplies its composed lease
 * (workspace/pane identity and current source pointer); this module owns no UI state.
 * Persistence and rendering follow a committed model change, not the preparation.
 */
export function createReferenceEditSession(options: {
  isCurrent: () => boolean;
  beforeApply: () => void;
  /** Synchronous committed-change notification (e.g. mark dirty and queue save).
   * Runs before any Promise continuation can enter another workspace. */
  afterApply?: () => void;
}) {
  let consumed = false;
  return {
    async run(prepare: () => ReferenceEditPreparation | Promise<ReferenceEditPreparation>): Promise<ReferenceEditOutcome> {
      if (consumed) return 'closed';
      consumed = true;
      if (!options.isCurrent()) return 'stale';

      const result = prepare();
      // A synchronous prepared plan stays in the same event turn as validation.
      const prepared = 'status' in result ? result : await result;
      if (prepared.status !== 'ready') return prepared.status;

      // Once apply has started, the prepared resource may already be referenced.
      // Never release it on an unexpected apply exception. Prepared apply routines
      // must be synchronous, validated model changes; arbitrary failing mutators
      // are not rolled back here, and an exception propagates to the caller.
      let applyStarted = false;
      try {
        if (!options.isCurrent()) return 'stale';
        options.beforeApply();
        applyStarted = true;
        prepared.apply();
        options.afterApply?.();
        return 'committed';
      } finally {
        if (!applyStarted) await prepared.discard?.();
      }
    },
  };
}
