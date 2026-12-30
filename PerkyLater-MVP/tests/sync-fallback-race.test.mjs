import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, loadLocalFallback, save, startSync } from "../js/state.js";
import { idbMock } from "./idb-mock.mjs";
import { storageMock } from "./storage-mock.mjs";

const waitFor = async predicate => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for the held IndexedDB commit");
    await new Promise(resolve => setTimeout(resolve, 5));
  }
};

test("IndexedDB acceptance cannot delete a newer local fallback written before cleanup", async () => {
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
    await initialiseStorage();
    const base = structuredClone(store.records.get("app"));
    storage.values.set(K, JSON.stringify(base));
    loadLocalFallback();
    D.tasks.push({ id: "local", title: "Local" });

    store.control.holdAppPut = true;
    const pending = save();
    await waitFor(() => store.control.pendingAppPut);
    const concurrent = structuredClone(store.records.get("app"));
    concurrent.revision++;
    concurrent.savedAt++;
    concurrent.data.tasks.push({ id: "concurrent", title: "Concurrent fallback" });
    storage.values.set(K, JSON.stringify(concurrent));
    store.releaseAppPut();

    assert.equal(await pending, true);
    assert.equal(storage.values.get(K), JSON.stringify(concurrent), "cleanup preserves the newer fallback");
    await waitFor(() => D.tasks.some(task => task.id === "concurrent"));
    assert.deepEqual(new Set(D.tasks.map(task => task.id)), new Set(["base", "local", "concurrent"]));
  } finally {
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
