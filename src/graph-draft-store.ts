import type { GraphDraft } from './graph-drafts';
import { openLocalDatabase } from './local-database';

export function createGraphDraftStore(factory: () => IDBFactory = () => indexedDB) {
  const storeName = 'drafts';
  const run = openLocalDatabase('nodespace-graph-drafts', [storeName], factory);
  const key = (scope: string | null, file: string) => JSON.stringify([scope, file]);
  const drafts = (value: unknown) => Array.isArray(value) ? value as GraphDraft[] : [];

  function transaction<T>(
    mode: IDBTransactionMode, task: (store: IDBObjectStore, setResult: (value: T) => void) => void,
  ): Promise<T> {
    return run([storeName], mode, (tx, result) => task(tx.objectStore(storeName), result));
  }

  return {
    list(scope: string | null, file: string): Promise<GraphDraft[]> {
      return transaction('readonly', (store, result) => {
        const read = store.get(key(scope, file));
        read.onsuccess = () => result(drafts(read.result));
      });
    },
    save(scope: string | null, file: string, draft: GraphDraft): Promise<GraphDraft[]> {
      const id = key(scope, file);
      return transaction('readwrite', (store, result) => {
        const read = store.get(id);
        read.onsuccess = () => {
          const value = [draft, ...drafts(read.result)];
          store.put(value, id);
          result(value);
        };
      });
    },
    remove(scope: string | null, file: string, draftId?: string): Promise<GraphDraft[]> {
      const id = key(scope, file);
      return transaction('readwrite', (store, result) => {
        const read = store.get(id);
        read.onsuccess = () => {
          const value = draftId ? drafts(read.result).filter(draft => draft.id !== draftId) : [];
          if (value.length) store.put(value, id);
          else store.delete(id);
          result(value);
        };
      });
    },
    move(scope: string | null, from: string, to: string): Promise<void> {
      if (from === to) return Promise.resolve();
      const previous = key(scope, from), next = key(scope, to);
      return transaction('readwrite', (store, result) => {
        const source = store.get(previous);
        source.onsuccess = () => {
          const oldDrafts = drafts(source.result);
          if (!oldDrafts.length) { result(undefined); return; }
          const target = store.get(next);
          target.onsuccess = () => {
            const value = new Map(drafts(target.result).map(draft => [draft.id, draft]));
            for (const draft of oldDrafts) value.set(draft.id, draft);
            store.put([...value.values()].sort((a, b) => b.savedAt - a.savedAt), next);
            store.delete(previous);
            result(undefined);
          };
        };
      });
    },
  };
}
