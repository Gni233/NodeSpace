import type { FileAdapter, FileFingerprint } from './file-adapter';
import type { GraphData } from './data/storage';
import type { EdgeEvidence } from './edge-evidence';
import { indexEvidenceLines, type EvidenceMatch, type EvidenceSearchGroup, type IndexedEvidenceLine } from './edge-evidence-search';
import { normalizeSearchText } from './search';

interface SearchTerm { text: string; normalized: string }
interface SearchRow { nodeId?: string; label: SearchTerm; tags: SearchTerm[] }
interface SearchFile {
  title: SearchTerm;
  rows: SearchRow[];
  evidence: IndexedEvidenceLine[];
  revision: number;
  state: 'pending' | 'ready' | 'unreadable';
  version?: FileFingerprint;
}

export interface WorkspaceSearchResult {
  file: string;
  nodeId?: string;
  label: string;
  matchedTag?: string;
}

const term = (text: string): SearchTerm => ({ text, normalized: normalizeSearchText(text) });
const comparePaths = new Intl.Collator('zh-CN', { numeric: true }).compare;
const pathOrder = (a: string, b: string) => comparePaths(a, b) || (a === b ? 0 : a < b ? -1 : 1);
const matchRank = (value: string, needle: string) => value === needle ? 3
  : value.startsWith(needle) ? 2 : value.includes(needle) ? 1 : 0;
const sameVersion = (a?: FileFingerprint, b?: FileFingerprint) =>
  a && b && a.mtime > 0 && a.mtime === b.mtime && a.size === b.size && a.ctime === b.ctime;

function readGraphIndex(raw: string | null) {
  if (!raw) return null;
  const graph = JSON.parse(raw);
  if (!Array.isArray(graph?.nodes)) return null;
  const rows: SearchRow[] = [];
  for (const node of graph.nodes) {
    if (typeof node?.id !== 'string' || !node.id) continue;
    const label = typeof node.label === 'string' ? node.label.trim() : '';
    const tags = Array.isArray(node.tags)
      ? node.tags.filter((tag: unknown): tag is string => typeof tag === 'string' && !!tag.trim()).map(term) : [];
    if (label || tags.length) rows.push({ nodeId: node.id, label: term(label), tags });
  }
  return { rows, evidence: indexEvidenceLines(graph) };
}

/** Indexes saved graph data from one adapter, only reading for an open search. */
export class WorkspaceSearchIndex {
  private files = new Map<string, SearchFile>();
  private pending = new Set<string>();
  private listeners = new Set<() => void>();
  private scheduled = false;
  private reading = false;
  private previewRead?: { version: object; data: Promise<GraphData | null> };

  constructor(
    private readonly adapter: Pick<FileAdapter, 'readFile' | 'statFile'>,
    private readonly titleForPath: (path: string) => string,
  ) {}

  get indexing(): boolean { return this.reading || this.pending.size > 0; }

  get unreadableCount(): number {
    return [...this.files.values()].filter(file => file.state === 'unreadable').length;
  }

  versionForPreview(path: string): object | undefined {
    const file = this.files.get(path);
    return file?.state === 'ready' ? file.rows : undefined;
  }

  async readPreviewGraph(path: string, version: object): Promise<GraphData | null> {
    if (this.versionForPreview(path) !== version) return null;
    if (this.previewRead?.version === version) return this.previewRead.data;
    const data = this.adapter.readFile(path).then(result => {
      if (this.versionForPreview(path) !== version || !result.ok || !result.value) return null;
      const graph = JSON.parse(result.value) as GraphData;
      return Array.isArray(graph?.nodes) && Array.isArray(graph?.edges) ? graph : null;
    }).catch(() => null);
    this.previewRead = { version, data };
    const graph = await data;
    if (!graph && this.previewRead?.data === data) this.previewRead = undefined;
    return graph;
  }

  setFiles(paths: readonly string[]): void {
    const names = new Set(paths);
    if (names.size === this.files.size && [...names].every(name => this.files.has(name))) return;
    const next = new Map<string, SearchFile>();
    for (const name of [...names].sort(pathOrder)) {
      const file = this.files.get(name);
      if (!file) this.pending.add(name);
      next.set(name, file ?? { title: term(this.titleForPath(name)), rows: [], evidence: [], revision: 0, state: 'pending' });
    }
    for (const name of this.pending) if (!next.has(name)) this.pending.delete(name);
    this.files = next;
    this.changed();
  }

