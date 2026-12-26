import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { D, setD, fresh, today, clearUndo, setTaskFilt, S, undoDepth } from "../js/core.js";
import {
  recipeCard, recipeSearchText, buildWorkoutForm, views, filterCards, syncGroupOpen,
  toggleListFilter, toggleListFilterTarget, groupOpenState, setTaskQ, captureFocus, restoreFocus,
  taskCard, groupTasks, reviewView, dataView, A, UNDO, UNDO_COLLECTIONS, msel,
} from "../js/views.js";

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

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  for (const key of ["closed", "opened", "t:ProjectNo project", "tf"]) groupOpenState(key, false);
  setTaskFilt([]);
  setTaskQ("");
});

test("More list filter chips select, deselect, clear, and ignore invalid keys (AUD-005)", () => {
  const state = { f: { status: ["Active"] } };
  toggleListFilter(state, "mealType", "Dinner");
  assert.deepEqual(state.f.mealType, ["Dinner"]);
  toggleListFilter(state, "mealType", "Dinner");
  assert.deepEqual(state.f.mealType, []);
  toggleListFilter(state, "mealType", "Vegan");
  toggleListFilter(state, "mealType", "");
  assert.deepEqual(state.f.mealType, []);
  assert.deepEqual(state.f.status, ["Active"]);
  const before = JSON.stringify(state);
  toggleListFilter(state, "", "unexpected");
  toggleListFilter(state, undefined, "unexpected");
  assert.equal(JSON.stringify(state), before);
});

test("More filter targets use data-lvf and data-tv rather than the legacy dataset.lv (AUD-005)", () => {
  const state = {};
  toggleListFilterTarget(state, { dataset: { lvf: "mealType", tv: "Dinner" } });
  assert.deepEqual(state.f.mealType, ["Dinner"]);
  toggleListFilterTarget(state, { dataset: { lvf: "mealType", tv: "" } });
  assert.deepEqual(state.f.mealType, []);
  toggleListFilterTarget(state, { dataset: { lv: "mealType", tv: "Legacy" } });
  assert.equal("undefined" in state.f, false);
  assert.deepEqual(state.f.mealType, []);
});

test("recipe search indexes every required field and renders it on the card (AUD-007)", () => {
  const recipe = {
    id: "r1",
    title: "Chickpea curry",
    mealType: "Dinner",
    cuisine: "Indian",
    dietary: "Vegan",
    ingr: [{ t: "Chickpeas", q: 2, u: "cups" }],
    method: "Simmer slowly",
  };
  const search = recipeSearchText(recipe);
  for (const term of ["chickpea curry", "dinner", "indian", "vegan", "chickpeas", "2 cups", "simmer slowly"]) {
    assert.ok(search.includes(term), term);
  }
  assert.ok(recipeCard(recipe).includes(`data-search="${search}"`));
});

