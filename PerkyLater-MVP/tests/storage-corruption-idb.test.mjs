import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { BAD, badPreserved, badSchema, initialiseStorage, loadLocalFallback, save, setBAD } from "../js/state.js";
import { storageMock } from "./storage-mock.mjs";

const sentinel = () => fresh({ tasks: [{ id: "sentinel", title: "Sentinel" }] });

test("IndexedDB startup preserves and refuses malformed stored data without saving or broadcasting", async () => {
  const records = new Map(), writes = [], messages = [], storage = storageMock();
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    transaction(store, mode) {
      const tx = { mode, abort() { tx.onabort?.(); } };
      tx.objectStore = () => ({
        get(key) {
          const request = {};
          queueMicrotask(() => { request.result = structuredClone(records.get(key)); request.onsuccess?.(); });
          return request;
        },
        put(value, key) {
          writes.push({ key, value: structuredClone(value) });
          records.set(key, structuredClone(value));
          queueMicrotask(() => tx.oncomplete?.());
        },
        delete(key) {
          writes.push({ key, deleted: true });
          records.delete(key);
          queueMicrotask(() => tx.oncomplete?.());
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
  const descriptors = new Map(["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel {
    postMessage(message) { messages.push(message); }
    close() {}
  }
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: indexedDB });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: {} });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });

    const fixtures = [
      "{",
      42,
      [],
      { savedAt: "invalid", data: fresh({}) },
      { savedAt: 1, revision: -1, data: fresh({}) },
      { savedAt: 1, data: fresh({ tasks: "bad" }) },
      { savedAt: 1, data: fresh({ events: [{ title: "Event", date: "2026-02-30" }] }) },
      { savedAt: 1, data: fresh({ tasks: [null] }) },
    ];
    for (const raw of fixtures) {
      setBAD(null);
      setD(sentinel());
      records.clear(); writes.length = 0; messages.length = 0; storage.values.clear();
      records.set("app", structuredClone(raw));
      loadLocalFallback();
      await initialiseStorage();
      assert.notEqual(BAD, null, JSON.stringify(raw));
      assert.deepEqual(records.get("app"), raw, "the source record is untouched");
      assert.deepEqual(records.get("app-corrupt"), raw, "the exact raw record is recoverable");
      assert.equal(writes.some(write => write.key === "app"), false, "startup does not overwrite the source");
      assert.equal(D.tasks[0].id, "sentinel", "corrupt data is not hydrated");
      assert.equal(await save(), false, "saves are paused");
      assert.equal(writes.some(write => write.key === "app"), false, "a paused save cannot overwrite the source");
      assert.equal(messages.length, 0, "corrupt startup does not broadcast");
    }

    setBAD(null);
    setD(sentinel());
    records.clear(); writes.length = 0; messages.length = 0; storage.values.clear();
    const idbRaw = { savedAt: 1, data: fresh({ tasks: "idb-bad" }) };
    const localRaw = JSON.stringify({ savedAt: 2, data: fresh({ tasks: "local-bad" }) });
    records.set("app", structuredClone(idbRaw));
    storage.values.set(K, localRaw);
    loadLocalFallback();
    await initialiseStorage();
    assert.notEqual(BAD, null);
    assert.equal(badPreserved, true);
    assert.deepEqual(records.get("app"), idbRaw);
    assert.deepEqual(records.get("app-corrupt"), idbRaw);
    assert.equal(storage.values.get(K), localRaw);
    assert.equal(storage.values.get(K + "-corrupt"), localRaw);
    assert.equal(writes.some(write => write.key === "app"), false);
    assert.equal(messages.length, 0);

    setBAD(null);
    setD(sentinel());
    records.clear(); writes.length = 0; messages.length = 0; storage.values.clear();
    const newer = { savedAt: 1, revision: 7, data: fresh({ settings: { schemaVersion: 999 } }) };
    records.set("app", structuredClone(newer));
    loadLocalFallback();
    await initialiseStorage();
    assert.notEqual(BAD, null);
    assert.equal(badSchema, 999);
    assert.deepEqual(records.get("app"), newer);
    assert.deepEqual(records.get("app-corrupt"), newer);
    assert.equal(writes.some(write => write.key === "app"), false);
    assert.equal(messages.length, 0);
    assert.equal(await save(), false);

    const valid = [
      fresh({ tasks: [{ id: "legacy", title: "Legacy", tags: "one, two" }] }),
      { savedAt: 10, revision: 3, data: fresh({ tasks: [{ id: "current", title: "Current" }] }) },
      { savedAt: 5, revision: 1, data: fresh({ settings: { schemaVersion: 3 }, tasks: [{ id: "older", title: "Older", tags: "one, two" }] }) },
    ];
    for (const raw of valid) {
      setBAD(null);
      setD(sentinel());
      records.clear(); writes.length = 0; messages.length = 0; storage.values.clear();
      records.set("app", structuredClone(raw));
      loadLocalFallback();
      await initialiseStorage();
      assert.equal(BAD, null);
      assert.equal(badSchema, null);
      assert.equal(D.settings.schemaVersion, 4);
      assert.equal(D.tasks[0].title, raw.data?.tasks?.[0]?.title || raw.tasks[0].title);
      assert.equal(records.get("app").data.tasks[0].id, raw.data?.tasks?.[0]?.id || raw.tasks[0].id);
      const writeCount = writes.length;
      setD(sentinel());
      await initialiseStorage();
      assert.equal(writes.length, writeCount, "a valid restart is idempotent");
    }
  } finally {
    setBAD(null);
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
