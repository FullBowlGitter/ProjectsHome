import { test } from "node:test";
import assert from "node:assert/strict";
import { dataView } from "../js/data-view.js";

async function withBrowser(storage, run) {
  const names = ["navigator", "document", "console", "screen", "innerWidth", "innerHeight"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const output = { textContent: "" }, warnings = [];
  const document = { querySelector: selector => selector === "#persistent-storage-status" ? output : null };
  const values = {
    navigator: { storage },
    document,
    console: { ...console, warn: (...args) => warnings.push(args) },
    screen: { width: 375, height: 812 },
    innerWidth: 375,
    innerHeight: 812,
  };
  for (const [name, value] of Object.entries(values)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try {
    return await run({ output, warnings, request: (...args) => import("../js/data-view.js").then(module => module.requestPersistentStorage(...args)), render: () => dataView() });
  } finally {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

test("Backup exposes a polite persistent-storage status region (PL-013)", async () => withBrowser({}, async ({ render }) => {
  const html = render();
  assert.match(html, /<p id="persistent-storage-status" class="mute" role="status">Checking persistent storage…<\/p>/);
}));

test("persistent-storage granted and denied outcomes update Backup with backup guidance (PL-013)", async () => {
  for (const [granted, status, pattern] of [[true, "granted", /Persistent storage is granted.*backups/i], [false, "denied", /Persistent storage is not granted.*backups/i]]) {
    await withBrowser({ persist: async () => granted }, async ({ output, request, render }) => {
      assert.equal(await request(), status);
      assert.match(output.textContent, pattern);
      assert.ok(render().includes(output.textContent));
    });
  }
});

test("persistent-storage rejection is logged and exposed without blocking callers (PL-013)", async () => withBrowser({ persist: async () => { throw new Error("permission failure"); } }, async ({ output, warnings, request, render }) => {
  assert.equal(await request(), "error");
  assert.match(output.textContent, /status is unavailable.*backups/i);
  assert.ok(render().includes(output.textContent));
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0][0], "Persistent storage request failed.");
  assert.match(String(warnings[0][1]), /permission failure/);
}));

test("unsupported persistent storage explains the backup fallback (PL-013)", async () => withBrowser({}, async ({ output, warnings, request }) => {
  assert.equal(await request(), "unsupported");
  assert.match(output.textContent, /not supported.*backups/i);
  assert.deepEqual(warnings, []);
}));

test("pending persistent-storage requests leave Backup usable and settle later (PL-013)", async () => {
  let release;
  await withBrowser({ persist: () => new Promise(resolve => { release = resolve; }) }, async ({ output, request }) => {
    let settled = false;
    const pending = request().then(result => { settled = true; return result; });
    for (let index = 0; index < 10 && !release; index++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof release, "function");
    assert.equal(settled, false);
    assert.equal(output.textContent, "Checking persistent storage…");
    release(false);
    assert.equal(await pending, "denied");
    assert.match(output.textContent, /not granted/);
  });
});

test("an older persistence request cannot overwrite a newer result (PL-013)", async () => {
  let releaseFirst;
  const storage = { persist: () => new Promise(resolve => { releaseFirst = resolve; }) };
  await withBrowser(storage, async ({ request, output }) => {
    const first = request();
    for (let index = 0; index < 10 && !releaseFirst; index++) await new Promise(resolve => setImmediate(resolve));
    assert.equal(typeof releaseFirst, "function");
    storage.persist = async () => true;
    assert.equal(await request(), "granted");
    releaseFirst(false);
    assert.equal(await first, "granted");
    assert.match(output.textContent, /Persistent storage is granted/);
  });
});
