import { test } from "node:test";
import assert from "node:assert/strict";
import { setD, fresh } from "../js/core.js";
import { fabMenu } from "../js/views.js";

test("Quick Menu supports initial focus, wrapping arrows, Escape, outside click, and clean toggling (AUD-023)", () => {
  setD(fresh({}));
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const listeners = new Set();
  let menu = null;
  const doc = { activeElement: null };
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.id = "";
      this.dataset = {};
      this.attributes = {};
      this.parentNode = null;
      this.isConnected = false;
      this.items = [];
      this._innerHTML = "";
    }
    set innerHTML(value) {
      this._innerHTML = value;
      if (this.id !== "fabmenu") return;
      const tags = [...value.matchAll(/<button\b[^>]*role="menuitem"[^>]*>/g)].map(match => match[0]);
      this.items = tags.map(tag => {
        const button = new Element("button");
        const note = tag.match(/data-note="([^"]*)"/), go = tag.match(/data-go="([^"]*)"/);
        if (note) button.dataset.note = note[1];
        if (go) button.dataset.go = go[1];
        button.parentNode = this;
        button.isConnected = true;
        return button;
      });
    }
    get innerHTML() { return this._innerHTML; }
    setAttribute(key, value) { this.attributes[key] = String(value); }
    removeAttribute(key) { delete this.attributes[key]; }
    append(child) {
      child.parentNode = this;
      child.isConnected = true;
      if (child.id === "fabmenu") menu = child;
    }
    remove() {
      if (this.contains(doc.activeElement)) doc.activeElement = doc.body;
      this.isConnected = false;
      if (menu === this) menu = null;
      if (this.parentNode) this.parentNode = null;
    }
    contains(el) {
      let current = el;
      while (current) {
        if (current === this) return true;
        current = current.parentNode;
      }
      return false;
    }
    closest(selector) {
      let current = this;
      while (current) {
        if (selector.includes("#fabmenu") && current.id === "fabmenu") return current;
        if (selector.includes("#fab") && current.id === "fab") return current;
        current = current.parentNode;
      }
      return null;
    }
    querySelectorAll(selector) {
      return this.id === "fabmenu" && selector === '[role="menuitem"]:not([disabled])' ? this.items : [];
    }
    querySelector(selector) { return selector === "button" ? this.items[0] || null : null; }
    focus() { doc.activeElement = this; }
  }
  doc.body = new Element("body");
  doc.body.classList = { contains: () => false, add() {}, remove() {} };
  const fab = new Element("button");
  fab.id = "fab";
  doc.body.append(fab);
  doc.activeElement = fab;
  doc.querySelector = selector => selector === "#fab" ? fab : selector === "#fabmenu" ? menu : null;
  doc.createElement = tag => new Element(tag);
  doc.addEventListener = (type, handler, options = {}) => {
    const record = { type, handler };
    listeners.add(record);
    if (options.signal) {
      if (options.signal.aborted) listeners.delete(record);
      else options.signal.addEventListener("abort", () => listeners.delete(record), { once: true });
    }
  };
  const dispatch = (type, event) => {
    for (const record of [...listeners]) if (record.type === type) record.handler(event);
  };
  const key = value => ({
    key: value, defaultPrevented: false, propagationStopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.propagationStopped = true; },
  });
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: doc });
  try {
    fabMenu();
    assert.ok(menu);
    assert.equal(menu.items.length, 4);
    assert.equal(doc.activeElement, menu.items[0]);
    assert.equal(fab.attributes["aria-expanded"], "true");
    dispatch("keydown", key("ArrowUp"));
    assert.equal(doc.activeElement, menu.items[3]);
    dispatch("keydown", key("ArrowDown"));
    assert.equal(doc.activeElement, menu.items[0]);
    dispatch("keydown", key("ArrowDown"));
    assert.equal(doc.activeElement, menu.items[1]);
    const escape = key("Escape");
    dispatch("keydown", escape);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(menu, null);
    assert.equal(doc.activeElement, fab);
    assert.equal(fab.attributes["aria-expanded"], "false");
    assert.equal(listeners.size, 0);
    fabMenu();
    const outside = new Element("button");
    doc.activeElement = outside;
    dispatch("click", { target: outside });
    assert.equal(menu, null);
    assert.equal(doc.activeElement, outside);
    assert.equal(listeners.size, 0);
    fabMenu();
    assert.equal(listeners.size, 2);
    fabMenu();
    assert.equal(menu, null);
    assert.equal(doc.activeElement, fab);
    assert.equal(listeners.size, 0);
  } finally {
    if (menu) fabMenu();
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
});
