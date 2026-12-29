import type { MarkdownExcerptReference } from './resource-references';

export type EdgeEvidenceLocation = Pick<MarkdownExcerptReference, 'path' | 'fingerprint' | 'excerpt'>;
export type EdgeEvidence = MarkdownExcerptReference & { sourceLocation?: EdgeEvidenceLocation };
type EvidenceLine = { id?: unknown; source?: unknown; target?: unknown; evidence?: unknown; _dyingAt?: unknown; _structureMembership?: unknown };

const endpointId = (endpoint: unknown) => endpoint && typeof endpoint === 'object' && 'id' in endpoint ? endpoint.id : endpoint;
export const evidenceKey = (reference: EdgeEvidence) => JSON.stringify([reference.excerptVault, reference.path, reference.excerpt.from, reference.excerpt.text]);

export function findEvidenceReference(edge: EvidenceLine, prior: EdgeEvidence): EdgeEvidence | undefined {
  const key = evidenceKey(prior);
  return edgeEvidenceEntries(edge).find(reference => evidenceKey(reference) === key);
}

export function captureEvidenceLine(edges: readonly EvidenceLine[], edge: EvidenceLine,
  selected: readonly [EdgeEvidence, EdgeEvidence]) {
  const from = endpointId(edge.source), to = endpointId(edge.target);
  const sameEndpoints = (candidate: EvidenceLine) => !candidate._dyingAt && !candidate._structureMembership
    && endpointId(candidate.source) === from && endpointId(candidate.target) === to;
  const withEvidence = (candidate: EvidenceLine) => sameEndpoints(candidate)
    && selected.every(reference => Boolean(findEvidenceReference(candidate, reference)));
  const hasId = (typeof edge.id === 'string' && edge.id !== '') || (typeof edge.id === 'number' && Number.isFinite(edge.id));
  const id = hasId && edges.filter(candidate => candidate.id === edge.id).length === 1 ? edge.id : undefined;
  const uniqueEvidence = withEvidence(edge) && edges.filter(withEvidence).length === 1;
  return { edge, id, uniqueEvidence, sameEndpoints, withEvidence };
}

export function resolveEvidenceLine<Edge extends EvidenceLine>(edges: readonly Edge[], origin: ReturnType<typeof captureEvidenceLine>): Edge | undefined {
  const original = edges.find(edge => edge === origin.edge);
  if (original) return origin.sameEndpoints(original) ? original : undefined;
  if (origin.id !== undefined) {
    const matches = edges.filter(edge => edge.id === origin.id);
    return matches.length === 1 && origin.sameEndpoints(matches[0]) ? matches[0] : undefined;
  }
  if (!origin.uniqueEvidence) return;
  const matches = edges.filter(origin.withEvidence);
  return matches.length === 1 ? matches[0] : undefined;
}

function validExcerpt(excerpt: Partial<MarkdownExcerptReference['excerpt']> | null | undefined): boolean {
  return typeof excerpt?.text === 'string' && excerpt.text.length > 0
    && Number.isSafeInteger(excerpt.from) && Number(excerpt.from) >= 0
    && Number.isSafeInteger(excerpt.line) && Number(excerpt.line) > 0;
}

export function edgeEvidenceLocation(reference: EdgeEvidence): EdgeEvidenceLocation {
  const location = reference.sourceLocation;
  return typeof location?.path === 'string' && location.path.length > 0 && validExcerpt(location.excerpt)
    ? location : reference;
}

export function edgeEvidenceEntries(edge: { evidence?: unknown } | null | undefined): EdgeEvidence[] {
  if (!Array.isArray(edge?.evidence)) return [];
  return edge.evidence.filter((reference): reference is EdgeEvidence => reference?.provider === 'vault'
    && reference.version === 1 && reference.kind === 'markdown' && typeof reference.path === 'string' && reference.path.length > 0
    && typeof reference.displayLabel === 'string' && typeof reference.excerptVault === 'string'
    && validExcerpt(reference.excerpt));
}

/** Compute an append so the caller can snapshot undo before changing the graph. */
export function nextEdgeEvidence(edge: { evidence?: unknown }, next: EdgeEvidence): EdgeEvidence[] | null {
  const entries = edgeEvidenceEntries(edge);
  const key = evidenceKey(next);
  if (entries.some(reference => evidenceKey(reference) === key)) return null;
  return [...entries, next];
}
