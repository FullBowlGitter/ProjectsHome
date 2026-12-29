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

test("remote sync retries overlapping local saves and aborts after total persistence failure (AUD-024)", async () => {
  const records = new Map(), values = new Map();
  let holdReads = false, pendingRead = null, failWrites = false, failLocal = false, reads = 0;
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    transaction(store, mode) {
      const tx = {};
      tx.objectStore = () => ({
        get(key) {
          const request = {}, result = structuredClone(records.get(key));
          reads++;
          if (holdReads && mode === "readonly") pendingRead = () => { request.result = result; request.onsuccess?.(); };
          else queueMicrotask(() => { request.result = result; request.onsuccess?.(); });
          return request;
        },
        put(value, key) {
          if (!failWrites) records.set(key, structuredClone(value));
          queueMicrotask(() => {
            if (failWrites) { tx.error = new Error("Forced write failure"); tx.onerror?.(); }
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
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const descriptors = new Map(["window", "indexedDB", "localStorage", "document", "setTimeout"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  let remote;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, writable: true, value: indexedDB });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => { if (failLocal) throw new Error("Forced local failure"); values.set(key, String(value)); },
        removeItem: key => values.delete(key),
      },
    });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    setD(fresh({}));
    let after = 0, before = 0;
    setSyncHandlers(() => { before++; return true; }, () => { after++; });
    await initialiseStorage();
    await delay(20);
    const local = startSync();
    assert.ok(local);
    remote = new BroadcastChannel("perkylater-sync");

    const remoteOld = structuredClone(D);
    remoteOld.tasks = [{ id: "remote-old", title: "Remote old" }];
    records.set("app", { savedAt: Date.now() + 1, data: remoteOld });
    holdReads = true;
    const initialReads = reads;
    remote.postMessage({ type: "saved", savedAt: Date.now() + 1, senderId: "remote-tab" });
    await waitFor(() => pendingRead, "held remote read");
    D.tasks.push({ id: "local-new", title: "Local new" });
    assert.equal(await save(), true);
    const releaseFirst = pendingRead;
    pendingRead = null; holdReads = false; releaseFirst();
    await waitFor(() => after === 1, "overlapping-save retry");
    assert.deepEqual(new Set(D.tasks.map(task => task.id)), new Set(["remote-old", "local-new"]));
    assert.deepEqual(new Set(records.get("app").data.tasks.map(task => task.id)), new Set(["remote-old", "local-new"]));
    assert.equal(before, 0, "a stale read is discarded before the sheet guard");
    assert.equal(after, 1, "the overlapping local merge renders once");
    assert.ok(reads >= initialReads + 2);

    const remoteSecond = structuredClone(records.get("app").data);
    remoteSecond.tasks = [{ id: "remote-second", title: "Remote second" }];
    records.set("app", { savedAt: Date.now() + 10, data: remoteSecond });
    holdReads = true;
    remote.postMessage({ type: "saved", savedAt: Date.now() + 10, senderId: "remote-tab" });
    await waitFor(() => pendingRead, "second held remote read");
    D.tasks.push({ id: "unsaved-local", title: "Unsaved local" });
    failWrites = true; failLocal = true;
    Object.defineProperty(globalThis, "setTimeout", { configurable: true, writable: true, value: () => 1 });
    let result;
    try { result = await save(); } finally {
      const descriptor = descriptors.get("setTimeout");
      if (descriptor) Object.defineProperty(globalThis, "setTimeout", descriptor);
      else delete globalThis.setTimeout;
    }
    assert.equal(result, false);
    const releaseSecond = pendingRead;
    pendingRead = null; holdReads = false; releaseSecond();
    await waitFor(() => before === 1, "failed-save guard");
    await delay(20);
    assert.equal(after, 1);
    assert.deepEqual(new Set(D.tasks.map(x => x.id)), new Set(["remote-old", "local-new", "unsaved-local"]));
    assert.equal(records.get("app").data.tasks[0].id, "remote-second");
  } finally {
    failWrites = false; failLocal = false;
    remote?.close();
    startSync()?.close();
    setSyncHandlers(() => true, () => {});
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
