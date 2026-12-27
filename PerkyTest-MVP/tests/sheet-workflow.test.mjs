import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, today, clearUndo, popUndo } from "../js/core.js";
import { undoDepth } from "../js/undo.js";
import { A, openEntity } from "../js/views.js";
import { closeSheet, sheetHistoryDepth } from "../js/ui.js";

beforeEach(() => {
  setD(fresh({}));
  D.settings.fx = "Off";
  clearUndo();
});

function createSheetHarness() {
  let current = null;
  const classes = new Set(), dayButtons = [], linkedButtons = [], jumpButtons = [], overlays = [];
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} }, append() {} };
  const fab = { innerHTML: "", tabIndex: 0, setAttribute() {}, removeAttribute() {} };
  const makeControl = id => ({
    id, value: "", dataset: {}, style: {}, hidden: false, offsetParent: {}, isConnected: true,
    setAttribute() {}, removeAttribute() {}, closest: () => null,
    focus() { doc.activeElement = this; },
  });
  const controls = {
    dt: makeControl("dt"), sv: makeControl("sv"), cn: makeControl("cn"),
    hprev: makeControl("hprev"), hnext: makeControl("hnext"), hdn: makeControl("hdn"), hed: makeControl("hed"),
    de: makeControl("de"), dc: makeControl("dc"), dadd: makeControl("dadd"),
  };
  const doc = {
    activeElement: null,
    title: "",
    body: {
      classList: {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
      },
      append(el) {
        if (el.className === "sheet") current = el;
        else if (el.className === "dialog-layer") overlays.push(el);
      },
    },
    querySelector(selector) {
      if (selector === ".sheet") return current;
      if (selector === "#main") return main;
      if (selector === "#nav") return nav;
      if (selector === "#toast") return toastEl;
      if (selector === "#fab") return fab;
      if (selector.startsWith("#") && controls[selector.slice(1)]) return controls[selector.slice(1)];
      return null;
    },
    querySelectorAll: selector => selector === "#askov,#rec,.sheet" ? [...overlays, ...(current ? [current] : [])] : [],
    createElement(tag) {
      if (tag !== "div") return makeControl(tag);
      const content = {
        innerHTML: "", tabIndex: -1, dataset: {},
        focus() { doc.activeElement = this; },
      };
      const backButton = makeControl("sheet-back"), localControls = new Map();
      const localControl = selector => {
        if (!localControls.has(selector)) localControls.set(selector, makeControl(selector.slice(1)));
        return localControls.get(selector);
      };
      const sheetEl = {
        className: "", dataset: {}, style: {}, attributes: {}, dayButtons,
        firstElementChild: content,
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        addEventListener() {},
        querySelector(selector) {
          if (selector === "[data-sheet-back]") return content.innerHTML.includes("data-sheet-back") ? backButton : null;
          if (selector.startsWith("#")) return localControl(selector);
          return null;
        },
        querySelectorAll(selector) {
          if (selector === "[data-hd]") return dayButtons;
          if (selector === "[data-linked-type]") return linkedButtons;
          if (selector === "[data-jt]") return jumpButtons;
          return [];
        },
        contains: el => el === sheetEl || el === content,
        remove() {
          if (current === sheetEl) current = null;
          const overlayIndex = overlays.indexOf(sheetEl);
          if (overlayIndex >= 0) overlays.splice(overlayIndex, 1);
          if (doc.activeElement === content || doc.activeElement === backButton || [...localControls.values()].includes(doc.activeElement)) doc.activeElement = null;
        },
        set innerHTML(value) { content.innerHTML = value; },
        get innerHTML() { return content.innerHTML; },
      };
      return sheetEl;
    },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, contains: () => false,
  };
  return {
    doc, dayButtons, linkedButtons, jumpButtons, overlays, controls, toastEl,
    get current() { return current; },
  };
}

async function withSheetHarness(run) {
  const harness = createSheetHarness();
  const values = {
    document: harness.doc,
    localStorage: { setItem() {} },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  closeSheet();
  try { return await run(harness); } finally {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    }
  }
}

test("habit history day toggles share undo feedback and refresh after each restore (AUD-007)", async () => {
  const date = today();
  D.habits.push({ id: "h1", title: "Read", log: [], rest: [], freq: "Daily" });
  await withSheetHarness(async harness => {
    const button = {
      dataset: { hd: date },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 44, height: 44 }),
    };
    harness.dayButtons.push(button);
    A.hhist({ id: "h1" });
    assert.equal(harness.current.dataset.tag, "hist");
    D.habits = [{ ...D.habits[0], title: "Current after sync" }];
    assert.equal(await button.onclick(), "Habit day completed");
    assert.deepEqual(D.habits[0].log, [date]);
    assert.equal(undoDepth(), 1);
    assert.equal(harness.toastEl.textContent, "Habit day completed");
    assert.ok(harness.current.firstElementChild.innerHTML.includes("hdone"));

    assert.equal(await button.onclick(), "Habit day reopened");
    assert.deepEqual(D.habits[0].log, []);
    assert.equal(undoDepth(), 2);
    assert.equal(popUndo(), true);
    assert.deepEqual(D.habits[0].log, [date]);
    assert.ok(harness.current.firstElementChild.innerHTML.includes("hdone"));
    assert.equal(popUndo(), true);
    assert.deepEqual(D.habits[0].log, []);
    assert.equal(harness.current.firstElementChild.innerHTML.includes("hdone"), false);
    assert.equal(undoDepth(), 0);
  });
});

