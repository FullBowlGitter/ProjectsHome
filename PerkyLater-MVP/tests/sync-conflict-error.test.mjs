import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, save, setConflictHandler, startSync } from "../js/state.js";
import { idbMock } from "./idb-mock.mjs";
import { storageMock } from "./storage-mock.mjs";

test("conflict resolution errors never bypass the conflict through fallback storage", async () => {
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
    setD(fresh({ tasks: [{ id: "shared", title: "Base", done: false }] }));
    await initialiseStorage();
    const remote = structuredClone(store.records.get("app"));
    remote.revision++;
    remote.savedAt++;
    remote.data.tasks[0].title = "Remote";
    store.records.set("app", remote);
    D.tasks[0].title = "Local";
    setConflictHandler(() => { throw new Error("Forced conflict UI failure"); });

    assert.equal(await save(), false);
    assert.deepEqual(store.records.get("app"), remote, "the remote revision is not overwritten");
    assert.equal(storage.values.has(K), false, "fallback storage cannot bypass explicit conflict resolution");
    assert.equal(D.tasks[0].title, "Local", "the local working copy remains available");
  } finally {
    setConflictHandler(null);
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
