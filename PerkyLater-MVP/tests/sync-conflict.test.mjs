import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, resumeSync, save, setConflictHandler, setSyncHandlers, startSync } from "../js/state.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (predicate, label) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for " + label);
    await delay(10);
  }
};

test("revisioned saves queue dirty sheets, preserve conflicts, and honor resolution or cancellation", async () => {
  const values = new Map();
  const descriptors = new Map(["window", "indexedDB", "localStorage", "document"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  let remote;
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, writable: true, value: globalThis });
    delete globalThis.indexedDB;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key),
      },
    });
    Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { querySelector: selector => selector === "#toast" ? toastEl : null } });
    setD(fresh({ tasks: [{ id: "same", title: "Base", done: false }] }));
    await initialiseStorage();
    const initial = JSON.parse(values.get(K));
    assert.equal(initial.revision, 1);

    const secondData = structuredClone(initial.data);
    secondData.tasks[0].title = "Remote";
    const second = { savedAt: Date.now() + 1, revision: 2, data: secondData };
    values.set(K, JSON.stringify(second));
    let allow = false, before = 0, after = 0;
    setSyncHandlers(() => { before++; return allow; }, () => { after++; });
    startSync();
    remote = new BroadcastChannel("perkylater-sync");
    remote.postMessage({ type: "saved", savedAt: second.savedAt, revision: second.revision, senderId: "remote-tab" });
    await waitFor(() => before === 1, "dirty-sheet guard");
    assert.equal(D.tasks[0].title, "Base");
    assert.equal(after, 0);
    allow = true;
    await resumeSync();
    await waitFor(() => after === 1, "queued remote application");
    assert.equal(D.tasks[0].title, "Remote");

    const thirdData = structuredClone(secondData);
    thirdData.tasks[0].title = "Remote 3";
    thirdData.notes.push({ id: "remote-note", body: "Remote" });
    const third = { savedAt: Date.now() + 2, revision: 3, data: thirdData };
    values.set(K, JSON.stringify(third));
    D.tasks[0].title = "Local";
    D.tasks[0].done = true;
    D.notes.push({ id: "local-note", body: "Local" });
    let captured;
    setConflictHandler(details => { captured = details; return "remote"; });
    assert.equal(await save(), true);
    const resolved = JSON.parse(values.get(K));
    assert.equal(resolved.revision, 4);
    assert.equal(resolved.data.tasks[0].title, "Remote 3");
    assert.equal(resolved.data.tasks[0].done, true);
    assert.deepEqual(new Set(resolved.data.notes.map(note => note.id)), new Set(["remote-note", "local-note"]));
    assert.equal(captured.local.tasks[0].title, "Local");
    assert.equal(captured.remote.tasks[0].title, "Remote 3");
    const preserved = JSON.parse(values.get(K + "-sync-conflict"));
    assert.equal(preserved.local.tasks[0].title, "Local");
    assert.equal(preserved.remote.tasks[0].title, "Remote 3");

    const fifthData = structuredClone(resolved.data);
    fifthData.tasks[0].title = "Remote 5";
    const fifth = { savedAt: Date.now() + 3, revision: 5, data: fifthData };
    values.set(K, JSON.stringify(fifth));
    D.tasks[0].title = "Local 5";
    setConflictHandler(() => null);
    const beforeCancel = values.get(K);
    assert.equal(await save(), false);
    assert.equal(values.get(K), beforeCancel, "cancellation does not overwrite the remote revision");
    assert.equal(D.tasks[0].title, "Local 5", "cancellation preserves the local working copy");
    assert.equal(JSON.parse(values.get(K + "-sync-conflict")).remote.tasks[0].title, "Remote 5");
  } finally {
    remote?.close();
    startSync()?.close();
    setSyncHandlers(() => true, () => {});
    setConflictHandler(null);
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