test("entity drill-down restores each parent through 44px Back breadcrumbs (AUD-008/AUD-029)", async () => {
  D.projects.push({ id: "p1", title: "Project <One>", status: "Active" });
  D.people.push({ id: "person", name: "Linked Person", groups: [], contacts: [], quotes: [] });
  D.tasks.push({ id: "t1", title: "Linked Task", done: false, priority: "Important", project: "p1", people: ["person"], places: [], tags: [], checklist: [] });
  await withSheetHarness(async harness => {
    const taskLink = { dataset: { linkedType: "tasks", linkedId: "t1" } };
    const personLink = { dataset: { linkedType: "people", linkedId: "person" } };
    harness.linkedButtons.push(taskLink, personLink);
    assert.equal(openEntity("projects", "p1"), true);
    assert.equal(sheetHistoryDepth(), 0);
    assert.equal(harness.current.innerHTML.includes("data-sheet-back"), false);

    await taskLink.onclick();
    assert.equal(harness.current.sheetContext.type, "tasks");
    assert.equal(sheetHistoryDepth(), 1);
    assert.ok(harness.current.innerHTML.includes("Back to Project &lt;One&gt;"));
    assert.ok(harness.current.innerHTML.includes('data-linked-type="people" data-linked-id="person"'));

    await personLink.onclick();
    assert.equal(harness.current.sheetContext.type, "people");
    assert.equal(sheetHistoryDepth(), 2);
    assert.ok(harness.current.innerHTML.includes("Back to Linked Task"));

    await harness.current.querySelector("[data-sheet-back]").onclick();
    assert.equal(harness.current.sheetContext.type, "tasks");
    assert.equal(sheetHistoryDepth(), 1);
    assert.ok(harness.current.innerHTML.includes("Back to Project &lt;One&gt;"));

    await harness.current.querySelector("[data-sheet-back]").onclick();
    assert.equal(harness.current.sheetContext.type, "projects");
    assert.equal(harness.current.sheetContext.mode, "detail");
    assert.equal(sheetHistoryDepth(), 0);
    assert.equal(harness.current.innerHTML.includes("data-sheet-back"), false);
  });
});

test("Back honors dirty cancellation and explicit full close clears entity history (AUD-008/AUD-029)", async () => {
  D.projects.push({ id: "p1", title: "Project", status: "Active" });
  D.tasks.push({ id: "t1", title: "Task", done: false, priority: "Important", project: "p1", people: [], places: [], tags: [], checklist: [] });
  await withSheetHarness(async harness => {
    openEntity("projects", "p1");
    openEntity("tasks", "t1");
    harness.current.dataset.dirty = "1";
    const back = harness.current.querySelector("[data-sheet-back]");
    const cancelled = back.onclick();
    assert.equal(harness.overlays.length, 1);
    harness.overlays[0].querySelector("#an").onclick();
    assert.equal(await cancelled, false);
    assert.equal(harness.current.sheetContext.type, "tasks");
    assert.equal(sheetHistoryDepth(), 1);

    const confirmed = back.onclick();
    harness.overlays[0].querySelector("#ay").onclick();
    assert.equal(await confirmed, true);
    assert.equal(harness.current.sheetContext.type, "projects");
    assert.equal(sheetHistoryDepth(), 0);

    openEntity("tasks", "t1");
    assert.equal(sheetHistoryDepth(), 1);
    closeSheet();
    assert.equal(harness.current, null);
    assert.equal(sheetHistoryDepth(), 0);
  });
});

test("Back closes cleanly when its parent was deleted and forward dirty jumps confirm first (AUD-008/AUD-029)", async () => {
  D.projects.push({ id: "p1", title: "Project", status: "Active" });
  D.people.push({ id: "person", name: "Person", groups: [], contacts: [], quotes: [] });
  D.tasks.push({ id: "t1", title: "Task", done: false, priority: "Important", project: "p1", people: [], places: [], tags: [], checklist: [] });
  await withSheetHarness(async harness => {
    openEntity("projects", "p1");
    openEntity("tasks", "t1");
    harness.current.dataset.dirty = "1";
    const cancelledJump = openEntity("people", "person");
    harness.overlays[0].querySelector("#an").onclick();
    assert.equal(await cancelledJump, false);
    assert.equal(harness.current.sheetContext.type, "tasks");
    assert.equal(sheetHistoryDepth(), 1);

    const confirmedJump = openEntity("people", "person");
    harness.overlays[0].querySelector("#ay").onclick();
    assert.equal(await confirmedJump, true);
    assert.equal(harness.current.sheetContext.type, "people");
    assert.equal(sheetHistoryDepth(), 2);

    D.tasks = [];
    await harness.current.querySelector("[data-sheet-back]").onclick();
    assert.equal(harness.current, null);
    assert.equal(sheetHistoryDepth(), 0);
  });
});

test("day overrides use object-scoped undo and skip invalid or unchanged saves (AUD-007)", async () => {
  const date = today();
  await withSheetHarness(async harness => {
    A.dtype({ d: date });
    harness.controls.dt.value = "Not a day type";
    await harness.controls.sv.onclick();
    assert.equal(D.days[date], undefined);
    assert.equal(undoDepth(), 0);
    assert.equal(harness.toastEl.textContent, "Choose a valid day type");
    assert.equal(harness.current.dataset.tag, "day");

    harness.controls.dt.value = "Day off";
    assert.equal(await harness.controls.sv.onclick(), "Day type updated");
    assert.equal(D.days[date], "Day off");
    assert.equal(undoDepth(), 1);
    assert.equal(harness.current, null);
    assert.equal(popUndo(), true);
    assert.equal(D.days[date], undefined);

    A.dtype({ d: date });
    harness.controls.dt.value = "";
    await harness.controls.sv.onclick();
    assert.equal(undoDepth(), 0);
    assert.equal(harness.current, null);
  });
});
