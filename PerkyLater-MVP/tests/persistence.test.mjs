import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD, clearUndo, popUndo } from "../js/core.js";
import { confirmSave, persistDelete, clearUnsaved, containUnsavedInteraction, unsavedResolutionActive, setUnsavedResolutionHandler } from "../js/persistence.js";
import { undoDepth } from "../js/undo.js";
import { storageMock } from "./storage-mock.mjs";

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.parentNode = null;
    this.isConnected = false;
    this.disabled = false;
    this.textContent = "";
    this.className = "";
    this.classList = { add() {}, remove() {} };
    this.listeners = {};
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      node.isConnected = true;
      this.children.push(node);
    }
  }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null;
    this.isConnected = false;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  contains(node) {
    for (let current = node; current; current = current.parentNode) if (current === this) return true;
    return false;
  }
  focus() { globalThis.document.activeElement = this; }
  click() {
    if (this.disabled) return;
    this.clicked = true;
    return this.onclick?.({ target: this });
  }
}

async function withDom(run) {
  const body = new FakeElement("body"), toastEl = new FakeElement("div"), storage = storageMock(), timers = [];
  body.isConnected = true;
  const document = {
    body,
    activeElement: body,
    createElement: tag => new FakeElement(tag),
    querySelector: selector => selector === "#toast" ? toastEl : null,
  };
  let exportedBlob = null, reloads = 0, confirmResult = true;
  const values = {
    document,
    localStorage: storage,
    confirm: () => confirmResult,
    location: { reload() { reloads++; } },
    URL: { createObjectURL(blob) { exportedBlob = blob; return "blob:unsaved"; }, revokeObjectURL() {} },
    setTimeout: callback => { timers.push(callback); return timers.length; },
    clearTimeout() {},
  };
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  try {
    return await run({ body, toastEl, storage, exportedBlob: () => exportedBlob, reloads: () => reloads, setConfirmResult: value => { confirmResult = value; } });
  } finally {
    clearUnsaved();
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  setUnsavedResolutionHandler(null);
  clearUnsaved();
});

test("confirmed save waits for the commit before running success work (PL-005)", async () => {
  let commit, successCalls = 0;
  const pending = confirmSave(new Promise(resolve => { commit = resolve; }), { onSaved: () => { successCalls++; } });
  await Promise.resolve();
  assert.equal(successCalls, 0);
  commit(true);
  assert.equal(await pending, true);
  assert.equal(successCalls, 1);
});

test("unsaved panel retries and exports the attempted in-memory data (PL-005)", async () => {
  await withDom(async ({ body, toastEl, exportedBlob }) => {
    D.tasks.push({ id: "draft", title: "Unsaved draft" });
    let retries = 0;
    assert.equal(await confirmSave(Promise.resolve(false), { retry: async () => { retries++; } }), false);
    assert.equal(body.dataset.unsaved, "1");
    assert.equal(body.children.length, 1);
    const panel = body.children[0], actions = panel.children[1], retry = actions.children[0], exportButton = actions.children[1];
    assert.equal(panel.attributes.role, "alertdialog");
    assert.equal(panel.attributes["aria-modal"], "true");
    assert.match(panel.children[0].textContent, /Unsaved changes/);
    assert.equal(retry.textContent, "Retry save");
    assert.equal(exportButton.textContent, "Export backup");
    assert.equal(actions.children[2].textContent, "Reload app");
    assert.equal(globalThis.document.activeElement, retry);
    await retry.onclick();
    assert.equal(retries, 1);
    assert.equal(retry.disabled, false);
    await exportButton.onclick();
    const payload = JSON.parse(await exportedBlob().text());
    assert.equal(payload.data.tasks[0].title, "Unsaved draft");
    assert.equal(toastEl.textContent, "Backup with unsaved changes downloaded");
    assert.equal(await confirmSave(Promise.resolve(true)), true);
    assert.equal(body.children.length, 0);
    assert.equal(body.dataset.unsaved, undefined);
  });
});

