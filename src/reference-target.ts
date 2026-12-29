interface ReferenceLocator {
  block?: string;
  headingPath?: string;
  heading?: string;
  line?: number;
}

type ReferenceTarget<T> =
  | { status: 'found'; target: T }
  | { status: 'missing' | 'ambiguous' };

/** Resolve the strongest supplied locator across the whole graph before moving the viewport.
 * A stale line or a weaker title must not redirect a specific block/path reference.
 */
export function resolveReferenceTarget<T extends { sourceRef?: ReferenceLocator }>(
  nodes: readonly T[], reference: ReferenceLocator,
): ReferenceTarget<T> {
  const select = (predicate: (source: ReferenceLocator) => boolean): ReferenceTarget<T> => {
    const matches = nodes.filter(node => node.sourceRef && predicate(node.sourceRef));
    if (matches.length === 1) return { status: 'found', target: matches[0] };
    return { status: matches.length ? 'ambiguous' : 'missing' };
  };

  if (reference.block) return select(source => source.block === reference.block);
  if (reference.headingPath) return select(source => source.headingPath === reference.headingPath);
  if (reference.heading?.includes('#')) {
    const path = reference.heading.replace(/^#+/, '');
    return select(source => !!source.headingPath
      && (source.headingPath === path || source.headingPath.endsWith('#' + path)));
  }
  if (reference.heading) return select(source => source.heading === reference.heading);
  if (Number.isFinite(reference.line) && Number(reference.line) > 0) {
    return select(source => source.line === reference.line);
  }
  return { status: 'missing' };
}