  invalidate(path: string): void {
    const file = this.files.get(path);
    if (!file) return;
    file.revision++;
    file.rows = [];
    file.evidence = [];
    file.version = undefined;
    file.state = 'pending';
    this.pending.add(path);
    this.changed();
  }

  invalidateAll(): void {
    for (const [path, file] of this.files) {
      file.revision++;
      file.rows = [];
      file.evidence = [];
      file.version = undefined;
      file.state = 'pending';
      this.pending.add(path);
    }
    this.changed();
  }

  subscribe(listener: () => void): () => void {
    if (!this.listeners.size) {
      for (const [path, file] of this.files) {
        if (file.state === 'unreadable' || (this.adapter.statFile && file.state === 'ready')) this.pending.add(path);
      }
    }
    this.listeners.add(listener);
    this.changed();
    return () => { this.listeners.delete(listener); };
  }

  findEvidence(matchReference: (reference: EdgeEvidence) => EvidenceMatch | undefined): EvidenceSearchGroup[] {
    const results: EvidenceSearchGroup[] = [];
    for (const [path, file] of this.files) {
      if (file.state !== 'ready' || !file.evidence.length) continue;
      const lines: EvidenceSearchGroup['lines'] = [];
      for (const line of file.evidence) {
        let found: { match: EvidenceMatch; matchingReference: EdgeEvidence } | undefined;
        for (const reference of line.references) {
          const match = matchReference(reference);
          if (match) found = { match, matchingReference: reference };
          if (match === 'confirmed') break;
        }
        if (found) lines.push({ ...line, ...found });
      }
      if (lines.length) results.push({ file: path, title: file.title.text, lines });
    }
    return results;
  }

  search(query: string, limit = 120): { results: WorkspaceSearchResult[]; total: number } {
    const needle = normalizeSearchText(query);
    if (!needle) return { results: [], total: 0 };
    const ranks: WorkspaceSearchResult[][] = [[], [], []];
    let total = 0;
    const add = (rank: number, file: string, row: SearchRow, matchedTag?: string) => {
      if (!rank) return;
      total++;
      const bucket = ranks[3 - rank];
      if (bucket.length < limit) bucket.push({ file, nodeId: row.nodeId, label: row.label.text || '未命名节点', matchedTag });
    };
    for (const [path, file] of this.files) {
      if (file.state === 'unreadable') continue;
      add(matchRank(file.title.normalized, needle), path, { label: file.title, tags: [] });
      for (const row of file.rows) {
        let rank = matchRank(row.label.normalized, needle);
        let tag: string | undefined;
        for (const candidate of row.tags) {
          const candidateRank = matchRank(candidate.normalized, needle);
          if (candidateRank > rank) {
            rank = candidateRank;
            tag = candidate.text;
          }
        }
        add(rank, path, row, tag);
      }
    }
    return { results: ranks.flat().slice(0, limit), total };
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
    if (!this.listeners.size || this.reading || this.scheduled || !this.pending.size) return;
    this.scheduled = true;
    setTimeout(() => {
      this.scheduled = false;
      if (this.listeners.size && this.pending.size) void this.readBatch();
    }, 0);
  }

  private async readBatch(): Promise<void> {
    this.reading = true;
    const batch: Promise<void>[] = [];
    for (const path of this.pending) {
      this.pending.delete(path);
      const file = this.files.get(path);
      if (file) batch.push(this.read(path, file));
      if (batch.length >= 4) break;
    }
    await Promise.all(batch);
    this.reading = false;
    this.changed();
  }

  private async read(path: string, file: SearchFile): Promise<void> {
    const revision = file.revision;
    const current = () => this.files.get(path) === file && revision === file.revision;
    try {
      const stat = await this.adapter.statFile?.(path).catch(() => undefined);
      if (!current()) return;
      const version = stat?.ok ? stat.value ?? undefined : undefined;
      if (file.state === 'ready' && sameVersion(file.version, version)) return;
      const result = await this.adapter.readFile(path);
      if (!current()) return;
      const indexed = result.ok ? readGraphIndex(result.value) : null;
      file.rows = indexed?.rows ?? [];
      file.evidence = indexed?.evidence ?? [];
      file.state = indexed ? 'ready' : 'unreadable';
      file.version = version;
    } catch {
      if (!current()) return;
      file.rows = [];
      file.evidence = [];
      file.state = 'unreadable';
      file.version = undefined;
    }
  }
}
