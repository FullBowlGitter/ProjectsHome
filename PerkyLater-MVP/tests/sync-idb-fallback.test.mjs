import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, save, setSyncHandlers, startSync } from "../js/state.js";
import { lockMock } from "./idb-mock.mjs";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (predicate, label) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for " + label);
    await delay(10);
  }
};

test("failed IndexedDB writes notify peers and sync selects the newer local backup (AUD-024)", async () => {
  const records = new Map(), values = new Map();
  let failWrites = false;
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    transaction() {
      const tx = {};
      tx.objectStore = () => ({
        get(key) {
          const request = {};
          queueMicrotask(() => { request.result = structuredClone(records.get(key)); request.onsuccess?.(); });
          return request;
        },
        put(value, key) {
          if (!failWrites) records.set(key, structuredClone(value));
          queueMicrotask(() => {
            if (failWrites) { tx.error = new Error("Forced IndexedDB write failure"); tx.onerror?.(); }
            else tx.oncomplete?.();
          });
        },
      });
      return tx;
    },
  };
  const indexedDB = {
    open() {
      const request = {};
      queueMicrotask(() => { request.result = db; request.onupgradeneeded?.(); request.onsuccess?.(); });
      return request;
    },
  };
  const descriptors = new Map(["window", "indexedDB", "localStorage", "navigator"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  let remote;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: indexedDB });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key),
      },
    });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { locks: lockMock() } });
    setD(fresh({}));
    let after = 0;
    setSyncHandlers(() => true, () => { after++; });
    await initialiseStorage();
    const local = startSync(), notifications = [];
    assert.ok(local);
    remote = new BroadcastChannel("perkylater-sync");
    remote.onmessage = event => notifications.push(event.data);
    await delay(30);
    notifications.length = 0;
    await delay(5);

    D.tasks.push({ id: "fallback", title: "Local backup" });
    failWrites = true;
    assert.equal(await save(), true);
    const backup = JSON.parse(values.get(K));
    assert.equal(backup.data.tasks[0].id, "fallback");
    await waitFor(() => notifications.length >= 1, "fallback save notification");
    const notice = notifications.at(-1);
    assert.equal(notice.savedAt, backup.savedAt);

    const remoteData = structuredClone(backup.data);
    remoteData.tasks.push({ id: "remote", title: "Remote addition" });
    const remoteEntry = { savedAt: Date.now() + 1, revision: backup.revision + 1, data: remoteData };
    values.set(K, JSON.stringify(remoteEntry));
    D.tasks.push({ id: "local-unsaved", title: "Local addition" });
    remote.postMessage({ type: "saved", savedAt: remoteEntry.savedAt, revision: remoteEntry.revision, senderId: "remote-tab" });
    await waitFor(() => after === 1, "newest-envelope remote application");
    assert.deepEqual(new Set(D.tasks.map(task => task.id)), new Set(["fallback", "remote", "local-unsaved"]));

    failWrites = false;
    D.tasks.push({ id: "recovered", title: "IndexedDB recovered" });
    assert.equal(await save(), true);
    assert.equal(values.has(K), false, "successful IndexedDB recovery removes the stale local fallback");
    assert.equal(records.get("app").data.tasks.at(-1).id, "recovered");
  } finally {
    failWrites = false;
    remote?.close();
    startSync()?.close();
    setSyncHandlers(() => true, () => {});
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