test("live search preserves group state across toggle events and renders (AUD-007)", () => {
  const makeCard = search => ({
    dataset: { search },
    textContent: search,
    hidden: false,
    parentElement: null,
    closest(selector) {
      if (selector !== "details.grp[hidden]") return null;
      let current = this.parentElement;
      while (current) {
        if (current.isGroup && current.hidden) return current;
        current = current.parentElement;
      }
      return null;
    },
  });
  const makeGroup = (key, open, children) => ({
    isGroup: true,
    dataset: { g: key },
    open,
    hidden: false,
    children,
    parentElement: null,
    querySelectorAll(selector) { return selector.startsWith(":scope > ") ? this.children : []; },
  });
  const buildView = () => {
    const alpha = makeCard("alpha"), beta = makeCard("beta"), alphaTwo = makeCard("alpha two");
    const closed = makeGroup("closed", groupOpenState("closed"), [alpha, beta]);
    const opened = makeGroup("opened", groupOpenState("opened"), [alphaTwo]);
    alpha.parentElement = beta.parentElement = closed;
    alphaTwo.parentElement = opened;
    const cards = [alpha, beta, alphaTwo], groups = [closed, opened], empty = { hidden: true };
    const root = {
      querySelectorAll(selector) { return selector === "details.grp" ? groups : cards; },
      querySelector(selector) { return selector === "[data-search-empty]" ? empty : null; },
    };
    return { root, closed, opened, empty };
  };
  const flush = view => { syncGroupOpen(view.closed); syncGroupOpen(view.opened); };
  groupOpenState("opened", true);
  let view = buildView();
  assert.equal(filterCards(view.root, "alpha", ".it[data-search]"), 2);
  assert.equal(view.closed.open, true);
  assert.equal(view.closed.hidden, false);
  assert.equal(view.opened.open, true);
  assert.equal(view.empty.hidden, true);
  flush(view);
  assert.equal(groupOpenState("opened"), true);
  assert.equal(groupOpenState("closed"), false);
  view = buildView();
  assert.equal(view.closed.open, false);
  assert.equal(filterCards(view.root, "alpha", ".it[data-search]"), 2);
  flush(view);
  assert.equal(filterCards(view.root, "", ".it[data-search]"), 3);
  flush(view);
  assert.equal(view.closed.open, false);
  assert.equal(view.opened.open, true);
  assert.equal(groupOpenState("opened"), true);
  assert.equal(groupOpenState("closed"), false);
  assert.equal(filterCards(view.root, "missing", ".it[data-search]"), 0);
  assert.equal(view.closed.hidden, true);
  assert.equal(view.opened.hidden, true);
  assert.equal(view.empty.hidden, false);
  assert.equal(filterCards(view.root, "", ".it[data-search]"), 3);
  assert.equal(view.empty.hidden, true);
  assert.equal(filterCards(view.root, "alpha", ".it[data-search]"), 2);
  assert.equal(filterCards(view.root, "", ".it[data-search]"), 3);
  flush(view); flush(view);
  assert.equal(view.closed.open, false);
  assert.equal(groupOpenState("opened"), true);
  assert.equal(groupOpenState("closed"), false);
  view.closed.open = true; syncGroupOpen(view.closed);
  assert.equal(groupOpenState("closed"), true);
  view.closed.open = false; syncGroupOpen(view.closed);
  assert.equal(groupOpenState("closed"), false);
});

test("task groups keep their keys and saved open state when rendered during search (AUD-007)", () => {
  D.tasks.push({ id: "t1", title: "Alpha", done: false, priority: "Important", people: [], tags: [], checklist: [] });
  setTaskQ("alpha");
  const key = "t:ProjectNo project";
  const groupTag = html => html.match(/<details class="grp"[^>]*>/g)?.find(tag => tag.includes(`data-g="${key}"`));
  const closed = groupTag(views.tasks());
  assert.ok(closed);
  assert.equal(closed.includes(" open"), false);
  groupOpenState(key, true);
  assert.ok(groupTag(views.tasks()).includes(" open"));
  groupOpenState(key, false);
  setTaskFilt(["inbox"]);
  assert.ok(groupTag(views.tasks()).includes(" open"));
});

test("workout editing separates routine and session notes and preserves historical titles (AUD-010)", () => {
  const existing = {
    exercise: "Original routine",
    session: [{ n: "Squat", note: "Felt strong", sets: [{ r: 5, w: 100 }] }],
  };
  const routine = {
    title: "Renamed routine",
    ex: [{ n: "Squat", note: "Brace hard", s: 3, r: 5, w: 80 }],
  };
  const editing = buildWorkoutForm(existing, routine);
  assert.equal(editing.title, "Original routine");
  assert.equal(editing.model[0].plan, "Brace hard");
  assert.equal(editing.model[0].note, "Felt strong");
  assert.deepEqual(editing.model[0].sets, [{ r: 5, w: 100 }]);
  const logging = buildWorkoutForm(null, routine);
  assert.equal(logging.title, "Renamed routine");
  assert.equal(logging.model[0].plan, "Brace hard");
  assert.equal(logging.model[0].note, "");
});

test("Calendar keeps parked events recoverable (AUD-017)", () => {
  D.events.push({ id: "p1", title: "Parked but recoverable", date: today(), kind: "Event", repeat: "None", people: [], parked: true });
  const html = views.cal();
  assert.ok(html.includes("Parked events"));
  assert.ok(html.includes("Parked but recoverable"));
  assert.ok(html.includes("data-type=\"events\" data-id=\"p1\""));
});

