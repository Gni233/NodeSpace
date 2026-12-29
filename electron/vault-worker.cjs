const { isMainThread, parentPort, Worker } = require('node:worker_threads');

if (!isMainThread) {
  const { createVaultScanner } = require('./vault-service.cjs');
  const scan = createVaultScanner();
  parentPort.on('message', ({ id, rootPath, graphFolderRelative }) => {
    try {
      parentPort.postMessage({ id, index: scan(rootPath, graphFolderRelative) });
    } catch (error) {
      parentPort.postMessage({ id, error: error.message });
    }
  });
}

function createVaultWorker() {
  let worker;
  let nextId = 0;
  const pending = new Map();

  function detach(instance, error) {
    if (instance !== worker) return;
    worker = undefined;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }

  function start() {
    const instance = new Worker(__filename);
    instance.on('message', ({ id, index, error }) => {
      const request = pending.get(id);
      if (instance !== worker || !request) return;
      pending.delete(id);
      if (error) request.reject(new Error(error));
      else request.resolve(index);
    });
    instance.on('error', error => detach(instance, error));
    instance.on('exit', () => detach(instance, new Error('Vault scanner stopped')));
    worker = instance;
    return instance;
  }

  return {
    async scan(rootPath, graphFolderRelative) {
      const instance = worker || start();
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          instance.postMessage({ id, rootPath, graphFolderRelative });
        } catch (error) {
          pending.delete(id);
          reject(error);
        }
      });
    },
    close() {
      const instance = worker;
      if (!instance) return;
      detach(instance, new Error('Vault scanner closed'));
      return instance.terminate();
    },
  };
}

module.exports = { createVaultWorker };
