import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleGlobalUndo, modalSurfaceOpen, runAction, addQuickTask, addQuote, syncSchemaAllowed, syncSheetAllowed, handleCardNavigation, handleChecklistAddKey, serviceWorkerAllowed, watchForAppUpdates } from "../js/app-helpers.js";
import { D, setD, fresh, today, add, pushUndo, popUndo, runUndoableAction, clearUndo, setUndoRestore, SCHEMA_VERSION } from "../js/core.js";
import { undoDepth } from "../js/undo.js";
import { A } from "../js/views.js";
import { isValidBackup } from "../js/backup.js";
import { storageMock } from "./storage-mock.mjs";

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  setUndoRestore(() => {});
});

function withDocument(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

function withGlobal(name, value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

async function withGlobalAsync(name, value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try { return await run(); } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

async function withDocumentAsync(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return await run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

async function withActionDomAsync(run) {
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", querySelectorAll: () => [] };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} }, append() {} };
  const doc = {
    activeElement: null, title: "",
    querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : selector === "#toast" ? toastEl : null,
    createElement: () => ({ style: {} }),
  };
  const storage = storageMock();
  return withDocumentAsync(doc, () => withGlobalAsync("localStorage", storage, () => withGlobalAsync("setTimeout", () => 1, () => withGlobalAsync("clearTimeout", () => {}, () => run({ main, nav, toastEl, storage })))));
}

const keyboardEvent = (target, overrides = {}) => ({
  key: "z", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false,
  target, defaultPrevented: false,
  preventDefault() { this.defaultPrevented = true; },
  ...overrides,
});

test("Tasks quick-add stores parsed title, tags, priority, date, and project (AUD-025)", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storageMock() });
  try {
    D.projects.push({ id: "p1", title: "Home", status: "Active" });
    assert.equal(await addQuickTask("Task #home !essential @tomorrow +Home"), true);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].title, "Task");
    assert.deepEqual(D.tasks[0].tags, ["home"]);
    assert.equal(D.tasks[0].priority, "Essential");
    assert.equal(D.tasks[0].due, add(today(), 1));
    assert.equal(D.tasks[0].project, "p1");
    assert.equal(D.tasks[0].done, false);
    assert.equal(await addQuickTask("#only-a-tag"), false);
    assert.equal(D.tasks.length, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("Tasks quick-add normalizes malformed defaults and preserves backup validity (final audit)", async () => {
  const hostile = JSON.parse('{"toString":null,"valueOf":null}');
  await withGlobalAsync("localStorage", storageMock(), async () => {
    for (const value of [{}, hostile, "constructor", null]) {
      setD(fresh({ settings: { defPrio: value } }));
      assert.equal(await addQuickTask("Task"), true);
      assert.equal(D.tasks[0].priority, "Important");
      assert.equal(isValidBackup(D), true);
    }
    setD(fresh({ settings: { defPrio: hostile } }));
    assert.equal(await addQuickTask("Task !essential"), true);
    assert.equal(D.tasks[0].priority, "Essential");
    assert.equal(isValidBackup(D), true);
    for (const value of ["constructor", "Essential", null]) {
      setD(fresh({ settings: { defPrio: value } }));
      assert.equal(await addQuickTask("Task"), true);
      assert.equal(D.tasks[0].priority, value === "Essential" ? "Essential" : "Important");
      assert.equal(isValidBackup(D), true);
    }
  });
});

test("quick-add reports storage failure and retries one draft without duplication (PL-005)", async () => {
  await withActionDomAsync(async ({ storage }) => {
    const setItem = storage.setItem;
    storage.setItem = () => { throw new Error("Quota exceeded"); };
    assert.equal(await addQuickTask("Draft task", "quick-retry"), false);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].title, "Draft task");
    storage.setItem = setItem;
    assert.equal(await addQuickTask("Draft task edited", "quick-retry"), true);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].title, "Draft task edited");
  });
});

test("dispatcher snooze actions save one task patch, show feedback, and restore (AUD-007)", async () => {
  D.tasks.push({ id: "t1", title: "Snooze me", done: false, priority: "Important", people: [], tags: [], checklist: [], due: today() });
  const originalDue = D.tasks[0].due;
  await withActionDomAsync(async ({ toastEl }) => {
    assert.equal(await runAction("snooze", { id: "t1" }, null), "Snoozed 1 week");
    assert.equal(D.tasks[0].due, add(originalDue, 7));
    assert.equal(undoDepth(), 1);
    assert.equal(toastEl.textContent, "Snoozed 1 week");
    assert.equal(await popUndo(), true);
    assert.equal(D.tasks[0].due, originalDue);
    assert.equal(undoDepth(), 0);
    assert.equal(await runAction("snooze", { id: "missing" }, null), false);
    assert.equal(undoDepth(), 0);
    assert.equal(await runAction("missing", {}, null), false);
  });
});

