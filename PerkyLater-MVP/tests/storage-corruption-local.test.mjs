import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { BAD, badPreserved, initialiseStorage, loadLocalFallback, save, setBAD } from "../js/state.js";
import { storageMock } from "./storage-mock.mjs";

const sentinel = () => fresh({ tasks: [{ id: "sentinel", title: "Sentinel" }] });

test("local startup preserves and refuses malformed stored data without saving or broadcasting", async () => {
  const descriptors = new Map(["window", "indexedDB", "localStorage", "document", "navigator", "BroadcastChannel"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const storage = storageMock(), messages = [];
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class Channel {
    postMessage(message) { messages.push(message); }
    close() {}
  }
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storage });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: {} });
    Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, writable: true, value: Channel });
    delete globalThis.indexedDB;

    const fixtures = [
      "{",
      JSON.stringify({ savedAt: "invalid", data: fresh({}) }),
      JSON.stringify({ savedAt: 1, revision: -1, data: fresh({}) }),
      JSON.stringify({ savedAt: 1, data: fresh({ tasks: "bad" }) }),
      JSON.stringify({ savedAt: 1, data: fresh({ events: [{ title: "Event", date: "2026-02-30" }] }) }),
      JSON.stringify({ savedAt: 1, data: fresh({ tasks: [null] }) }),
    ];
    for (const raw of fixtures) {
      setBAD(null);
      setD(sentinel());
      storage.values.clear();
      storage.values.set(K, raw);
      messages.length = 0;
      loadLocalFallback();
      await initialiseStorage();
      assert.notEqual(BAD, null, raw);
      assert.equal(storage.values.get(K), raw, "the source record is untouched");
      assert.equal(storage.values.get(K + "-corrupt"), raw, "the exact raw record is recoverable");
      assert.equal(D.tasks[0].id, "sentinel", "corrupt data is not hydrated");
      assert.equal(await save(), false, "saves are paused");
      assert.equal(storage.values.get(K), raw, "a paused save cannot overwrite the source");
      assert.equal(messages.length, 0, "corrupt startup does not broadcast");
    }

    setBAD(null);
    setD(sentinel());
    storage.values.clear();
    const raw = JSON.stringify({ savedAt: 1, data: fresh({ tasks: "bad" }) });
    storage.values.set(K, raw);
    const setItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === K + "-corrupt") throw new Error("Forced recovery-write failure");
      setItem(key, value);
    };
    loadLocalFallback();
    await initialiseStorage();
    assert.notEqual(BAD, null);
    assert.equal(badPreserved, false, "a failed recovery write is not reported as durable");
    assert.equal(storage.values.get(K), raw);
    assert.equal(await save(), false);
    storage.setItem = setItem;

    for (const data of [fresh({ tasks: [{ id: "current", title: "Current" }] }), fresh({ tasks: [{ id: "legacy", title: "Legacy", tags: "one, two" }] })]) {
      setBAD(null);
      setD(sentinel());
      storage.values.clear();
      storage.values.set(K, JSON.stringify(data));
      loadLocalFallback();
      await initialiseStorage();
      assert.equal(BAD, null);
      assert.equal(D.tasks[0].title, data.tasks[0].title);
      assert.equal(JSON.parse(storage.values.get(K)).data.tasks[0].id, data.tasks[0].id);
    }
  } finally {
    setBAD(null);
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
