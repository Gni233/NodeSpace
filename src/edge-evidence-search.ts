import type { GraphData } from './data/storage';
import { isCrossSpaceProxyEdge } from './cross-space-context';
import { edgeEvidenceEntries, edgeEvidenceLocation, evidenceKey, findEvidenceReference, type EdgeEvidence } from './edge-evidence';
import { createMarkdownExcerptLocator, markdownExcerptVaultKey, type MarkdownSelection } from './markdown-excerpt';
import { resolveVaultExcerptNote } from './resource-references';
import { normalizeVaultPath, type VaultIndex, type VaultResource } from './vault';

type GraphEdge = GraphData['edges'][number];
export interface IndexedEvidenceLine {
  edgeIndex: number;
  identity: string;
  duplicate: boolean;
  sourceId: string;
  targetId: string;
  source: string;
  target: string;
  label: string;
  directed: boolean;
  references: EdgeEvidence[];
}

export type EvidenceMatch = 'confirmed' | 'ambiguous';
export type EvidenceSearchLine = IndexedEvidenceLine & { match: EvidenceMatch; matchingReference: EdgeEvidence };
export interface EvidenceSearchGroup { file: string; title: string; lines: EvidenceSearchLine[] }

const endpointId = (endpoint: GraphEdge['source']) => typeof endpoint === 'object' ? endpoint?.id : endpoint;
const labelFor = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function indexEvidenceLines(graph: GraphData): IndexedEvidenceLine[] {
  if (!Array.isArray(graph.edges) || !graph.edges.some(edge => Array.isArray(edge?.evidence) && edge.evidence.length)) return [];
  const nodes = new Map(graph.nodes.filter(node => node && !node._dying)
    .map(node => [node.id, labelFor(node.label) || '未命名节点']));
  const lines: IndexedEvidenceLine[] = [];
  const counts = new Map<string, number>();
  for (const [edgeIndex, edge] of graph.edges.entries()) {
    if (!edge || edge._dyingAt || edge._structureMembership || edge._structureInteriorReadOnly || isCrossSpaceProxyEdge(edge)) continue;
    const references = edgeEvidenceEntries(edge);
    if (!references.length) continue;
    const sourceId = endpointId(edge.source), targetId = endpointId(edge.target);
    const source = nodes.get(sourceId), target = nodes.get(targetId);
    if (!source || !target) continue;
    const label = labelFor(edge.label), directed = edge.arrow === true;
    const id = (typeof edge.id === 'string' && edge.id !== '') || (typeof edge.id === 'number' && Number.isFinite(edge.id)) ? edge.id : null;
    const identity = JSON.stringify(id !== null ? [sourceId, targetId, id]
      : [sourceId, targetId, label, directed, [...new Set(references.map(evidenceKey))].sort()]);
    counts.set(identity, (counts.get(identity) ?? 0) + 1);
    lines.push({ edgeIndex, identity, duplicate: false, sourceId, targetId, source, target, label, directed, references });
  }
  for (const line of lines) line.duplicate = (counts.get(line.identity) ?? 0) > 1;
  return lines;
}

export function resolveIndexedEvidenceLine(graph: GraphData, selected: EvidenceSearchLine): GraphEdge | undefined {
  if (selected.duplicate) return;
  const result = indexEvidenceLines(graph).find(line => line.identity === selected.identity);
  if (!result || result.duplicate) return;
  const edge = graph.edges[result.edgeIndex];
  if (findEvidenceReference(edge, selected.matchingReference)) return edge;
}

/** Match ranges in the open note using the same path, move and excerpt rules as forward reading. */
export function createEvidenceSelectionMatcher(path: string, markdown: string, selection: MarkdownSelection) {
  const currentPath = normalizeVaultPath(path);
  const locate = createMarkdownExcerptLocator(markdown);
  const matches = new Map<string, EvidenceMatch | undefined>();
  const overlaps = ({ from, to }: MarkdownSelection) => from < selection.to && selection.from < to;
  let priorIndex: VaultIndex | undefined;
  let currentNote: VaultResource | undefined;
  let vaultKey = '';
  const paths = new Map<string, boolean>();

  return (index: VaultIndex, reference: EdgeEvidence): EvidenceMatch | undefined => {
    if (index !== priorIndex) {
      priorIndex = index;
      vaultKey = markdownExcerptVaultKey(index.rootPath);
      currentNote = index.notes.find(note => normalizeVaultPath(note.path) === currentPath);
      paths.clear();
    }
    if (!index.isObsidianVault || !currentNote || reference.excerptVault !== vaultKey) return;
    const location = edgeEvidenceLocation(reference);
    const storedPath = normalizeVaultPath(location.path);
    if (storedPath !== currentPath) {
      const fingerprint = location.fingerprint;
      if (!fingerprint || fingerprint.size !== currentNote.size || fingerprint.mtime !== currentNote.mtime) return;
      if (!paths.has(storedPath)) {
        const moved = resolveVaultExcerptNote(index, vaultKey, location);
        paths.set(storedPath, Boolean(moved && normalizeVaultPath(moved.path) === currentPath));
      }
      if (!paths.get(storedPath)) return;
    }
    const { excerpt } = location;
    const key = JSON.stringify([excerpt.text, excerpt.before, excerpt.after, excerpt.headingPath]);
    if (!matches.has(key)) {
      const found = locate(excerpt);
      matches.set(key, found.kind === 'found' && overlaps(found.match) ? 'confirmed'
        : found.kind === 'ambiguous' && found.matches.some(overlaps) ? 'ambiguous' : undefined);
    }
    return matches.get(key);
  };
}
