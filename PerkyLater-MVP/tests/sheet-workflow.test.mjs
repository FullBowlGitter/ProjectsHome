import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, today, add, clearUndo, popUndo, diffMerge, mergeData } from "../js/core.js";
import { undoDepth } from "../js/undo.js";
import { A, openEntity, globalSearch, views, refreshEditorSheets } from "../js/views.js";
import { closeSheet, sheetHistoryDepth, tryClose } from "../js/ui.js";
import { storageMock } from "./storage-mock.mjs";

beforeEach(() => {
  setD(fresh({}));
  D.settings.fx = "Off";
  clearUndo();
});

function createSheetHarness() {
  let current = null;
  const classes = new Set(), dayButtons = [], linkedButtons = [], jumpButtons = [], overlays = [], routineRows = [];
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} }, append() {} };
  const fab = { innerHTML: "", tabIndex: 0, setAttribute() {}, removeAttribute() {} };
  const makeControl = id => ({
    id, value: "", dataset: {}, style: {}, hidden: false, disabled: false, offsetParent: {}, isConnected: true,
    setAttribute() {}, removeAttribute() {}, closest: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 44, height: 44 }),
    focus() { doc.activeElement = this; },
  });
  const controls = {
    dt: makeControl("dt"), sv: makeControl("sv"), cn: makeControl("cn"),
    hprev: makeControl("hprev"), hnext: makeControl("hnext"), hdn: makeControl("hdn"), hed: makeControl("hed"),
    de: makeControl("de"), dc: makeControl("dc"), dadd: makeControl("dadd"),
    rl: makeControl("rl"), ra: makeControl("ra"), rb: makeControl("rb"),
    rn: makeControl("rn"), rnt: makeControl("rnt"), cx: makeControl("cx"),
    rows: Object.assign(makeControl("rows"), { querySelectorAll: selector => selector === ".rx" ? routineRows : [] }),
    gsq: Object.assign(makeControl("gsq"), { addEventListener(type, handler) { this.handler = handler; } }),
    gsr: Object.assign(makeControl("gsr"), { innerHTML: "", querySelectorAll: () => [] }),
    qx: Object.assign(makeControl("qx"), { addEventListener(type, handler) { this.handler = handler; } }),
    qxpreview: Object.assign(makeControl("qxpreview"), { innerHTML: "" }),
    qh: makeControl("qh"), qpbox: makeControl("qpbox"), qs: makeControl("qs"),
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
      if (selector.startsWith("#triage-")) return current?.querySelector(selector) || null;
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
        contains: el => el === sheetEl || el === content || [...localControls.values()].includes(el),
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
    doc, dayButtons, linkedButtons, jumpButtons, overlays, routineRows, controls, toastEl,
    get current() { return current; },
  };
}

