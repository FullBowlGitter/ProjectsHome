import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, saveBeforeImport, getBeforeImport, clearBeforeImport, clearRecoveryData, clearAllData, startSync } from "../js/state.js";
import { idbMock, lockMock } from "./idb-mock.mjs";
import { storageMock } from "./storage-mock.mjs";

test("pre-import safety copies are durable, newest after reload, and failure is non-destructive (PL-004)", async () => {
  const store = idbMock(), storage = storageMock();
  const names = ["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel { postMessage() {} close() {} }
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: store.indexedDB });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { locks: lockMock() } });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });
    setD(fresh({ tasks: [{ id: "previous", title: "Previous" }] }));
    await initialiseStorage();

    store.control.holdBeforeImport = true;
    let completed = false;
    const pending = saveBeforeImport().then(result => { completed = true; return result; });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(completed, false, "success waits for the IndexedDB transaction");
    store.releaseBeforeImport();
    assert.equal(await pending, true);
    assert.equal((await getBeforeImport()).tasks[0].id, "previous");

    store.control.failKeys.add("before-import");
    D.tasks.push({ id: "local", title: "Local fallback" });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(await saveBeforeImport(), true, "a durable local fallback is sufficient");
    const localEntry = JSON.parse(storage.values.get(K + "-before-import"));
    assert.ok(localEntry.data.tasks.some(task => task.id === "local"));
    assert.equal(store.records.get("before-import").data.tasks.some(task => task.id === "local"), false);

    await initialiseStorage();
    const recovered = await getBeforeImport();
    assert.ok(recovered.tasks.some(task => task.id === "local"), "the newer local safety copy wins after reload");

    const setItem = storage.setItem;
    storage.setItem = function (key, value) {
      if (key === K + "-before-import") throw new Error("Quota exceeded");
      return setItem.call(this, key, value);
    };
    D.tasks.push({ id: "untouched", title: "Untouched" });
    const before = JSON.stringify(D);
    assert.equal(await saveBeforeImport(), false, "dual storage failure is reported");
    assert.equal(JSON.stringify(D), before);
    const earlier = await getBeforeImport();
    assert.ok(earlier.tasks.some(task => task.id === "local"), "the earlier durable copy remains available");
    assert.equal(earlier.tasks.some(task => task.id === "untouched"), false, "a failed copy does not replace the earlier snapshot");
  } finally {
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test("clearBeforeImport waits for IndexedDB deletion and preserves an aborted snapshot (P2-AUD-003)", async () => {
  const store = idbMock(), storage = storageMock();
  const names = ["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel { postMessage() {} close() {} }
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: store.indexedDB });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { locks: lockMock() } });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });
    setD(fresh({ tasks: [{ id: "private", title: "Private" }] }));
    await initialiseStorage();
    assert.equal(await saveBeforeImport(), true);
    store.control.abortKeys.add("before-import");
    assert.equal(await clearBeforeImport(), false);
    assert.equal((await getBeforeImport()).tasks[0].id, "private");
    store.control.abortKeys.delete("before-import");
    assert.equal(await clearBeforeImport(), true);
    assert.equal(await getBeforeImport(), null);
  } finally {
    store.control.abortKeys.clear();
    await clearBeforeImport();
    await new Promise(resolve => setTimeout(resolve, 0));
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test("recovery cleanup verifies every backend and preserves partial remnants for Retry (P2-AUD-003)", async () => {
  const store = idbMock(), storage = storageMock();
  const names = ["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel { postMessage() {} close() {} }
  const removeItem = storage.removeItem;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: store.indexedDB });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { locks: lockMock() } });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });
    setD(fresh({ tasks: [{ id: "private", title: "Private" }] }));
    await initialiseStorage();
    assert.equal(await saveBeforeImport(), true);
    storage.setItem(K + "-before-import", JSON.stringify(store.records.get("before-import")));
    store.records.set("app-corrupt", "raw IndexedDB corrupt data");
    store.records.set("sync-conflict", { private: "IndexedDB conflict" });
    storage.setItem(K + "-corrupt", "raw local corrupt data");
    storage.setItem(K + "-sync-conflict", "private local conflict");
    store.control.abortKeys.add("before-import");
    store.control.keepKeys.add("app-corrupt");
    storage.removeItem = function (key) {
      if (key === K + "-sync-conflict") throw new Error("Denied");
      return removeItem.call(this, key);
    };
    assert.equal(await clearRecoveryData(), false);
    assert.equal(store.records.has("before-import"), true);
    assert.equal(store.records.has("app-corrupt"), true);
    assert.equal(store.records.has("sync-conflict"), false);
    assert.equal(storage.values.has(K + "-before-import"), false);
    assert.equal(storage.values.has(K + "-corrupt"), false);
    assert.equal(storage.values.get(K + "-sync-conflict"), "private local conflict");
    assert.equal((await getBeforeImport()).tasks[0].id, "private");
    store.control.abortKeys.clear();store.control.keepKeys.clear();storage.removeItem = removeItem;
    assert.equal(await clearRecoveryData(), true);
    for (const key of ["before-import", "app-corrupt", "sync-conflict"]) assert.equal(store.records.has(key), false, key);
    for (const key of [K + "-before-import", K + "-corrupt", K + "-sync-conflict"]) assert.equal(storage.values.has(key), false, key);
    assert.equal(await getBeforeImport(), null);
    store.records.set("app", { savedAt: 1, data: fresh({}) });
    storage.setItem(K, "main data");
    store.control.abortKeys.add("app");
    storage.removeItem = function (key) {
      if (key === K) throw new Error("Denied");
      return removeItem.call(this, key);
    };
    assert.equal(await clearAllData(), false);
    assert.equal(store.records.has("app"), true);
    assert.equal(storage.values.get(K), "main data");
    store.control.abortKeys.clear();storage.removeItem = removeItem;
    assert.equal(await clearAllData(), true);
    assert.equal(store.records.has("app"), false);
    assert.equal(storage.values.has(K), false);
  } finally {
    store.control.abortKeys.clear();store.control.keepKeys.clear();storage.removeItem = removeItem;
    await clearAllData();
    startSync()?.close();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
