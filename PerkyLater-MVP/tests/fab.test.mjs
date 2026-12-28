import { test } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh } from "../js/core.js";
import { A, fabGo, goTab, views } from "../js/views.js";

test("Quick Menu preserves keyboard infrastructure and adds schema-aware create actions (AUD-004/AUD-023)", () => {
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
      this.children = [];
      this.scrollTop = 0;
      this._innerHTML = "";
    }
    set innerHTML(value) {
      this._innerHTML = value;
      if (this.id !== "fabmenu") return;
      const tags = [...value.matchAll(/<button\b[^>]*role="menuitem"[^>]*>/g)].map(match => match[0]);
      this.items = tags.map(tag => {
        const button = new Element("button");
        const note = tag.match(/data-note="([^"]*)"/), go = tag.match(/data-go="([^"]*)"/), create = tag.match(/data-new="([^"]*)"/);
        if (note) button.dataset.note = note[1];
        if (go) button.dataset.go = go[1];
        if (create) button.dataset.new = create[1];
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
      this.children.push(child);
      if (child.id === "fabmenu") menu = child;
    }
    remove() {
      if (this.contains(doc.activeElement)) doc.activeElement = doc.body;
      this.isConnected = false;
      if (menu === this) menu = null;
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter(child => child !== this);
        this.parentNode = null;
      }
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
        if (selector === "button" && current.tagName === "BUTTON") return current;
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
  const fab = new Element("button"), main = new Element("main"), nav = new Element("nav");
  fab.id = "fab";
  main.id = "main";
  nav.id = "nav";
  doc.body.append(fab);
  doc.body.append(main);
  doc.body.append(nav);
  doc.activeElement = fab;
  const roots = { "#fab": fab, "#main": main, "#nav": nav };
  doc.querySelector = selector => selector === "#fabmenu" ? menu : roots[selector] || null;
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
  const originalViews = new Map();
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: doc });
  try {
    for (const name of ["today", "cal", "tasks", "habits", "projects", "people", "areas", "groups", "places", "recipes", "notes", "workouts", "routines", "more", "unknown"]) {
      originalViews.set(name, views[name]);
      views[name] = () => "";
    }
    assert.equal(fabGo.length, 0);
    fabGo();
    assert.ok(menu);
    assert.equal(menu.items.length, 4);
    assert.equal(menu.items[0].dataset.note, "1");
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
    assert.equal(fab.attributes["aria-expanded"], undefined);
    assert.equal(fab.attributes["aria-controls"], undefined);
    assert.equal(listeners.size, 0);
    fabGo();
    const outside = new Element("button");
    doc.activeElement = outside;
    dispatch("click", { target: outside });
    assert.equal(menu, null);
    assert.equal(doc.activeElement, outside);
    assert.equal(listeners.size, 0);
    fabGo();
    assert.equal(listeners.size, 3);
    dispatch("perkylater:modalopen", {});
    assert.equal(menu, null, "modal opening closes the visible menu");
    assert.equal(listeners.size, 0, "modal opening aborts menu listeners");
    fabGo();
    assert.equal(listeners.size, 3);
    fabGo();
    assert.equal(menu, null);
    assert.equal(doc.activeElement, fab);
    assert.equal(listeners.size, 0);

    const cases = [
      ["tasks", null, "tasks", "Create a task"],
      ["habits", null, "habits", "Create a habit"],
      ["cal", null, "events", "Create an event"],
      ["projects", null, "projects", "Create a project"],
      ["people", null, "people", "Create a person"],
      ["areas", null, "areas", "Create an area"],
      ["groups", null, "groups", "Create a group"],
      ["places", null, "places", "Create a location"],
      ["recipes", null, "recipes", "Create a recipe"],
      ["notes", null, "notes", "Create a note"],
      ["workouts", null, "workouts", "Create a workout entry"],
      ["routines", null, null, null],
      ["more", "projects", "projects", "Create a project"],
      ["more", "people", "people", "Create a person"],
      ["more", "areas", "areas", "Create an area"],
      ["more", "groups", "groups", "Create a group"],
      ["more", "places", "places", "Create a location"],
      ["more", "recipes", "recipes", "Create a recipe"],
      ["more", "notes", "notes", "Create a note"],
      ["more", "workouts", "workouts", "Create a workout entry"],
      ["more", "routines", null, null],
      ["today", null, null, null],
      ["more", null, null, null],
      ["more", "", null, null],
      ["more", "review", null, null],
      ["more", "settings", null, null],
      ["more", "data", null, null],
      ["more", "relTypes", null, null],
      ["more", "relRules", null, null],
      ["more", "unknown", null, null],
      ["unknown", null, null, null],
      ["tasks", "people", "tasks", "Create a task"],
    ];
    const openContext = (view, subview) => {
      goTab(view);
      if (subview !== null) A.sub({ k: subview });
      assert.equal(main.dataset.tab, view);
      assert.equal(main.dataset.sub, subview || "");
      fabGo();
    };
    for (const [view, subview, type, label] of cases) {
      const context = `${view}/${subview}`;
      openContext(view, subview);
      assert.ok(menu, `${context} opens the menu`);
      assert.equal(menu.items.length, type ? 5 : 4, `${context} item count`);
      assert.equal(doc.activeElement, menu.items[0], `${context} initial focus`);
      if (type) {
        assert.equal(menu.items[0].dataset.new, type, `${context} create type`);
        assert.ok(menu.innerHTML.includes(label), `${context} create label`);
        dispatch("keydown", key("ArrowUp"));
        assert.equal(doc.activeElement, menu.items[4], `${context} wraps backward from Create`);
        dispatch("keydown", key("ArrowDown"));
        assert.equal(doc.activeElement, menu.items[0], `${context} wraps forward to Create`);
      } else {
        assert.equal(menu.items.some(item => item.dataset.new), false, `${context} has no create action`);
      }
      fabGo();
      assert.equal(menu, null, `${context} closes cleanly`);
      assert.equal(listeners.size, 0, `${context} removes listeners`);
    }

    openContext("today", null);
    const quickGoButton = menu.items.find(item => item.dataset.go === "areas");
    assert.ok(quickGoButton);
    menu.onclick({ target: quickGoButton, stopPropagation() {} });
    assert.equal(main.dataset.tab, "more");
    assert.equal(main.dataset.sub, "areas");
    assert.equal(menu, null);
    assert.equal(listeners.size, 0);

    D.settings.qa1 = "unknown";
    openContext("today", null);
    const invalidQuickGoButton = menu.items.find(item => item.dataset.go === "unknown");
    assert.ok(invalidQuickGoButton);
    menu.onclick({ target: invalidQuickGoButton, stopPropagation() {} });
    assert.equal(main.dataset.tab, "more");
    assert.equal(main.dataset.sub, "settings");
    assert.equal(menu, null);
    assert.equal(listeners.size, 0);
    D.settings.qa1 = "areas";

    openContext("tasks", null);
    const originalNew = A.new, created = [];
    A.new = data => created.push(data);
    try {
      const create = menu.items[0];
      let propagationStopped = false;
      menu.onclick({ target: create, stopPropagation() { propagationStopped = true; } });
      assert.equal(propagationStopped, true);
      assert.deepEqual(created, [{ type: "tasks" }]);
      assert.equal(menu, null);
      assert.equal(doc.activeElement, fab);
      assert.equal(listeners.size, 0);
    } finally {
      A.new = originalNew;
      if (menu) fabGo();
    }
  } finally {
    if (menu) fabGo();
    goTab("today");
    for (const [name, view] of originalViews) {
      if (view) views[name] = view;
      else delete views[name];
    }
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
});
