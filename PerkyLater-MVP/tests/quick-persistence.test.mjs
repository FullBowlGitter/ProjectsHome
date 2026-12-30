import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, fresh, setD, today, add, clearUndo } from "../js/core.js";
import { runAction } from "../js/app-helpers.js";
import { goTab } from "../js/views.js";
import { clearUnsaved } from "../js/persistence.js";
import { undoDepth } from "../js/undo.js";
import { storageMock } from "./storage-mock.mjs";

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.disabled = false;
    this.parentNode = null;
    this.isConnected = false;
    this.listeners = {};
    const classes = new Set();
    this.classList = { add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)), contains: name => classes.has(name) };
  }
  append(...nodes) {
    for (const node of nodes) { node.parentNode = this; node.isConnected = true; this.children.push(node); }
  }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null; this.isConnected = false;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  contains(node) {
    for (let current = node; current; current = current.parentNode) if (current === this) return true;
    return false;
  }
  focus() { globalThis.document.activeElement = this; }
}

async function withHarness(run) {
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const toastEl = new FakeElement("div"), body = new FakeElement("body"), storage = storageMock();
  const document = {
    body, activeElement: null, title: "",
    querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : selector === "#toast" ? toastEl : null,
    querySelectorAll: () => [],
    createElement: tag => new FakeElement(tag),
  };
  const values = { document, localStorage: storage, setTimeout: () => 1, clearTimeout() {} };
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  try {
    goTab("tasks");
    return await run({ main, body, storage, toastEl });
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
  clearUnsaved();
});

test("quick-action failure has no success effects and Retry completes Undo once (PL-005)", async () => {
  D.tasks.push({ id: "t1", title: "Snooze", done: false, priority: "Important", due: today(), people: [], tags: [], checklist: [] });
  await withHarness(async ({ main, body, storage, toastEl }) => {
    const setItem = storage.setItem, originalDue = D.tasks[0].due;
    main.innerHTML = "not rendered";
    storage.setItem = () => { throw new Error("Quota exceeded"); };
    assert.equal(await runAction("snooze", { id: "t1" }, null), false);
    assert.equal(D.tasks[0].due, add(originalDue, 7));
    assert.equal(main.innerHTML, "not rendered");
    assert.equal(undoDepth(), 0);
    assert.notEqual(toastEl.textContent, "Snoozed 1 week");
    assert.equal(body.children.length, 1);
    storage.setItem = setItem;
    const retry = body.children[0].children[1].children[0];
    await retry.onclick();
    assert.equal(undoDepth(), 1);
    assert.equal(toastEl.textContent, "Snoozed 1 week");
    assert.equal(body.children.length, 0);
    assert.notEqual(main.innerHTML, "not rendered");
    assert.equal(JSON.parse(storage.values.get("perkylater-mvp-v1")).data.tasks[0].due, add(originalDue, 7));
  });
});

test("overlapping quick actions cannot commit or clear an earlier failed attempt (P2-AUD-004)", async () => {
  D.tasks.push(
    { id: "a", title: "A", done: false, priority: "Important", due: today(), people: [], tags: [], checklist: [] },
    { id: "b", title: "B", done: false, priority: "Important", due: today(), people: [], tags: [], checklist: [] },
  );
  await withHarness(async ({ body, storage }) => {
    const setItem = storage.setItem, dueA = D.tasks[0].due, dueB = D.tasks[1].due;
    let calls = 0;
    storage.setItem = function (...args) {
      if (calls++ === 0) throw new Error("Quota exceeded");
      return setItem.apply(this, args);
    };
    const first = runAction("snooze", { id: "a" }, null), second = runAction("snooze", { id: "b" }, null);
    const [firstResult, secondResult] = await Promise.all([first, second]);
    assert.equal(firstResult, false);assert.equal(secondResult, false);
    assert.equal(D.tasks[0].due, add(dueA, 7));assert.equal(D.tasks[1].due, dueB);
    assert.equal(storage.values.has("perkylater-mvp-v1"), false);
    assert.equal(undoDepth(), 0);assert.equal(body.children.length, 1);
    await body.children[0].children[1].children[0].onclick();
    assert.equal(D.tasks[0].due, add(dueA, 7));assert.equal(D.tasks[1].due, dueB);
    assert.deepEqual(JSON.parse(storage.values.get("perkylater-mvp-v1")).data.tasks.map(task => task.due), [add(dueA, 7), dueB]);
    assert.equal(undoDepth(), 1);assert.equal(body.children.length, 0);
  });
});

test("repeating Done persists the completion and spawned occurrence in one write (PL-005)", async () => {
  D.tasks.push({ id: "repeat", title: "Repeat", done: false, priority: "Important", due: today(), repeat: "Daily", people: [], tags: [], checklist: [] });
  await withHarness(async ({ storage }) => {
    const result = await runAction("tog", { id: "repeat" }, null);
    assert.match(result, /^Repeats: next due /);
    assert.equal(D.tasks.length, 2);
    assert.equal(D.tasks[1].due, add(today(), 1));
    assert.equal(storage.writes, 1);
    assert.equal(undoDepth(), 1);
  });
});