test("dispatcher rejects invalid snooze dates and does not double-snapshot project activation (AUD-007)", async () => {
  D.tasks.push({ id: "bad", title: "Bad date", done: false, priority: "Important", people: [], tags: [], checklist: [], due: "2026-02-30" });
  D.projects.push({ id: "p1", title: "Project", status: "Parking lot" });
  await withActionDomAsync(async ({ toastEl }) => {
    assert.equal(await runAction("snooze", { id: "bad" }, null), false);
    assert.equal(D.tasks[0].due, "2026-02-30");
    assert.equal(undoDepth(), 0);
    assert.equal(toastEl.textContent, "Set a valid due date before snoozing");
    assert.equal(await runAction("pact", { id: "p1" }, null), true);
    assert.equal(D.projects[0].status, "Active");
    assert.equal(undoDepth(), 1);
    assert.equal(await popUndo(), true);
    assert.equal(D.projects[0].status, "Parking lot");
  });
});

test("project activation re-resolves state and refreshes undo after an async confirmation (AUD-007)", async () => {
  for (let i = 0; i < 4; i++) D.projects.push({ id: "local" + i, title: "Local " + i, status: "Active" });
  D.projects.push({ id: "target", title: "Local title", status: "Parking lot" });
  await withActionDomAsync(async () => {
    let approve;
    const confirmation = new Promise(resolve => { approve = resolve; });
    const pending = runUndoableAction(snapshot => A.pact({ id: "target" }, null, () => confirmation, snapshot), "projects", "Project activated");
    D.projects = [
      ...Array.from({ length: 4 }, (_, i) => ({ id: "remote" + i, title: "Remote " + i, status: "Active" })),
      { id: "target", title: "Remote title", status: "Parking lot" },
    ];
    clearUndo();
    approve(true);
    assert.equal(await pending, true);
    assert.equal(D.projects.find(p => p.id === "target").title, "Remote title");
    assert.equal(D.projects.find(p => p.id === "target").status, "Active");
    assert.equal(undoDepth(), 1);
    assert.equal(await popUndo(), true);
    assert.equal(D.projects.find(p => p.id === "target").title, "Remote title");
    assert.equal(D.projects.find(p => p.id === "target").status, "Parking lot");
    assert.equal(D.projects.some(p => p.id === "remote0"), true);
    assert.equal(D.projects.some(p => p.id === "local0"), false);
  });
});

test("card navigation handles data-nav targets once and ignores detail-linked controls (AUD-005)", () => {
  const calls = [];
  const navigate = (type, id) => calls.push([type, id]);
  const eventFor = dataset => {
    const button = { dataset };
    return {
      target: { closest: selector => selector === "[data-nav-type]" && button.dataset.navType ? button : null },
      stopped: 0,
      stopPropagation() { this.stopped++; },
    };
  };
  const task = eventFor({ navType: "tasks", navId: "t1" });
  assert.equal(handleCardNavigation(task, navigate), true);
  assert.equal(task.stopped, 1);
  assert.deepEqual(calls, [["tasks", "t1"]]);

  const linked = eventFor({ linkedType: "people", linkedId: "p1" });
  assert.equal(handleCardNavigation(linked, navigate), false);
  assert.equal(linked.stopped, 0);
  const missingId = eventFor({ navType: "people", navId: "" });
  assert.equal(handleCardNavigation(missingId, navigate), false);
  assert.equal(missingId.stopped, 0);
  const missingHandler = eventFor({ navType: "people", navId: "p1" });
  assert.equal(handleCardNavigation(missingHandler, null), false);
  assert.equal(missingHandler.stopped, 0);
  assert.equal(handleCardNavigation({}, navigate), false);
  const prevented = eventFor({ navType: "tasks", navId: "t2" });
  prevented.defaultPrevented = true;
  assert.equal(handleCardNavigation(prevented, navigate), false);
  assert.equal(prevented.stopped, 0);
  assert.deepEqual(calls, [["tasks", "t1"]]);
});

