import type { GraphPrintComposition } from './graph-print';
import { openLocalDatabase } from './local-database';
import type { VaultViewportState } from './vault-navigation';

export interface GraphPrintHeader {
  id: string;
  title: string;
  savedAt: number;
}

export interface SavedGraphPrint extends GraphPrintHeader {
  composition: GraphPrintComposition;
  view: Omit<VaultViewportState, 'touchedAt'>;
  edgeCount: number;
}

type GraphPrintEntry = { file: string; headers: GraphPrintHeader[]; coverId?: string };
type PrintScope = string | null;

export function createGraphPrintStore(factory?: () => IDBFactory) {
  const graphs = 'graphs', pages = 'pages';
  const run = openLocalDatabase('nodespace-graph-prints', [graphs, pages], factory);
  const indexes = new Map<PrintScope, Map<string, GraphPrintEntry>>();
  const graphKey = (scope: PrintScope, file: string) => [JSON.stringify(scope), file];
  const pageKey = (scope: PrintScope, id: string) => [JSON.stringify(scope), id];
  const indexFor = (scope: PrintScope) => {
    let index = indexes.get(scope);
    if (!index) { index = new Map(); indexes.set(scope, index); }
    return index;
  };

  return {
    list(scope: PrintScope, file: string): readonly GraphPrintHeader[] {
      return indexes.get(scope)?.get(file)?.headers ?? [];
    },

    coverId(scope: PrintScope, file: string): string | undefined {
      return indexes.get(scope)?.get(file)?.coverId;
    },

    async loadIndex(scope: PrintScope): Promise<void> {
      const prefix = JSON.stringify(scope);
      const entries = await run<GraphPrintEntry[]>([graphs], 'readonly', (tx, result) => {
        const request = tx.objectStore(graphs).getAll(IDBKeyRange.bound([prefix], [prefix, []]));
        request.onsuccess = () => result(request.result);
      });
      indexes.set(scope, new Map(entries.map(entry => [entry.file, entry])));
    },

    async save(scope: PrintScope, file: string, draft: Omit<SavedGraphPrint, keyof GraphPrintHeader>, suggestedTitle: string) {
      const id = crypto.randomUUID();
      const savedAt = Date.now();
      const { entry, page } = await run<{ entry: GraphPrintEntry; page: SavedGraphPrint }>([graphs, pages], 'readwrite', (tx, result) => {
        const index = tx.objectStore(graphs);
        const key = graphKey(scope, file);
        const request = index.get(key);
        request.onsuccess = () => {
          const oldEntry = request.result as GraphPrintEntry | undefined;
          const previous = oldEntry?.headers ?? [];
          const names = new Set(previous.map(page => page.title));
          const base = Array.from(suggestedTitle.trim()).slice(0, 56).join('') || '局部图页';
          let title = base;
          for (let number = 2; names.has(title); number++) title = `${base}（${number}）`;
          const header = { id, title, savedAt };
          const entry = { ...oldEntry, file, headers: [header, ...previous] };
          const page = { ...draft, ...header };
          tx.objectStore(pages).add(page, pageKey(scope, id));
          index.put(entry, key);
          result({ entry, page });
        };
      });
      indexFor(scope).set(file, entry);
      return page;
    },

    read(scope: PrintScope, file: string, id: string): Promise<SavedGraphPrint | null> {
      return run([graphs, pages], 'readonly', (tx, result) => {
        const request = tx.objectStore(graphs).get(graphKey(scope, file));
        request.onsuccess = () => {
          if (!(request.result as GraphPrintEntry | undefined)?.headers.some(header => header.id === id)) {
            result(null);
            return;
          }
          const page = tx.objectStore(pages).get(pageKey(scope, id));
          page.onsuccess = () => result(page.result ?? null);
        };
      });
    },

    async setCover(scope: PrintScope, file: string, id: string | null): Promise<boolean> {
      const entry = await run<GraphPrintEntry | null>([graphs], 'readwrite', (tx, result) => {
        const index = tx.objectStore(graphs);
        const key = graphKey(scope, file);
        const request = index.get(key);
        request.onsuccess = () => {
          const existing = request.result as GraphPrintEntry | undefined;
          if (!existing || (id !== null && !existing.headers.some(header => header.id === id))) {
            result(null);
            return;
          }
          const next = { ...existing, coverId: id ?? undefined };
          index.put(next, key);
          result(next);
        };
      });
      if (!entry) return false;
      indexFor(scope).set(file, entry);
      return true;
    },

    async move(scope: PrintScope, from: string, to: string): Promise<void> {
      if (from === to) return;
      const entry = await run<GraphPrintEntry | null>([graphs], 'readwrite', (tx, result) => {
        const index = tx.objectStore(graphs);
        const previous = graphKey(scope, from), next = graphKey(scope, to);
        const oldEntry = index.get(previous);
        oldEntry.onsuccess = () => {
          const prior = oldEntry.result as GraphPrintEntry | undefined;
          if (!prior?.headers.length) { result(null); return; }
          const target = index.get(next);
          target.onsuccess = () => {
            const destination = target.result as GraphPrintEntry | undefined;
            const merged = new Map((destination?.headers ?? []).map(header => [header.id, header]));
            for (const header of prior.headers) merged.set(header.id, header);
            const headers = [...merged.values()].sort((a, b) => b.savedAt - a.savedAt);
            const entry = { file: to, headers, coverId: prior.coverId ?? destination?.coverId };
            index.put(entry, next);
            index.delete(previous);
            result(entry);
          };
        };
      });
      const index = indexFor(scope);
      index.delete(from);
      if (entry) index.set(to, entry);
    },

    async remove(scope: PrintScope, file: string): Promise<void> {
      await run<void>([graphs, pages], 'readwrite', (tx, result) => {
        const index = tx.objectStore(graphs);
        const key = graphKey(scope, file);
        const request = index.get(key);
        request.onsuccess = () => {
          const entry = request.result as GraphPrintEntry | undefined;
          for (const { id } of entry?.headers ?? []) tx.objectStore(pages).delete(pageKey(scope, id));
          index.delete(key);
          result(undefined);
        };
      });
      indexFor(scope).delete(file);
    },
  };
}
