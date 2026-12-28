import { test } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD } from "../js/core.js";
import { initialiseStorage, save, setSyncHandlers, startSync, hasPrev } from "../js/state.js";

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (predicate, label) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 2000) throw new Error("Timed out waiting for " + label);
    await delay(10);
  }
};

test("local-storage fallback saves notify peers and apply the latest remote envelope (AUD-024)", async () => {
  const values = new Map();
  const descriptors = new Map(["window", "indexedDB", "localStorage"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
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
    setD(fresh({}));
    values.set(K + "-before-import", JSON.stringify({ savedAt: 1, data: fresh({ tasks: [{ id: "safe", title: "Safety copy" }] }) }));
    let after = 0;
    setSyncHandlers(() => true, () => { after++; });
    await initialiseStorage();
    assert.equal(hasPrev(), true, "local fallback reloads the pre-import safety copy");
    const local = startSync(), notifications = [];
    assert.ok(local);
    remote = new BroadcastChannel("perkylater-sync");
    remote.onmessage = event => notifications.push(event.data);

    D.tasks.push({ id: "local", title: "Local" });
    assert.equal(await save(), true);
    await waitFor(() => notifications.length >= 1, "local-storage save notification");
    const notice = notifications.at(-1);
    assert.equal(notice.type, "saved");
    assert.equal(typeof notice.senderId, "string");
    assert.equal(typeof notice.savedAt, "number");

    remote.postMessage(notice);
    await delay(40);
    assert.equal(after, 0);

    const remoteData = structuredClone(D);
    remoteData.tasks = [{ id: "remote", title: "Remote" }];
    const savedAt = Date.now() + 1;
    values.set(K, JSON.stringify({ savedAt, data: remoteData }));
    remote.postMessage({ type: "saved", savedAt, senderId: "remote-tab" });
    await waitFor(() => after === 1, "local-storage remote application");
    assert.equal(D.tasks[0].id, "remote");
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