test("focus restoration matches dataset keys for actions, filters, selects, and navigation (AUD-001)", () => {
  const cases = [
    { a: "mo", n: "1" },
    { tfv: "parked" },
    { lvf: "status", tv: "Active" },
    { set: "taskSort" },
    { t: "cal" },
  ];
  for (const dataset of cases) {
    const doc = { activeElement: null };
    const old = { dataset, closest: () => null };
    const decoyDataset = { ...dataset }, firstKey = Object.keys(dataset)[0];
    decoyDataset[firstKey] = "different";
    const decoy = { dataset: decoyDataset };
    const replacement = { dataset: { ...dataset }, matches: () => true, focus() { doc.activeElement = this; } };
    const oldRoot = { contains: el => el === old, querySelectorAll: () => [] };
    const newRoot = { querySelectorAll: selector => selector.startsWith(".it") ? [] : [decoy, replacement] };
    withGlobal("document", doc, () => {
      doc.activeElement = old;
      const state = captureFocus(oldRoot);
      assert.deepEqual(state.keys, Object.entries(dataset));
      restoreFocus(newRoot, state);
      assert.equal(doc.activeElement, replacement);
    });
  }
});

test("More and Tasks custom filter dropdowns have labelled summaries (AUD-003)", () => {
  const more = msel({ k: "status", l: "Status" }, [], []);
  assert.ok(more.includes('<span class="lbl2" id="filter_status_lbl">Status</span>'));
  assert.ok(more.includes('<summary aria-labelledby="filter_status_lbl">'));
  const tasks = views.tasks();
  assert.ok(tasks.includes('<span class="lbl2" id="task-filter_lbl">Show</span>'));
  assert.ok(tasks.includes('<summary aria-labelledby="task-filter_lbl">'));
});

test("parked and dropped task cards expose Restore and tasks expose a Parked toggle (AUD-023)", () => {
  const base = { done: false, priority: "Important", people: [], tags: [], checklist: [] };
  const parked = taskCard({ ...base, id: "p1", title: "Parked", parked: true });
  const dropped = taskCard({ ...base, id: "d1", title: "Dropped", dropped: true });
  const active = taskCard({ ...base, id: "a1", title: "Active" });
  assert.match(parked, /data-a="tunpark" data-id="p1">Restore<\/button>/);
  assert.match(dropped, /data-a="tunpark" data-id="d1">Restore<\/button>/);
  assert.doesNotMatch(active, /data-a="tunpark"/);
  assert.ok(S.tasks.f.some(f => f.k === "parked" && f.t === "toggle"));
});

test("Weekly Review task titles open the task editor (AUD-023)", () => {
  D.tasks.push({ id: "t1", title: "Review this task", done: false, priority: "Important", people: [], tags: [], created_at: new Date().toISOString() });
  const html = reviewView();
  assert.ok(html.includes('data-a="edit" data-type="tasks" data-id="t1"'));
  assert.match(html, /<button type="button" class="card-open" data-a="edit" data-type="tasks" data-id="t1"><span class="tx"><b>Review this task<\/b><\/span><\/button>/);
});

test("Restore clears both parked and dropped state, saves, renders, and rejects invalid transitions (AUD-023)", () => {
  D.tasks.push({ id: "t1", title: "Recover me", done: false, priority: "Important", people: [], tags: [], due: today(), parked: true, dropped: true, updated_at: "2000-01-01T00:00:00.000Z" });
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", querySelectorAll: () => [] };
  const doc = { activeElement: null, title: "", querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : null };
  let writes = 0;
  const storage = { setItem() { writes++; } };
  withGlobal("document", doc, () => withGlobal("localStorage", storage, () => {
    assert.equal(A.tunpark({ id: "t1" }), true);
    assert.equal(D.tasks[0].parked, false);
    assert.equal(D.tasks[0].dropped, false);
    assert.notEqual(D.tasks[0].updated_at, "2000-01-01T00:00:00.000Z");
    assert.equal(writes, 1);
    assert.ok(main.innerHTML.includes("Recover me"));
    assert.equal(A.tunpark({ id: "t1" }), false);
    assert.equal(A.tunpark({ id: "missing" }), false);
    assert.equal(writes, 1);
    assert.equal(UNDO.tunpark, "Task restored");
  }));
});

