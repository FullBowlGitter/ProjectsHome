import { test } from "node:test";
import assert from "node:assert/strict";
import { markSheetDirty, addIng, WAKE, wakeOn, wakeStop, field, ingRow, msRow, attachDialogTrap, stackDialog, sheet } from "../js/ui.js";

function withDocument(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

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

test("custom form controls and repeaters have explicit accessible labels (AUD-003)", () => {
  const single = field({ k: "project", l: "Project", t: "ref", o: "projects" }, "");
  const singlePlus = field({ k: "area", l: "Area", t: "ref+", o: "areas" }, "");
  const multi = field({ k: "people", l: "Linked people", t: "mref", o: "people" }, []);
  for (const [html, id] of [[single, "f_project"], [singlePlus, "f_area"], [multi, "f_people"]]) {
    assert.ok(html.includes(`id="${id}_lbl"`));
    assert.ok(html.includes(`<summary aria-labelledby="${id}_lbl">`));
    assert.doesNotMatch(html, /<summary[^>]*tabindex/);
  }
  const days = field({ k: "days", l: "Repeat on", t: "days" }, [1]);
  assert.match(days, /^<fieldset class="lab"><legend>Repeat on<\/legend>/);
  const ingredient = ingRow({ t: "Rice", q: 2, u: "cups" }, "");
  for (const label of ["Ingredient name", "Quantity", "Unit"]) assert.ok(ingredient.includes(`aria-label="${label}"`));
  const checklist = msRow({ done: false, t: "Rinse" });
  assert.ok(checklist.includes('aria-label="Checklist item completed"'));
  assert.ok(checklist.includes('aria-label="Checklist item text"'));
});

test("dialog traps wrap focus, handle Escape only on top, and clean up listeners (AUD-002)", () => {
  const listeners = new Set(), dialogs = [];
  const doc = {
    activeElement: null,
    querySelectorAll: selector => selector === "#askov,#rec,.sheet" ? dialogs : [],
    addEventListener: (type, handler) => { if (type === "keydown") listeners.add(handler); },
    removeEventListener: (type, handler) => { if (type === "keydown") listeners.delete(handler); },
  };
  const control = (name, hidden = false, offsetParent = {}) => ({
    name, hidden, offsetParent,
    focus() { doc.activeElement = this; },
  });
  const dialog = controls => ({
    querySelectorAll: () => controls,
    focus() { doc.activeElement = this; },
  });
  withDocument(doc, () => {
    const s1 = control("s1"), s2 = control("s2");
    const a1 = control("a1"), a2 = control("a2");
    const sheetEl = dialog([s1, s2]);
    const askEl = dialog([control("hidden", true), control("collapsed", false, null), a1, a2]);
    const outside = control("outside");
    dialogs.push(sheetEl, askEl);
    let sheetEscapes = 0, askEscapes = 0;
    const detachSheet = attachDialogTrap(sheetEl, () => { sheetEscapes++; });
    const detachAsk = attachDialogTrap(askEl, () => { askEscapes++; });
    const dispatch = (key, shiftKey = false) => {
      const event = {
        key, shiftKey, defaultPrevented: false, propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
      };
      for (const handler of [...listeners]) handler(event);
      return event;
    };
    doc.activeElement = a2;
    assert.equal(dispatch("Tab").defaultPrevented, true);
    assert.equal(doc.activeElement, a1);
    dispatch("Tab", true);
    assert.equal(doc.activeElement, a2);
    doc.activeElement = outside;
    dispatch("Tab");
    assert.equal(doc.activeElement, a1);
    doc.activeElement = outside;
    dispatch("Tab", true);
    assert.equal(doc.activeElement, a2);
    const escape = dispatch("Escape");
    assert.equal(askEscapes, 1);
    assert.equal(sheetEscapes, 0);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(escape.propagationStopped, true);
    dialogs.pop();
    detachAsk();
    doc.activeElement = s2;
    dispatch("Escape");
    assert.equal(sheetEscapes, 1);
    detachSheet();
    assert.equal(listeners.size, 0);
    const empty = dialog([]);
    dialogs.push(empty);
    const detachEmpty = attachDialogTrap(empty);
    doc.activeElement = outside;
    dispatch("Tab");
    assert.equal(doc.activeElement, empty);
    detachEmpty();
    assert.equal(listeners.size, 0);
    dialogs.length = 0;
    const front = dialog([a1]), lower = dialog([s1]);
    front.style = { zIndex: "100" }; front.classList = { contains: () => false };
    lower.style = { zIndex: "5" }; lower.classList = { contains: () => true };
    dialogs.push(front, lower);
    let frontEscapes = 0, lowerEscapes = 0;
    const detachFront = attachDialogTrap(front, () => { frontEscapes++; });
    const detachLower = attachDialogTrap(lower, () => { lowerEscapes++; });
    dispatch("Escape");
    assert.equal(frontEscapes, 1);
    assert.equal(lowerEscapes, 0);
    detachFront(); detachLower();
    assert.equal(listeners.size, 0);
  });
});

test("new dialogs stack above existing sheets, Recovery, and Confirmation (AUD-002)", () => {
  const dialogs = [];
  const doc = { querySelectorAll: selector => selector === "#askov,#rec,.sheet" ? dialogs : [] };
  const make = (z, isSheet = false) => ({
    style: { zIndex: String(z) },
    classList: { contains: selector => isSheet && selector === "sheet" },
  });
  withDocument(doc, () => {
    const sheetEl = make(5, true); dialogs.push(sheetEl); stackDialog(sheetEl, 5);
    assert.equal(sheetEl.style.zIndex, "5");
    const askEl = make(100); dialogs.push(askEl); stackDialog(askEl, 100);
    assert.equal(askEl.style.zIndex, "100");
    const recoveryEl = make(99); dialogs.push(recoveryEl); stackDialog(recoveryEl, 99);
    assert.equal(recoveryEl.style.zIndex, "101");
    const confirmEl = make(100); dialogs.push(confirmEl); stackDialog(confirmEl, 100);
    assert.equal(confirmEl.style.zIndex, "102");
  });
});

test("in-place sheets refresh their title and intentionally replace removed focus (AUD-002)", () => {
  for (const [oldId, newId] of [["hprev", "hprev"], ["removed", "replacement"]]) {
    const doc = { activeElement: null, querySelector: selector => selector === ".sheet" ? cur : null };
    const oldControl = { id: oldId, isConnected: true };
    const newControl = { id: newId, hidden: false, offsetParent: {}, focus() { doc.activeElement = this; } };
    const title = { id: "" }, attributes = { "aria-labelledby": "stale-title" };
    const content = {
      html: "",
      set innerHTML(value) { this.html = value; oldControl.isConnected = false; },
    };
    const cur = {
      dataset: { tag: "hist" }, firstElementChild: content,
      contains(el) {
        if (el === this || el === newControl) return true;
        return el === oldControl && oldControl.isConnected;
      },
      querySelector: selector => selector === "h2" ? title : null,
      querySelectorAll: selector => selector === "[id]" ? [title, newControl] : selector.startsWith("input") ? [newControl] : [],
      setAttribute(key, value) { attributes[key] = value; },
      removeAttribute(key) { delete attributes[key]; },
    };
    doc.activeElement = oldControl;
    withDocument(doc, () => sheet("<h2>Updated history</h2>", "hist", true));
    assert.equal(content.html, "<h2>Updated history</h2>");
    assert.equal(title.id, "sheet-title");
    assert.equal(attributes["aria-labelledby"], "sheet-title");
    assert.equal(doc.activeElement, newControl);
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