test("add-quote uses the previous element sibling, renders a quote row, and marks the sheet dirty", () => {
  let insertion = null;
  const sheet = { dataset: {} };
  const button = {
    previousSibling: { insertAdjacentHTML() { throw new Error("Must not insert relative to a text node"); } },
    previousElementSibling: { insertAdjacentHTML: (position, html) => { insertion = { position, html }; } },
  };
  withDocument({ querySelector: selector => selector === ".sheet" ? sheet : null }, () => addQuote(button));
  assert.equal(insertion.position, "beforeend");
  assert.ok(insertion.html.includes('class="row quote-row"'));
  assert.ok(insertion.html.includes('data-q="text"'));
  assert.ok(insertion.html.includes('data-q="context"'));
  assert.equal(sheet.dataset.dirty, "1");
  const source = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  assert.ok(source.includes('else if (act === "add-quote") addQuote(b);'));
});

test("service-worker registration allows HTTPS and loopback but not ordinary HTTP (final audit)", () => {
  const cases = [
    ["https://example.test/", true],
    ["http://localhost:8000/", true],
    ["http://127.0.0.1:8000/", true],
    ["http://[::1]:8000/", true],
    ["http://example.test/", false],
    ["http://127.0.0.1.example.test/", false],
  ];
  for (const [url, expected] of cases) assert.equal(serviceWorkerAllowed(new URL(url)), expected, url);
});

test("app update watcher notifies only when a new worker replaces an existing controller (PL-007)", () => {
  const makeContainer = controller => {
    const listeners = {};
    return { controller, listeners, addEventListener: (type, handler) => { listeners[type] = handler; } };
  };
  const firstInstall = makeContainer(null);
  let updates = 0;
  watchForAppUpdates(firstInstall, () => updates++);
  firstInstall.listeners.controllerchange();
  assert.equal(updates, 0, "the first service worker install must not prompt an update");
  firstInstall.listeners.controllerchange();
  assert.equal(updates, 1, "a later controller change notifies once");
  const returningVisit = makeContainer({ active: true });
  let returningUpdates = 0;
  watchForAppUpdates(returningVisit, () => returningUpdates++);
  returningVisit.listeners.controllerchange();
  assert.equal(returningUpdates, 1, "an update on a controlled page notifies immediately");
});

test("cross-tab sync accepts only the current schema and explains mismatches", () => {
  D.settings.schemaVersion = SCHEMA_VERSION;
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#toast" ? toastEl : null };
  withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => withDocument(doc, () => {
    assert.equal(syncSchemaAllowed({ data: { settings: { schemaVersion: SCHEMA_VERSION } } }), true);
    assert.equal(syncSchemaAllowed({ data: { settings: { schemaVersion: String(SCHEMA_VERSION) } } }), true);
    assert.equal(syncSchemaAllowed({ data: { settings: { schemaVersion: SCHEMA_VERSION + 1 } } }), false);
    assert.match(toastEl.textContent, /newer.*Reload/);
    assert.equal(syncSchemaAllowed({ data: { settings: { schemaVersion: SCHEMA_VERSION - 1 } } }), false);
    assert.match(toastEl.textContent, /older/);
    assert.equal(syncSchemaAllowed({ data: { settings: {} } }), false);
    assert.match(toastEl.textContent, /older/);
    assert.equal(syncSchemaAllowed({ data: { settings: { schemaVersion: "invalid" } } }), false);
    assert.match(toastEl.textContent, /invalid schema version/);
  })));
});

test("cross-tab sync preserves clean and dirty sheet behavior and guards stale workflows (AUD-008/AUD-031)", () => {
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#toast" ? toastEl : null };
  withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => withDocument(doc, () => {
    assert.equal(syncSheetAllowed(null), true);
    assert.equal(syncSheetAllowed({ dataset: {} }), true);
    assert.equal(syncSheetAllowed({ dataset: { dirty: "1" } }), false);
    assert.match(toastEl.textContent, /Save or close this sheet/);
    assert.equal(syncSheetAllowed({ dataset: { tag: "merge-preview" } }), false);
    assert.match(toastEl.textContent, /merge preview.*stale/);
    assert.equal(syncSheetAllowed({ dataset: { tag: "morning-brew" } }), false);
    assert.match(toastEl.textContent, /Morning Brew.*stale/);
    assert.equal(syncSheetAllowed({ dataset: { tag: "edit" } }), true);
  })));
});

test("cross-tab sync pauses while an unsaved resolution panel is active (P2-AUD-001)", () => {
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { body: { dataset: { unsaved: "1" } }, querySelector: selector => selector === "#toast" ? toastEl : null };
  withDocument(doc, () => {
    assert.equal(syncSheetAllowed({ dataset: {} }), false);
    assert.match(toastEl.textContent, /unsaved|Retry|export/i);
    delete doc.body.dataset.unsaved;
    assert.equal(syncSheetAllowed({ dataset: {} }), true);
  });
});

