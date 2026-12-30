import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, loadLocalFallback, seed, startSync } from "../js/state.js";
import { idbMock } from "./idb-mock.mjs";
import { storageMock } from "./storage-mock.mjs";

test("startup retains and reconciles a local fallback that changes before cleanup", async () => {
  const store = idbMock(), storage = storageMock();
  const descriptors = new Map(["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel { postMessage() {} close() {} }
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: store.indexedDB });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: {} });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });
    setD(fresh({ tasks: [{ id: "base", title: "Base" }] }));
    seed();
    const data = structuredClone(D);
    const idbEntry = { savedAt: 2, revision: 1, data: structuredClone(data) };
    const oldLocal = { savedAt: 1, revision: 1, data: structuredClone(data) };
    const concurrent = { savedAt: 3, revision: 2, data: structuredClone(data) };
    concurrent.data.tasks.push({ id: "concurrent", title: "Concurrent" });
    store.records.set("app", idbEntry);
    storage.values.set(K, JSON.stringify(oldLocal));
    const getItem = storage.getItem;
    let reads = 0;
    storage.getItem = key => {
      if (key === K && ++reads >= 3) {
        storage.values.set(K, JSON.stringify(concurrent));
        return JSON.stringify(concurrent);
      }
      return getItem(key);
    };

    loadLocalFallback();
    await initialiseStorage();

    assert.equal(storage.values.get(K), JSON.stringify(concurrent), "startup does not delete the newer fallback");
    assert.ok(D.tasks.some(task => task.id === "concurrent"), "startup reconciles the retained revision");
    assert.ok(D.tasks.some(task => task.id === "base"));
  } finally {
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
