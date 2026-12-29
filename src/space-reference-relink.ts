import type { GraphData } from './data/storage';
import type { ReferenceEditPreparation } from './reference-edit-session';
import { createFragmentSpaceReference, createNodeSpaceReference, createWholeSpaceReference, isSpaceReferenceNode, resolveSpaceReference, hydrateSpaceReferenceNode, type SpaceReference, type ResolvedSpaceReference } from './space-composition';

export function pendingSpaceReference(node: any): SpaceReference | null {
  const source = node?.backupReferences?.space;
  return isSpaceReferenceNode({ spaceRef: source }) ? source : null;
}

/** Enumerate only the requested kind. Do not infer identity from a matching label or old ID. */
export function spaceReferenceRelinkOptions(graphId: string, graph: GraphData, kind: SpaceReference['kind']) {
  const references = kind === 'space' ? [createWholeSpaceReference(graphId)]
    : kind === 'node' ? graph.nodes.filter(node => !isSpaceReferenceNode(node)).map(node => createNodeSpaceReference(graphId, node))
      : Object.values(graph.settings?.spaceFragments || {}).map(fragment => createFragmentSpaceReference(graphId, fragment));
  return references.map(reference => resolveSpaceReference(reference, graph)).filter(resolved => resolved.status === 'ok');
}

export function prepareSpaceReferenceEdit(node: any, selected: SpaceReference, graph: GraphData,
  expected?: Pick<ResolvedSpaceReference, 'label' | 'preview'>): ReferenceEditPreparation {
  const original = isSpaceReferenceNode(node) ? node.spaceRef : pendingSpaceReference(node);
  if (!original || original.kind !== selected.kind) return { status: 'incompatible' };
  const resolved = spaceReferenceRelinkOptions(selected.graph, graph, original.kind).find(option =>
    option.reference.nodeId === selected.nodeId && option.reference.fragmentId === selected.fragmentId);
  if (!resolved || (expected && (resolved.preview !== expected.preview || resolved.label !== expected.label))) return { status: 'missing' };
  return { status: 'ready', apply() {
    node.spaceRef = { ...resolved.reference };
    for (const key of Object.keys(node)) if (key.startsWith('_spaceReference')) delete node[key];
    if (node.backupReferences?.space) {
      const remaining = { ...node.backupReferences };
      delete remaining.space;
      if (Object.keys(remaining).length) node.backupReferences = remaining;
      else delete node.backupReferences;
    }
    hydrateSpaceReferenceNode(node, resolved);
  } };
}

/** Compatibility for synchronous model callers; UI transactions use the prepared edit. */
export function relinkSpaceReference(node: any, selected: SpaceReference, graph: GraphData): boolean {
  const prepared = prepareSpaceReferenceEdit(node, selected, graph);
  if (prepared.status !== 'ready') return false;
  prepared.apply();
  return true;
}
