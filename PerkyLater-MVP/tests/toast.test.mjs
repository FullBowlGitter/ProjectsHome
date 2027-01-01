import { test } from "node:test";
import assert from "node:assert/strict";
import { toast } from "../js/toast.js";
import { D, pushUndo, clearUndo, setUndoRestore } from "../js/core.js";

class FakeElement {
  constructor(document, id = "") {
    this.ownerDocument = document;
    this.id = id;
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = {
      values: new Set(),
      add: value => this.classList.values.add(value),
      remove: value => this.classList.values.delete(value),
      contains: value => this.classList.values.has(value),
    };
    this.hidden = false;
    this._disabled = false;
    this.textContent = "";
    this.isConnected = true;
  }
  get disabled() { return this._disabled; }
  set disabled(value) {
    this._disabled = value;
    if (value && this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body || null;
  }
  append(child) { child.parentNode = this; this.children.push(child); }
  replaceChildren(...children) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    for (const child of children) this.append(child);
  }
  contains(other) {
    if (other === this) return true;
    return this.children.some(child => child.contains(other));
  }
  closest(selector) { return selector === "#fabmenu" && this.id === "fabmenu" ? this : null; }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  dispatchEvent(event) { for (const handler of this.listeners.get(event.type) || []) handler(event); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  focus() { this.ownerDocument.activeElement = this; }
}

async function withHarness(run) {
  const names = ["document", "setTimeout", "clearTimeout"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const document = { activeElement: null, querySelector: null, createElement: null };
  const elements = {};
  for (const id of ["toast", "toast-region", "toast-action", "fab", "fabmenu"]) elements[id] = new FakeElement(document, id);
  document.body = new FakeElement(document, "body");
  elements["toast-region"].hidden = true;
  elements["toast-action"].hidden = true;
  elements["toast-region"].append(elements.toast);
  elements["toast-region"].append(elements["toast-action"]);
  document.activeElement = elements.fab;
  document.querySelector = selector => selector.startsWith("#") ? elements[selector.slice(1)] || null : null;
  document.createElement = () => new FakeElement(document);
  let now = 0, nextId = 0;
  const timers = new Map();
  const setTimeoutFake = (callback, delay) => { const id = ++nextId; timers.set(id, { at: now + delay, callback }); return id; };
  const clearTimeoutFake = id => timers.delete(id);
  const advance = milliseconds => {
    const target = now + milliseconds;
    while (true) {
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      timers.delete(id);
      now = timer.at;
      timer.callback();
    }
    now = target;
  };
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: document });
  Object.defineProperty(globalThis, "setTimeout", { configurable: true, writable: true, value: setTimeoutFake });
  Object.defineProperty(globalThis, "clearTimeout", { configurable: true, writable: true, value: clearTimeoutFake });
  clearUndo();
  setUndoRestore(() => {});
  try {
    await run({ document, elements, advance, timers });
  } finally {
    clearUndo();
    setUndoRestore(() => {});
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

test("Undo toast expiry hides and disables the action and restores focus (PL-009)", async () => withHarness(async ({ elements, advance }) => {
  const { toast: status, "toast-region": region, "toast-action": action, fab } = elements;
  toast("Deleted", 1);
  const button = action.children[0];
  assert.equal(status.textContent, "Deleted");
  assert.equal(region.hidden, false);
  assert.equal(region.style.pointerEvents, "auto");
  assert.equal(action.hidden, false);
  assert.equal(button.disabled, false);
  assert.equal(button.getAttribute("aria-describedby"), "toast");
  button.focus();
  advance(5001);
  assert.equal(region.hidden, false, "Focus inside the action prevents auto-dismissal");
  assert.equal(action.children.length, 1);
  fab.focus();
  action.dispatchEvent({ type: "focusout", relatedTarget: null });
  await Promise.resolve();
  advance(4999);
  assert.equal(region.hidden, false);
  advance(1);
  assert.equal(region.hidden, true);
  assert.equal(region.style.pointerEvents, "");
  assert.equal(action.hidden, true);
  assert.equal(action.children.length, 0);
  assert.equal(button.disabled, true);
  assert.equal(status.textContent, "");
  assert.equal(document.activeElement, fab);
}));

test("Undo toast timer removes an unfocused action after five seconds (PL-009)", async () => withHarness(async ({ elements, advance }) => {
  const { toast: status, "toast-region": region, "toast-action": action } = elements;
  toast("Deleted", 1);
  const button = action.children[0];
  advance(5000);
  assert.equal(region.hidden, true);
  assert.equal(region.classList.contains("on"), false);
  assert.equal(region.style.pointerEvents, "");
  assert.equal(action.hidden, true);
  assert.equal(action.children.length, 0);
  assert.equal(button.disabled, true);
  assert.equal(status.textContent, "");
}));

test("activating Undo dismisses synchronously and restoration settles independently (PL-009)", async () => withHarness(async ({ elements }) => {
  const { "toast-region": region, "toast-action": action, fab } = elements;
  let release;
  pushUndo(structuredClone(D));
  setUndoRestore(() => new Promise(resolve => { release = resolve; }));
  toast("Deleted", 1);
  const button = action.children[0];
  button.focus();
  const restoration = button.onclick();
  assert.equal(button.disabled, true);
  assert.equal(region.hidden, true);
  assert.equal(action.hidden, true);
  assert.equal(action.children.length, 0);
  assert.equal(document.activeElement, fab);
  await Promise.resolve();
  assert.equal(typeof release, "function");
  release(true);
  assert.equal(await restoration, true);
  assert.equal(region.hidden, true);
  assert.equal(action.children.length, 0);
}));

test("ordinary status messages dismiss without creating an action (PL-009)", async () => withHarness(async ({ elements, advance }) => {
  const { toast: status, "toast-region": region, "toast-action": action } = elements;
  toast("Saved");
  assert.equal(status.textContent, "Saved");
  assert.equal(action.children.length, 0);
  assert.equal(action.hidden, true);
  assert.notEqual(region.style.pointerEvents, "auto");
  advance(2700);
  assert.equal(region.hidden, true);
  assert.equal(status.textContent, "");
}));

test("warning toasts show no Undo action and dismiss after five seconds (PL-009)", async () => withHarness(async ({ elements, advance }) => {
  const { toast: status, "toast-region": region, "toast-action": action } = elements;
  toast("Saving changes…", "warn");
  assert.equal(status.textContent, "Saving changes…");
  assert.equal(action.children.length, 0, "warning toasts must not offer an Undo action");
  assert.equal(action.hidden, true);
  assert.notEqual(region.style.pointerEvents, "auto");
  advance(2700);
  assert.equal(region.hidden, false, "warnings stay visible longer than plain status messages");
  advance(2300);
  assert.equal(region.hidden, true);
  assert.equal(status.textContent, "");
}));

test("custom action toasts run their handler and dismiss (PL-007)", async () => withHarness(async ({ elements }) => {
  const { toast: status, "toast-region": region, "toast-action": action, fab } = elements;
  let clicks = 0;
  toast("PerkyLater was updated in the background.", null, { label: "Reload", onClick: () => { clicks++; return true; } });
  const button = action.children[0];
  assert.equal(status.textContent, "PerkyLater was updated in the background.");
  assert.equal(button.textContent, "Reload");
  assert.equal(action.hidden, false);
  assert.equal(region.style.pointerEvents, "auto");
  button.focus();
  const result = button.onclick();
  assert.equal(result, true);
  assert.equal(clicks, 1);
  assert.equal(button.disabled, true);
  assert.equal(region.hidden, true);
  assert.equal(action.children.length, 0);
  assert.equal(document.activeElement, fab);
  assert.equal(button.onclick(), false, "a dismissed action cannot run twice");
  assert.equal(clicks, 1);
}));

test("custom action toasts expire like undo toasts (PL-007)", async () => withHarness(async ({ elements, advance }) => {
  const { "toast-region": region, "toast-action": action } = elements;
  toast("Updated", null, { label: "Reload", onClick: () => true });
  advance(4999);
  assert.equal(region.hidden, false);
  advance(1);
  assert.equal(region.hidden, true);
  assert.equal(action.children.length, 0);
}));
