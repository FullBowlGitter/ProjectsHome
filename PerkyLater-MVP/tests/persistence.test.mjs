import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, K, fresh, setD, clearUndo, popUndo } from "../js/core.js";
import { confirmSave, persistDelete, clearUnsaved } from "../js/persistence.js";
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
  click() {
    this.clicked = true;
    return this.onclick?.({ target: this });
  }
}

async function withDom(run) {
  const body = new FakeElement("body"), toastEl = new FakeElement("div"), storage = storageMock(), timers = [];
  body.isConnected = true;
  const document = {
    body,
    createElement: tag => new FakeElement(tag),
    querySelector: selector => selector === "#toast" ? toastEl : null,
  };
  let exportedBlob = null;
  const values = {
    document,
    localStorage: storage,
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
    return await run({ body, toastEl, storage, exportedBlob: () => exportedBlob });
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
    assert.equal(panel.attributes.role, "alert");
    assert.match(panel.children[0].textContent, /Unsaved changes/);
    assert.equal(retry.textContent, "Retry save");
    assert.equal(exportButton.textContent, "Export backup");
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
