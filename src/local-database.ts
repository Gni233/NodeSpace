export function openLocalDatabase(databaseName: string, stores: readonly string[], factory: () => IDBFactory = () => indexedDB) {
  let database: Promise<IDBDatabase> | undefined;

  function open(): Promise<IDBDatabase> {
    if (database) return database;
    const pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => {
        for (const store of stores) request.result.createObjectStore(store);
      };
      request.onerror = () => reject(request.error ?? new Error('无法打开本机存储'));
      request.onblocked = () => {
        blocked = true;
        reject(new Error('本机存储正在其他窗口中使用'));
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => { db.close(); if (database === pending) database = undefined; };
        resolve(db);
      };
    });
    database = pending;
    void pending.catch(() => { if (database === pending) database = undefined; });
    return pending;
  }

  return async function run<T>(
    names: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction, result: (value: T) => void) => void,
  ): Promise<T> {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(names, mode);
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error ?? new Error('无法提交本机存储'));
      try { work(tx, result => { value = result; }); }
      catch (error) { tx.abort(); reject(error); }
    });
  };
}
