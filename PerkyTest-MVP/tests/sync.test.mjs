import { test } from "node:test";
import assert from "node:assert/strict";
import { D, fresh, setD } from "../js/core.js";
import { initialiseStorage, save, setSyncHandlers, startSync } from "../js/state.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (predicate, label) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for " + label);
    await delay(10);
  }
};
const fakeIndexedDB = () => {
  const records = new Map();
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
          records.set(key, structuredClone(value));
          queueMicrotask(() => tx.oncomplete?.());
        },
      });
      return tx;
    },
  };
  return {
    records,
    indexedDB: {
      open() {
        const request = {};
        queueMicrotask(() => { request.result = db; request.onupgradeneeded?.(); request.onsuccess?.(); });
        return request;
      },
    },
  };
};

test("BroadcastChannel sync notifies saves, ignores self, applies remote state, and protects dirty sheets (AUD-024)", async () => {
  const store = fakeIndexedDB(), values = new Map();
  const descriptors = new Map(["window", "indexedDB", "localStorage"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  let remote;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: store.indexedDB });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key),
      },
    });
    setD(fresh({}));
    let after = 0;
    setSyncHandlers(() => true, () => { after++; });
    await initialiseStorage();
    const local = startSync(), notifications = [];
    assert.ok(local);
    remote = new BroadcastChannel("perkylate-sync");
    remote.onmessage = event => notifications.push(event.data);
    D.tasks.push({ id: "local", title: "Local" });
    assert.equal(await save(), true);
    await waitFor(() => notifications.length >= 2, "save notifications");
    const notice = notifications.at(-1);
    assert.equal(notice.type, "saved");
    assert.equal(typeof notice.senderId, "string");
    assert.equal(typeof notice.savedAt, "number");
    remote.postMessage(notice);
    remote.postMessage(null);
    remote.postMessage({ type: "saved", senderId: "remote-tab", savedAt: "invalid" });
    remote.postMessage({ type: "other", senderId: "remote-tab", savedAt: Date.now() });
    await delay(40);
    assert.equal(after, 0);

    const remoteData = structuredClone(D);
    remoteData.tasks = [{ id: "remote", title: "Remote" }];
    store.records.set("app", { savedAt: Date.now() + 1, data: remoteData });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 1, senderId: "remote-tab" });
    await waitFor(() => after === 1, "remote application");
    assert.equal(D.tasks[0].id, "remote");

    let allow = false, before = 0;
    after = 0;
    setSyncHandlers(() => { before++; return allow; }, () => { after++; });
    const skipped = structuredClone(D);
    skipped.tasks = [{ id: "skipped", title: "Skipped" }];
    store.records.set("app", { savedAt: Date.now() + 2, data: skipped });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 2, senderId: "remote-tab" });
    await waitFor(() => before === 1, "dirty-sheet guard");
    assert.equal(D.tasks[0].id, "remote");
    assert.equal(after, 0);
    allow = true;
    const accepted = structuredClone(skipped);
    accepted.tasks = [{ id: "accepted", title: "Accepted" }];
    store.records.set("app", { savedAt: Date.now() + 3, data: accepted });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 3, senderId: "remote-tab" });
    await waitFor(() => after === 1, "accepted remote application");
    assert.equal(D.tasks[0].id, "accepted");

    let active = 0, maximumActive = 0, applied = 0;
    setSyncHandlers(async () => {
      active++;
      maximumActive = Math.max(maximumActive, active);
      await delay(20);
      active--;
      return true;
    }, () => { applied++; });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 4, senderId: "remote-tab" });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 5, senderId: "remote-tab" });
    await waitFor(() => applied === 2, "serialized remote applications");
    assert.equal(maximumActive, 1);
    local.close();
  } finally {
    remote?.close();
    startSync()?.close();
    setSyncHandlers(() => true, () => {});
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