test("task cards and groups use current first-ID-wins entity indexes (AUD-019)", () => {
  D.projects.push({ id: "p1", title: "First project", color: "#111111" }, { id: "p1", title: "Duplicate project", color: "#222222" });
  D.events.push({ id: "e1", title: "Linked event", kind: "Event" });
  D.people.push({ id: "person", name: "Linked person" });
  D.places.push({ id: "place", name: "Linked place" });
  const task = { id: "t1", title: "Task", done: false, priority: "Important", project: "p1", event: "e1", people: ["person"], places: ["place"], tags: [], checklist: [] };
  const html = taskCard(task);
  assert.ok(html.includes("First project"));
  assert.ok(!html.includes("Duplicate project"));
  assert.ok(html.includes("Linked event"));
  assert.ok(html.includes("Linked person"));
  assert.ok(html.includes("Linked place"));
  D.projects[0].title = "Updated project";
  assert.ok(taskCard(task).includes("Updated project"));
  assert.equal(groupTasks([task], "Project")[0].t, "Updated project");
});

test("undoable actions map to collection patches except manually snapshotted pact (AUD-020)", () => {
  assert.deepEqual(UNDO_COLLECTIONS, {
    tog: "tasks", tunpark: "tasks", tstale: "tasks", hab: "habits",
    hrest: "habits", achk: "areas", groceries: "tasks",
  });
  assert.equal(UNDO_COLLECTIONS.pact, undefined);
});

test("cancelled async project activation does not clone or push undo (AUD-020)", async () => {
  for (let i = 0; i < 4; i++) D.projects.push({ id: "active" + i, status: "Active" });
  D.projects.push({ id: "target", status: "Parking lot" });
  const original = globalThis.structuredClone;
  let clones = 0;
  await withGlobalAsync("structuredClone", value => { clones++; return original(value); }, async () => {
    assert.equal(await A.pact({ id: "target" }, null, async () => false), false);
  });
  assert.equal(clones, 0);
  assert.equal(undoDepth(), 0);
  assert.equal(D.projects.find(p => p.id === "target").status, "Parking lot");
});

test("Backup view stays empty and serializes only on explicit generation (AUD-020)", () => {
  D.tasks.push({ id: "t1", title: "Unique backup marker" });
  const html = withGlobal("screen", { width: 375, height: 812 }, () => withGlobal("innerWidth", 375, () => withGlobal("innerHeight", 812, () => dataView())));
  assert.ok(!html.includes("Unique backup marker"));
  assert.match(html, /<textarea id="bk"[^>]*><\/textarea>/);
  assert.ok(html.includes('data-a="genbk"'));
  const box = { value: "" }, toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#bk" ? box : selector === "#toast" ? toastEl : null };
  withGlobal("document", doc, () => withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => {
    A.genbk();
    const parsed = JSON.parse(box.value);
    assert.equal(parsed.app_version, "v30");
    assert.equal(parsed.data.tasks[0].title, "Unique backup marker");
    box.value = "";
    let clipboardWrites = 0;
    withGlobal("navigator", { clipboard: { writeText: () => { clipboardWrites++; } } }, () => A.copy());
    assert.equal(clipboardWrites, 0);
    assert.equal(toastEl.textContent, "Generate or paste a backup first");
  })));
});

test("interactive rows use buttons, workout sets are labelled, and core touch rules are 44px (AUD-003/AUD-004)", () => {
  const source = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  for (const attribute of ["data-jt", "data-o", "data-jg", "data-gt"]) {
    assert.doesNotMatch(source, new RegExp(`<div class="it" ${attribute}=`));
    assert.ok(source.includes(`<button type="button" class="it" ${attribute}=`));
  }
  assert.doesNotMatch(source, /<a[^>]*>\s*<button/);
  assert.doesNotMatch(source, /if\(type==="workouts"&&r\.session\)extra/);
  assert.ok(source.includes('aria-label="Set ${j+1} reps"'));
  assert.ok(source.includes('aria-label="Set ${j+1} weight in kg"'));
  for (const selector of ["ck", "h-btn", "search-btn"]) {
    const rule = css.match(new RegExp(`\\.${selector}\\{([^}]*)\\}`));
    assert.ok(rule, selector);
    assert.match(rule[1], /width:44px/);
    assert.match(rule[1], /height:44px/);
  }
  assert.match(css, /\.ck::before\{[^}]*inset:8px/);
});
