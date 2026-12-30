export const lockMock = () => {
  let chain = Promise.resolve();
  return {
    request(name, options, callback) {
      const result = chain.then(callback);
      chain = result.catch(() => {});
      return result;
    },
  };
};

export const idbMock = () => {
  const records = new Map(), writes = [];
  const control = { holdAppPut: false, pendingAppPut: null, holdBeforeImport: false, pendingBeforeImport: null, failKeys: new Set(), abortKeys: new Set(), keepKeys: new Set() };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    transaction(store, mode) {
      const tx = { mode, abort() { queueMicrotask(() => tx.onabort?.()); } };
      tx.objectStore = () => ({
        get(key) {
          const request = {};
          queueMicrotask(() => { request.result = structuredClone(records.get(key)); request.onsuccess?.(); });
          return request;
        },
        put(value, key) {
          writes.push({ key, value: structuredClone(value) });
          if (control.failKeys.has(key)) {
            queueMicrotask(() => { tx.error = new Error("Forced IndexedDB write failure: " + key); tx.onerror?.(); });
            return;
          }
          records.set(key, structuredClone(value));
          if (control.holdAppPut && key === "app") control.pendingAppPut = () => tx.oncomplete?.();
          else if (control.holdBeforeImport && key === "before-import") control.pendingBeforeImport = () => tx.oncomplete?.();
          else queueMicrotask(() => tx.oncomplete?.());
        },
        delete(key) {
          if (control.failKeys.has(key) || control.abortKeys.has(key)) {
            queueMicrotask(() => {
              tx.error = new Error("Forced IndexedDB delete failure: " + key);
              if (control.abortKeys.has(key)) tx.onabort?.(); else tx.onerror?.();
            });
            return;
          }
          if (!control.keepKeys.has(key)) records.delete(key);
          queueMicrotask(() => tx.oncomplete?.());
        },
      });
      return tx;
    },
  };
  return {
    records, writes, control,
    indexedDB: {
      open() {
        const request = {};
        queueMicrotask(() => { request.result = db; request.onupgradeneeded?.(); request.onsuccess?.(); });
        return request;
      },
    },
    releaseAppPut() {
      const release = control.pendingAppPut;
      control.pendingAppPut = null;
      control.holdAppPut = false;
      release?.();
    },
    releaseBeforeImport() {
      const release = control.pendingBeforeImport;
      control.pendingBeforeImport = null;
      control.holdBeforeImport = false;
      release?.();
    },
  };
};