test("unsaved resolution traps focus, blocks outside interactions, and offers a confirmed Reload (P2-AUD-001)", async () => {
  await withDom(async ({ body, reloads, setConfirmResult }) => {
    const events = [];
    setUnsavedResolutionHandler(() => events.push("resolved"));
    const outside = new FakeElement("button");
    body.append(outside);outside.focus();
    assert.equal(await confirmSave(Promise.resolve(false)), false);
    const panel = body.children[1], actions = panel.children[1];
    const retry = actions.children[0], exportButton = actions.children[1], reload = actions.children[2];
    assert.equal(unsavedResolutionActive(), true);
    assert.equal(globalThis.document.activeElement, retry);
    let prevented = false, stopped = false;
    const blocked = {
      type: "click", target: outside,
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { stopped = true; },
    };
    assert.equal(containUnsavedInteraction(blocked), true);
    assert.equal(prevented, true);assert.equal(stopped, true);
    assert.equal(containUnsavedInteraction({ type: "click", target: exportButton }), false);
    let tabPrevented = false;
    globalThis.document.activeElement = reload;
    panel.listeners.keydown[0]({ key: "Tab", shiftKey: false, preventDefault() { tabPrevented = true; } });
    assert.equal(tabPrevented, true);assert.equal(globalThis.document.activeElement, retry);
    panel.listeners.keydown[0]({ key: "Tab", shiftKey: true, preventDefault() {} });
    assert.equal(globalThis.document.activeElement, reload);
    setConfirmResult(false);await reload.onclick();assert.equal(reloads(), 0);
    setConfirmResult(true);await reload.onclick();assert.equal(reloads(), 1);
    assert.equal(await confirmSave(Promise.resolve(true), { onSaved: () => events.push("saved") }), true);
    assert.equal(unsavedResolutionActive(), false);
    assert.equal(globalThis.document.activeElement, outside);
    assert.deepEqual(events, ["saved", "resolved"]);
    assert.equal(await confirmSave(Promise.resolve(true)), true);
    assert.deepEqual(events, ["saved", "resolved"]);
  });
});

test("default Retry persists current data before clearing the panel and running success work (PL-005)", async () => {
  await withDom(async ({ body, storage }) => {
    D.tasks.push({ id: "draft", title: "Retry me" });
    let successCalls = 0;
    assert.equal(await confirmSave(Promise.resolve(false), { onSaved: () => { successCalls++; } }), false);
    const retry = body.children[0].children[1].children[0];
    await retry.onclick();
    assert.equal(successCalls, 1);
    assert.equal(body.children.length, 0);
    assert.equal(JSON.parse(storage.values.get(K)).data.tasks[0].title, "Retry me");
  });
});

test("an unresolved unsaved delete blocks later deletes until its Retry completes (P2-AUD-001)", async () => {
  await withDom(async ({ body, storage }) => {
    D.tasks.push({ id: "a", title: "A" }, { id: "b", title: "B" });
    const setItem = storage.setItem, events = [];
    storage.setItem = () => { throw new Error("Quota exceeded"); };
    assert.equal(await persistDelete("tasks", "a", { onSaved: () => events.push("A") }), false);
    storage.setItem = setItem;
    assert.equal(await persistDelete("tasks", "b", { onSaved: () => events.push("B") }), false);
    assert.deepEqual(D.tasks.map(task => task.id), ["b"]);
    assert.equal(body.children.length, 1);
    assert.equal(undoDepth(), 0);
    assert.deepEqual(events, []);
    await body.children[0].children[1].children[0].onclick();
    assert.deepEqual(D.tasks.map(task => task.id), ["b"]);
    assert.deepEqual(JSON.parse(storage.values.get(K)).data.tasks.map(task => task.id), ["b"]);
    assert.deepEqual(events, ["A"]);
    assert.equal(undoDepth(), 1);
    assert.equal(body.children.length, 0);
  });
});

