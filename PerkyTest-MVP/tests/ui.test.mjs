import { test } from "node:test";
import assert from "node:assert/strict";
import { markSheetDirty, addIng, WAKE, wakeOn, wakeStop } from "../js/ui.js";

test("custom sheet mutations mark an open sheet dirty and tolerate no sheet (AUD-006)", () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const sheet = { dataset: {} };
  try {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { querySelector: selector => selector === ".sheet" ? sheet : null },
    });
    markSheetDirty();
    assert.equal(sheet.dataset.dirty, "1");
    let inserted = "";
    const button = {
      previousElementSibling: { insertAdjacentHTML: (position, html) => { inserted = position + html; } },
      parentNode: { querySelector: () => "" },
    };
    addIng(button);
    assert.ok(inserted.startsWith("beforeend"));
    assert.ok(inserted.includes("Ingredient"));
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { querySelector: () => null },
    });
    assert.doesNotThrow(() => markSheetDirty());
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
  }
});

const makeWakeLock = () => {
  const listeners = {};
  return {
    released: 0,
    addEventListener(type, handler) { listeners[type] = handler; },
    async release() {
      this.released++;
      if (listeners.release) listeners.release();
    },
  };
};

async function withWakeHarness(run) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  wakeStop();
  WAKE.pending = false;
  const documentMock = { hidden: false }, pending = [];
  let requests = 0;
  const navigatorMock = {
    wakeLock: {
      request: () => {
        requests++;
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      },
    },
  };
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: documentMock });
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: navigatorMock });
  WAKE.min = 3;
  WAKE.until = Date.now() + 60000;
  try {
    await run({ document: documentMock, pending, get requests() { return requests; } });
  } finally {
    wakeStop();
    WAKE.pending = false;
    WAKE.until = 0;
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
}

test("wakeOn deduplicates rapid requests and wakeStop releases the sentinel (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const first = wakeOn(), second = wakeOn();
    assert.equal(harness.requests, 1);
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await Promise.all([first, second]);
    assert.equal(WAKE.lock, lock);
    assert.equal(WAKE.pending, false);
    assert.equal(lock.released, 0);
    wakeStop();
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
  });
});

test("wakeOn releases a sentinel that resolves after wakeStop (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const request = wakeOn();
    assert.equal(harness.requests, 1);
    wakeStop();
    assert.equal(WAKE.min, 0);
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await request;
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
    assert.equal(WAKE.pending, false);
  });
});

test("wakeOn releases a sentinel that resolves while the document is hidden (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const request = wakeOn();
    harness.document.hidden = true;
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await request;
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
    assert.equal(WAKE.pending, false);
  });
});
