import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, save, setConflictHandler, startSync } from "../js/state.js";
import { idbMock } from "./idb-mock.mjs";
import { storageMock } from "./storage-mock.mjs";

const waitFor = async predicate => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for the held IndexedDB commit");
    await new Promise(resolve => setTimeout(resolve, 5));
  }
};

test("later-edit conflict preservation failure is not acknowledged as a successful save", async () => {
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
    D.tasks[0].title = "Snapshot";
    D.tasks[0].done = true;
    setConflictHandler(() => "remote");
    store.control.holdAppPut = true;
    const pending = save();
    await waitFor(() => store.control.pendingAppPut);

    store.control.failKeys.add("sync-conflict");
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === K + "-sync-conflict") throw new Error("Forced local conflict-copy failure");
      setItem(key, value);
    };
    D.tasks[0].title = "Later";
    store.releaseAppPut();

    assert.equal(await pending, false);
    assert.equal(D.tasks[0].title, "Later", "the later working edit remains in memory");
    assert.equal(store.records.get("app").data.tasks[0].title, "Remote", "only the confirmed snapshot was committed");
    assert.equal(store.records.get("app").data.tasks[0].done, true);
    assert.equal(storage.values.has(K), false, "a committed acceptance error does not fall back to another backend");
  } finally {
    setConflictHandler(null);
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