async function withSheetHarness(run) {
  const harness = createSheetHarness();
  const values = {
    document: harness.doc,
    localStorage: storageMock(),
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  await closeSheet();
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
    assert.equal(await popUndo(), true);
    assert.deepEqual(D.habits[0].log, [date]);
    assert.ok(harness.current.firstElementChild.innerHTML.includes("hdone"));
    assert.equal(await popUndo(), true);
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
    await closeSheet();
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

test("editor save rejects a same-ID remote replacement without a refresh notification (PL-006)", async () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.notes.push({ id: "n1", title: "Original", body: "Original body", category: "", tags: [], status: "Unprocessed", pinned: "No", created_at: old, updated_at: old });
  await withSheetHarness(async harness => {
    const values = { f_title: "Original", f_body: "Original body", f_category: "", f_tags: "", f_status: "Unprocessed", f_pinned: "No" };
    for (const [id, value] of Object.entries(values)) harness.controls[id] = { value, dataset: {}, classList: { contains: () => false } };
    openEntity("notes", "n1", { mode: "edit" });
    const remote = { ...D.notes[0], title: "Remote", body: "Remote body", updated_at: "2099-01-01T00:00:00.000Z" };
    D.notes = [remote];
    harness.controls.f_title.value = "Local stale";
    const before = JSON.stringify(D.notes);
    assert.equal(await harness.controls.sv.onclick(), false);
    assert.equal(JSON.stringify(D.notes), before);
    assert.equal(D.notes[0], remote);
    assert.equal(harness.current.dataset.stale, "1");
    assert.match(harness.toastEl.textContent, /changed or was removed in another tab/);
  });
});

test("remote refresh marks only affected editors and reopening uses a fresh baseline (PL-006)", async () => {
  D.notes.push(
    { id: "n1", title: "Original", body: "Original body", category: "", tags: [], status: "Unprocessed", pinned: "No" },
    { id: "n2", title: "Unrelated", body: "Unrelated body", category: "", tags: [], status: "Unprocessed", pinned: "No" },
  );
  await withSheetHarness(async harness => {
    openEntity("notes", "n1", { mode: "edit" });
    D.notes.push({ id: "n3", title: "Addition", body: "Addition body", category: "", tags: [], status: "Unprocessed", pinned: "No" });
    refreshEditorSheets();
    assert.equal(harness.current.dataset.stale, undefined);
    D.notes = [{ ...D.notes[0], title: "Remote", updated_at: "2099-01-01T00:00:00.000Z" }, D.notes[1], D.notes[2]];
    refreshEditorSheets();
    assert.equal(harness.current.dataset.stale, "1");
    await closeSheet();
    openEntity("notes", "n1", { mode: "edit" });
    refreshEditorSheets();
    assert.equal(harness.current.dataset.stale, undefined);
  });
});

test("linked-task, relation, and global-search markup escapes imported IDs (final audit)", async () => {
  const attack = 'bad"><img src=x onerror="alert(1)">';
  D.people.push(
    { id: "me", name: "Me", me: true, groups: [] },
    { id: "person", name: "Person", groups: [attack], contacts: [], quotes: [] },
    { id: attack, name: "Other", groups: [], contacts: [], quotes: [] },
  );
  D.groups.push({ id: attack, name: "Group", kind: "Other" });
  D.relTypes.push({ id: attack, name: "Friend", inverse: attack, mode: "Mutual" });
  D.rels.push(
    { id: "rel-me", a: "person", b: "me", type: attack },
    { id: "rel-other", a: "person", b: attack, type: attack },
  );
  D.tasks.push({ id: attack, title: "Linked task", done: false, priority: "Important", people: ["person"], places: [], tags: [], checklist: [] });
  await withSheetHarness(async harness => {
    assert.equal(openEntity("people", "person", { mode: "edit" }), true);
    const edit = harness.current.innerHTML;
    assert.equal(edit.includes("<img"), false);
    assert.ok(edit.includes('data-jt="bad&quot;&gt;&lt;img'));
    assert.ok(edit.includes('value="bad&quot;&gt;&lt;img'));

    harness.controls.rl.onclick();
    const relations = harness.current.innerHTML;
    assert.equal(relations.includes("<img"), false);
    assert.ok(relations.includes('data-o="bad&quot;&gt;&lt;img'));
    assert.ok(relations.includes('data-jg="bad&quot;&gt;&lt;img'));

    globalSearch();
    harness.controls.gsq.value = "linked";
    harness.controls.gsq.handler();
    const search = harness.controls.gsr.innerHTML;
    assert.equal(search.includes("<img"), false);
    assert.ok(search.includes('data-gi="bad&quot;&gt;&lt;img'));
  });
});

test("Global Search and Quick Capture focus mounted inputs synchronously (final audit)", async () => {
  await withSheetHarness(async harness => {
    globalSearch();
    assert.equal(harness.doc.activeElement, harness.controls.gsq);
    await closeSheet();
    assert.equal(harness.current, null);

    A.cap();
    assert.equal(harness.doc.activeElement, harness.controls.qx);
    await closeSheet();
    assert.equal(harness.current, null);
  });
});

test("routine saves stamp new and edited records so merges retain exercise changes (final audit)", async () => {
  const exerciseRow = name => ({
    querySelectorAll: () => [["n", name], ["s", "3"], ["r", "5"], ["w", "80"], ["note", ""]].map(([k, value]) => ({ dataset: { k }, value })),
  });
  await withSheetHarness(async harness => {
    harness.routineRows.push(exerciseRow("Squat"));
    harness.controls.rn.value = "New routine";
    harness.controls.rnt.value = "Notes";
    A.rt({});
    await harness.controls.sv.onclick();
    assert.equal(D.routines.length, 1);
    const created = D.routines[0];
    assert.ok(created.id && created.created_at && created.updated_at);
    assert.equal(created.ex[0].n, "Squat");

    const old = "2000-01-01T00:00:00.000Z";
    created.created_at = old;
    created.updated_at = old;
    const before = fresh({ routines: structuredClone(D.routines) });
    harness.routineRows.splice(0, harness.routineRows.length, exerciseRow("Deadlift"));
    harness.controls.rn.value = "Edited routine";
    A.rt({ id: created.id });
    await harness.controls.sv.onclick();
    assert.equal(D.routines[0].title, "Edited routine");
    assert.equal(D.routines[0].ex[0].n, "Deadlift");
    assert.equal(D.routines[0].created_at, old);
    assert.notEqual(D.routines[0].updated_at, old);
    assert.equal(diffMerge(before, D).updated.length, 1);
    assert.deepEqual(mergeData(before, D), { added: 0, updated: 1 });
    assert.equal(before.routines[0].title, "Edited routine");
    assert.equal(before.routines[0].ex[0].n, "Deadlift");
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
    assert.equal(await popUndo(), true);
    assert.equal(D.days[date], undefined);

    A.dtype({ d: date });
    harness.controls.dt.value = "";
    await harness.controls.sv.onclick();
    assert.equal(undoDepth(), 0);
    assert.equal(harness.current, null);
  });
});

test("Morning Brew completes all three steps with undoable tasks and a daily finish state (AUD-031)", async () => {
  const date = today();
  D.tasks.push({ id: "t1", title: "Plan", done: false, due: add(date, -1), priority: "Important", energy: "Quick win", people: [], tags: [], checklist: [] });
  D.events.push({ id: "e1", title: "Coffee <Chat>", date, time: "09:00", kind: "Meeting" });
  D.habits.push({ id: "h1", title: "Read", freq: "Daily", group: "Morning", log: [date], rest: [] });
  await withSheetHarness(async harness => {
    assert.ok(views.today().includes('data-a="triage"'));
    assert.equal(A.triage(), true);
    assert.equal(harness.current.dataset.tag, "morning-brew");
    assert.ok(harness.current.innerHTML.includes("Step 1 of 3"));
    await harness.current.querySelector("#triage-action-0-0").onclick();
    assert.equal(D.tasks[0].due, date);
    assert.equal(undoDepth(), 1);
    harness.current.querySelector("#triage-next").onclick();
    assert.ok(harness.current.innerHTML.includes("Step 2 of 3"));
    await harness.current.querySelector("#triage-next-0").onclick();
    assert.equal(D.tasks[0].next, true);
    assert.equal(undoDepth(), 2);
    harness.current.querySelector("#triage-next").onclick();
    assert.ok(harness.current.innerHTML.includes("Step 3 of 3"));
    assert.ok(harness.current.innerHTML.includes("Coffee &lt;Chat&gt;"));
    assert.ok(harness.current.innerHTML.includes("Read"));
    assert.ok(harness.current.innerHTML.includes("1 Do next priority"));
    await harness.current.querySelector("#triage-finish").onclick();
    assert.equal(harness.current, null);
    assert.equal(D.settings.lastTriage, date);
    assert.equal(harness.toastEl.textContent, "Your day is ready");
    assert.ok(!views.today().includes('data-a="triage"'));
    assert.equal(A.triage(), false);
    assert.equal(harness.current, null);
  });
});

test("Morning Brew refreshes the current step after undo (AUD-031)", async () => {
  const date = today(), old = add(date, -1);
  D.tasks.push({ id: "t1", title: "Undo me", done: false, due: old, priority: "Important" });
  await withSheetHarness(async harness => {
    A.triage();
    await harness.current.querySelector("#triage-action-0-0").onclick();
    assert.equal(D.tasks[0].due, date);
    assert.equal(harness.current.innerHTML.includes("No overdue tasks"), true);
    assert.equal(await popUndo(), true);
    assert.equal(D.tasks[0].due, old);
    assert.equal(harness.current.dataset.tag, "morning-brew");
    assert.ok(harness.current.innerHTML.includes("Undo me"));
    await closeSheet();
  });
});

test("Morning Brew overdue actions preserve snooze, park, and repeating Done behavior (AUD-031)", async () => {
  await withSheetHarness(async harness => {
    const date = today(), old = add(date, -2);
    setD(fresh({}));
    D.tasks.push({ id: "week", title: "Week", done: false, due: old, priority: "Important" });
    A.triage();
    await harness.current.querySelector("#triage-action-0-1").onclick();
    assert.equal(D.tasks[0].due, add(old, 7));
    await closeSheet();

    setD(fresh({}));
    D.tasks.push({ id: "park", title: "Park", done: false, due: old, priority: "Important" });
    A.triage();
    await harness.current.querySelector("#triage-action-0-2").onclick();
    assert.equal(D.tasks[0].parked, true);
    await closeSheet();

    setD(fresh({}));
    D.settings.fx = "Off";
    D.tasks.push({ id: "done", title: "Done", done: false, due: old, repeat: "Daily", priority: "Important", checklist: [] });
    A.triage();
    await harness.current.querySelector("#triage-action-0-3").onclick();
    assert.equal(D.tasks[0].done, true);
    assert.equal(D.tasks[0].spawned, true);
    assert.equal(D.tasks.length, 2);
    assert.equal(D.tasks[1].due, add(date, 1));
    assert.equal(D.tasks[1].done, false);
    await closeSheet();
  });
});

test("Morning Brew enforces three Do next picks and filters candidates by energy (AUD-031)", async () => {
  const date = today();
  await withSheetHarness(async harness => {
    for (const [index, title] of ["Alpha", "Beta", "Gamma", "Delta"].entries()) D.tasks.push({ id: "t" + index, title, done: false, due: date, priority: "Important", energy: "Quick win" });
    A.triage();
    harness.current.querySelector("#triage-next").onclick();
    for (let index = 0; index < 3; index++) await harness.current.querySelector(`#triage-next-${index}`).onclick();
    assert.equal(D.tasks.filter(task => task.next).length, 3);
    assert.equal(undoDepth(), 3);
    await harness.current.querySelector("#triage-next-3").onclick();
    assert.equal(D.tasks.filter(task => task.next).length, 3);
    assert.equal(undoDepth(), 3);
    assert.equal(harness.toastEl.textContent, "Choose up to 3 Do next priorities");
    await harness.current.querySelector("#triage-next-0").onclick();
    assert.equal(D.tasks.filter(task => task.next).length, 2);
    assert.equal(undoDepth(), 4);
    await closeSheet();

    setD(fresh({}));
    D.tasks.push(
      { id: "quick", title: "Quick task", done: false, due: date, priority: "Important", energy: "Quick win" },
      { id: "low", title: "Low task", done: false, due: date, priority: "Important", energy: "Low energy" },
    );
    A.triage();
    harness.current.querySelector("#triage-next").onclick();
    await harness.current.querySelector("#triage-energy-2").onclick();
    assert.equal(D.settings.energy, "Low energy");
    assert.ok(harness.current.innerHTML.includes("Low task"));
    assert.ok(!harness.current.innerHTML.includes("Quick task"));
    await closeSheet();
  });
});

test("Morning Brew requires recovery from existing over-selection before advancing (Phase 6 audit)", async () => {
  const date = today();
  for (let index = 0; index < 4; index++) D.tasks.push({ id: "t" + index, title: "Task " + index, done: false, due: date, next: true, priority: "Important" });
  await withSheetHarness(async harness => {
    A.triage();
    harness.current.querySelector("#triage-next").onclick();
    assert.ok(harness.current.innerHTML.includes("Remove 1 to continue"));
    harness.current.querySelector("#triage-next").onclick();
    assert.ok(harness.current.innerHTML.includes("Step 2 of 3"));
    assert.equal(harness.toastEl.textContent, "Remove 1 Do next priority to continue");
    assert.ok(harness.current.innerHTML.includes('id="triage-dismiss"'));
    await harness.current.querySelector("#triage-next-0").onclick();
    assert.equal(D.tasks.filter(task => task.next).length, 3);
    harness.current.querySelector("#triage-next").onclick();
    assert.ok(harness.current.innerHTML.includes("Step 3 of 3"));
    await closeSheet();
  });
});

test("Morning Brew Not now and close-during-action dismiss once without reopening (AUD-031)", async () => {
  const date = today();
  await withSheetHarness(async harness => {
    D.tasks.push({ id: "t1", title: "Task", done: false, due: add(date, -1), priority: "Important" });
    A.triage();
    await harness.current.querySelector("#triage-dismiss").onclick();
    assert.equal(harness.current, null);
    assert.equal(D.settings.lastTriage, date);

    setD(fresh({}));
    D.tasks.push({ id: "t2", title: "Async", done: false, due: add(date, -1), priority: "Important" });
    A.triage();
    const pending = harness.current.querySelector("#triage-action-0-0").onclick();
    await closeSheet();
    await pending;
    assert.equal(harness.current, null);
    assert.equal(D.settings.lastTriage, date);
    assert.equal(D.tasks[0].due, date);
  });
});

test("saving sheets cannot be discarded while persistence is pending (PL-005)", async () => {
  await withSheetHarness(async harness => {
    A.cap();
    harness.current.dataset.dirty = "1";
    harness.current.dataset.saving = "1";
    assert.equal(await tryClose(), false);
    assert.equal(harness.current.dataset.tag, "cap");
    assert.equal(harness.overlays.length, 0);
    assert.equal(harness.toastEl.textContent, "Saving changes…");
  });
});
