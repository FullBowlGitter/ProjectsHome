import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD, pushUndo, snapshotCollection } from "../js/core.js";
import { undoDepth } from "../js/undo.js";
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
const fakeIndexedDB = () => {
  const records = new Map();
  let writes = 0;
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
          writes++;
          records.set(key, structuredClone(value));
          queueMicrotask(() => tx.oncomplete?.());
        },
      });
      return tx;
    },
  };
  return {
    records,
    get writes() { return writes; },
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
  const descriptors = new Map(["window", "indexedDB", "localStorage", "navigator"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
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
    Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { locks: lockMock() } });
    const migrated = fresh({ tasks: [{ id: "migrated", title: "Migrated" }] });
    values.set(K, JSON.stringify({ savedAt: 1, data: migrated }));
    setD(fresh({}));
    D.localOnly = { stale: true };
    let after = 0;
    setSyncHandlers(() => true, () => { after++; });
    await initialiseStorage();
    assert.equal(store.writes, 1, "startup migration persists exactly once");
    assert.equal(D.tasks[0].id, "migrated");
    assert.equal(values.has(K), false, "successful migration removes the local fallback");
    assert.equal(Object.hasOwn(D, "localOnly"), false, "hydration replaces stale local keys");
    values.set(K, JSON.stringify({ savedAt: 0, data: fresh({ tasks: [{ id: "stale", title: "Stale" }] }) }));
    await initialiseStorage();
    assert.equal(store.writes, 1, "an unchanged restart performs no write");
    assert.equal(values.has(K), false, "an IndexedDB winner removes an older local fallback without another write");
    assert.equal(D.tasks[0].id, "migrated", "the newer IndexedDB envelope remains authoritative");
    const local = startSync(), notifications = [];
    assert.ok(local);
    remote = new BroadcastChannel("perkylater-sync");
    remote.onmessage = event => notifications.push(event.data);
    await delay(20);
    assert.equal(notifications.length, 0, "startup does not broadcast");
    assert.equal(store.writes, 1, "startup does not write again while idle");
    D.tasks.push({ id: "local", title: "Local" });
    assert.equal(await save(), true);
    await waitFor(() => notifications.length >= 1, "save notifications");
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
    delete remoteData.notes;
    D.localOnly = { stale: true };
    pushUndo(snapshotCollection("tasks"));
    assert.equal(undoDepth(), 1);
    store.records.set("app", { savedAt: Date.now() + 1, data: remoteData });
    remote.postMessage({ type: "saved", savedAt: Date.now() + 1, senderId: "remote-tab" });
    await waitFor(() => after === 1, "remote application");
    assert.equal(D.tasks[0].id, "remote");
    assert.equal(undoDepth(), 0, "remote state invalidates stale undo snapshots");
    assert.equal(Object.hasOwn(D, "localOnly"), true, "remote application preserves non-conflicting local changes");
    assert.deepEqual(D.notes, [], "remote state is normalized");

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
    const firstData = structuredClone(accepted);
    firstData.tasks = [{ id: "remote-4", title: "remote-4" }];
    const firstSavedAt = Date.now() + 4;
    store.records.set("app", { savedAt: firstSavedAt, data: firstData });
    remote.postMessage({ type: "saved", savedAt: firstSavedAt, senderId: "remote-tab" });
    await waitFor(() => applied === 1, "first serialized remote application");
    const secondData = structuredClone(accepted);
    secondData.tasks = [{ id: "remote-5", title: "remote-5" }];
    const secondSavedAt = Date.now() + 5;
    store.records.set("app", { savedAt: secondSavedAt, data: secondData });
    remote.postMessage({ type: "saved", savedAt: secondSavedAt, senderId: "remote-tab" });
    await waitFor(() => applied === 2, "serialized remote applications");
    assert.equal(maximumActive, 1);

    D.tasks.push({ id: "snapshot", title: "Snapshot" });
    const pendingSave = save();
    D.tasks.push({ id: "later-mutation", title: "Not in this save" });
    assert.equal(await pendingSave, true);
    const persistedIds = store.records.get("app").data.tasks.map(task => task.id);
    assert.ok(persistedIds.includes("snapshot"));
    assert.equal(persistedIds.includes("later-mutation"), false, "queued saves isolate their payload");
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