test("pending confirmation contains trusted interactions without blocking scrolling or Tab (P2-AUD-004)", async () => {
  await withDom(async () => {
    let release;
    const pending = confirmSave(new Promise(resolve => { release = resolve; }));
    const interactive = { closest: () => ({}) }, scrollArea = { closest: () => null };
    const event = (type, target, key = "") => ({
      type, target, key, isTrusted: true, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; },
    });
    try {
      const click = event("click", scrollArea);
      assert.equal(containUnsavedInteraction(click), true);
      assert.equal(click.prevented, true);assert.equal(click.stopped, true);
      const pointer = event("pointerdown", interactive);
      assert.equal(containUnsavedInteraction(pointer), true);
      assert.equal(containUnsavedInteraction(event("pointerdown", scrollArea)), false);
      assert.equal(containUnsavedInteraction(event("keydown", scrollArea, "Tab")), false);
      assert.equal(containUnsavedInteraction(event("keydown", scrollArea, "Enter")), true);
      assert.equal(containUnsavedInteraction({ ...event("click", scrollArea), isTrusted: false }), false);
      release(true);await pending;
      assert.equal(containUnsavedInteraction(event("click", scrollArea)), false);
    } finally { release(true);await pending; }
  });
});

test("overlapping deletes cannot commit or clear an earlier failed attempt (P2-AUD-004)", async () => {
  await withDom(async ({ body, storage }) => {
    D.tasks.push({ id: "a", title: "A" }, { id: "b", title: "B" });
    const setItem = storage.setItem, events = [];
    let calls = 0;
    storage.setItem = function (...args) {
      if (calls++ === 0) throw new Error("Quota exceeded");
      return setItem.apply(this, args);
    };
    const first = persistDelete("tasks", "a", { onSaved: () => events.push("A") });
    const second = persistDelete("tasks", "b", { onSaved: () => events.push("B") });
    const [firstResult, secondResult] = await Promise.all([first, second]);
    const outcome = {
      first: firstResult, second: secondResult,
      tasks: D.tasks.map(task => task.id),
      stored: storage.values.has(K) ? JSON.parse(storage.values.get(K)).data.tasks.map(task => task.id) : null,
      events, panel: body.children.length, undo: undoDepth(),
    };
    assert.deepEqual(outcome, { first: false, second: false, tasks: ["b"], stored: null, events: [], panel: 1, undo: 0 });
    await body.children[0].children[1].children[0].onclick();
    assert.deepEqual(D.tasks.map(task => task.id), ["b"]);
    assert.deepEqual(JSON.parse(storage.values.get(K)).data.tasks.map(task => task.id), ["b"]);
    assert.deepEqual(events, ["A"]);
    assert.equal(undoDepth(), 1);
    assert.equal(body.children.length, 0);
  });
});

test("confirmed delete retries one attempt and records Undo only after persistence (PL-005)", async () => {
  await withDom(async ({ body, storage }) => {
    D.tasks.push({ id: "delete-me", title: "Delete me" });
    const setItem = storage.setItem;
    let successCalls = 0;
    storage.setItem = () => { throw new Error("Quota exceeded"); };
    assert.equal(await persistDelete("tasks", "delete-me", { onSaved: () => { successCalls++; } }), false);
    assert.equal(D.tasks.length, 0);
    assert.equal(successCalls, 0);
    assert.equal(undoDepth(), 0);
    assert.equal(body.children.length, 1);
    storage.setItem = setItem;
    const retry = body.children[0].children[1].children[0];
    await retry.onclick();
    assert.equal(successCalls, 1);
    assert.equal(undoDepth(), 1);
    assert.equal(body.children.length, 0);
    assert.deepEqual(JSON.parse(storage.values.get(K)).data.tasks, []);
    assert.equal(await popUndo(), true);
    assert.equal(D.tasks[0].id, "delete-me");
  });
});