test("checklist quick-add Enter uses the delegated button before form-row handling (AUD-010)", () => {
  let clicks = 0;
  const button = { click() { clicks++; } };
  const input = { closest: selector => selector === ".cl" ? { querySelector: query => query === '[data-a="cladd"]' ? button : null } : null };
  const target = { closest: selector => selector === ".cl-add-input" ? input : null };
  const event = keyboardEvent(target, { key: "Enter", ctrlKey: false, metaKey: false });
  assert.equal(handleChecklistAddKey(event), true);
  assert.equal(clicks, 1);
  assert.equal(event.defaultPrevented, true);
  assert.equal(handleChecklistAddKey(keyboardEvent(target, { key: "Enter", isComposing: true })), false);
  assert.equal(handleChecklistAddKey(keyboardEvent(target, { key: " ", ctrlKey: false, metaKey: false })), false);
  assert.equal(handleChecklistAddKey(keyboardEvent({ closest: () => null }, { key: "Enter" })), false);
  const missingButton = { closest: selector => selector === ".cl-add-input" ? { closest: () => ({ querySelector: () => null }) } : null };
  const missingEvent = keyboardEvent(missingButton, { key: "Enter" });
  assert.equal(handleChecklistAddKey(missingEvent), false);
  assert.equal(missingEvent.defaultPrevented, false);
  assert.equal(clicks, 1);
  const source = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
  const quickAddHandler = source.indexOf("if (handleChecklistAddKey(e)) return;");
  const formRowHandler = source.indexOf('const row = e.target.closest("[data-cl]>.row")');
  assert.ok(quickAddHandler >= 0 && formRowHandler >= 0);
  assert.ok(quickAddHandler < formRowHandler);
});

test("modal surface detection blocks sheets, Confirmation, and Recovery (AUD-002/AUD-023)", () => {
  for (const item of [
    { selector: null, sheet: null, expected: false },
    { selector: null, sheet: {}, expected: true },
    { selector: "#askov", sheet: null, expected: true },
    { selector: "#rec", sheet: null, expected: true },
  ]) {
    const doc = { querySelector: selector => selector === item.selector ? {} : null };
    withDocument(doc, () => assert.equal(modalSurfaceOpen(item.sheet), item.expected));
  }
});

test("Cmd/Ctrl+Z restores the latest snapshot outside editors and modal surfaces (AUD-023)", async () => {
  for (const modifier of [{ ctrlKey: true }, { ctrlKey: false, metaKey: true }]) {
    const body = { tagName: "BODY", isContentEditable: false };
    const doc = { activeElement: body, querySelector: () => null };
    await withDocumentAsync(doc, async () => {
      D.tasks.push({ id: "t1", title: "Before" });
      pushUndo(structuredClone(D));
      D.tasks[0].title = "After";
      const event = keyboardEvent(body, modifier);
      assert.equal(await handleGlobalUndo(event, null), true);
      assert.equal(event.defaultPrevented, true);
      assert.equal(D.tasks[0].title, "Before");
      assert.equal(undoDepth(), 0);
      assert.equal(await handleGlobalUndo(keyboardEvent(body, modifier), null), true);
    });
  }
});

test("global undo leaves native editor, sheet, dialog, and redo shortcuts alone (AUD-023)", async () => {
  const cases = [
    { target: { tagName: "INPUT" }, active: true },
    { target: { tagName: "TEXTAREA" }, active: true },
    { target: { tagName: "DIV", isContentEditable: true }, active: true },
    { target: { tagName: "BODY" }, sheet: {} },
    { target: { tagName: "BODY" }, dialog: "#askov" },
    { target: { tagName: "BODY" }, dialog: "#rec" },
    { target: { tagName: "BODY" }, event: { shiftKey: true } },
    { target: { tagName: "BODY" }, event: { altKey: true } },
  ];
  for (const item of cases) {
    const doc = {
      activeElement: item.active ? item.target : { tagName: "BODY" },
      querySelector: selector => selector === item.dialog ? {} : null,
    };
    await withDocumentAsync(doc, async () => {
      D.tasks.push({ id: "t1", title: "Before" });
      pushUndo(structuredClone(D));
      D.tasks[0].title = "After";
      const event = keyboardEvent(item.target, item.event);
      assert.equal(await handleGlobalUndo(event, item.sheet || null), false);
      assert.equal(event.defaultPrevented, false);
      assert.equal(D.tasks[0].title, "After");
      assert.equal(undoDepth(), 1);
      clearUndo();
      setD(fresh({}));
    });
  }
});
