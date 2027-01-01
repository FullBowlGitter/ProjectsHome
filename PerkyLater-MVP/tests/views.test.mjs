import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { D, setD, fresh, today, add, pd, clearUndo, setTaskFilt, S, SCHEMA_VERSION, APP_VERSION, pushUndo, popUndo, snapshotCollection, diffMerge, mergeData } from "../js/core.js";
import { undoDepth } from "../js/undo.js";
import { views, A, UNDO, UNDO_COLLECTIONS, goTab } from "../js/views.js";
import { taskCard } from "../js/task-card.js";
import { groupTasks, currentTaskExportList } from "../js/task-view.js";
import { dayFlow } from "../js/day-flow.js";
import { evIc } from "../js/card-utils.js";
import { recipeCard, recipeSearchText, scaleRecipe } from "../js/recipe-view.js";
import { buildWorkoutForm, exerciseHistory } from "../js/workout.js";
import { filterCards, filterRenderedSearch, syncGroupOpen, groupOpenState, captureFocus, restoreFocus } from "../js/view-utils.js";
import { toggleListFilter, toggleListFilterTarget } from "../js/filters.js";
import { setTaskQ } from "../js/view-state.js";
import { dataView } from "../js/data-view.js";
import { isValidBackup } from "../js/backup.js";
import { detailHeading, contactActions, contactFormValue, quoteFormValue, peopleQuoteItems } from "../js/entity-view.js";
import { quickPreview, addCapturedRecord } from "../js/capture.js";
import { reviewTrendData, exerciseTrendData, reviewTrends, exerciseTrends } from "../js/trends.js";
import { globalSearchText } from "../js/search.js";
import { storageMock } from "./storage-mock.mjs";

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

function withActionDom(run, initialTab = "tasks") {
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", querySelectorAll: () => [] };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { activeElement: null, title: "", querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : selector === "#toast" ? toastEl : null };
  const storage = storageMock();
  return withGlobal("document", doc, () => withGlobal("localStorage", storage, () => {
    goTab(initialTab);
    return run({ main, nav, doc, storage });
  }));
}

async function withActionDomAsync(run, initialTab = "tasks") {
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", querySelectorAll: () => [] };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { activeElement: null, title: "", querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : selector === "#toast" ? toastEl : null };
  const storage = storageMock();
  return withGlobalAsync("document", doc, () => withGlobalAsync("localStorage", storage, () => withGlobalAsync("setTimeout", () => 1, () => withGlobalAsync("clearTimeout", () => {}, () => {
    goTab(initialTab);
    return run({ main, nav, doc, storage, toastEl });
  }))));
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

test("More list views fall back for unknown saved grouping fields (final audit)", () => {
  for (const group of ["not-a-field", "constructor", "__proto__"]) {
    const data = fresh({ projects: [{ id: "p1", title: "Project", status: "Active" }], settings: { lv: { projects: { g: group, f: {} } } } });
    assert.equal(isValidBackup(data), true, group);
    setD(data);
    withActionDom(({ main }) => {
      assert.doesNotThrow(() => A.sub({ k: "projects" }), group);
      assert.ok(main.innerHTML.includes('data-g="l:projects:status:Active"'), group);
    }, "more");
  }
  setD(fresh({ projects: [{ id: "p1", title: "Project", status: "Active" }], settings: { lv: { projects: { g: "none", f: {} } } } }));
  withActionDom(({ main }) => {
    A.sub({ k: "projects" });
    assert.equal(main.innerHTML.includes('data-g="l:projects:'), false);
  }, "more");
});

test("recipe search indexes every required field and renders it on the card (AUD-007)", () => {
  const recipe = {
    id: "r1",
    title: "Chickpea curry",
    mealType: "Dinner",
    cuisine: "Indian",
    dietary: "Vegan",
    ingredients: "Deleted legacy text",
    ingr: [{ t: "Chickpeas", q: 2, u: "cups" }],
    method: "Simmer slowly",
  };
  const search = recipeSearchText(recipe);
  for (const term of ["chickpea curry", "dinner", "indian", "vegan", "chickpeas", "2 cups", "simmer slowly"]) {
    assert.ok(search.includes(term), term);
  }
  assert.ok(recipeCard(recipe, new Set()).includes(`data-search="${search}"`));
  assert.equal(search.includes("deleted legacy"), false);
});

test("recipe scaling is shared by cards and grocery actions and honors explicit group state (AUD-017)", () => {
  const recipe = { id: "scale-recipe", title: "Soup", serves: "4", ingr: [{ t: "Carrots", q: 2, u: "cups" }] };
  const openGroups = new Set(["recipe:scale-recipe"]);
  assert.ok(recipeCard(recipe, openGroups).includes("1× · 4 servings"));
  assert.ok(recipeCard(recipe, openGroups).includes(" open"));
  assert.equal(scaleRecipe(recipe.id, 1), 1.25);
  assert.equal(scaleRecipe(recipe.id), 1.25);
  assert.ok(recipeCard(recipe, new Set()).includes("1.25× · 5 servings"));
  assert.equal(scaleRecipe(recipe.id, 100), 8);
  assert.equal(scaleRecipe(recipe.id, -100), .25);
});

test("rendered task search updates completed visibility and counts (AUD-017)", () => {
  const makeRow = (search, hidden = false) => ({ dataset: { search }, textContent: search, hidden, closest: () => null });
  const alpha = makeRow("alpha"), beta = makeRow("beta"), completedRow = makeRow("alpha completed");
  const empty = { hidden: true }, count = { textContent: "1" };
  const completed = {
    hidden: false,
    querySelectorAll: selector => selector === ".it[data-search]" ? [completedRow] : [],
    querySelector: selector => selector === "summary span:last-child" ? count : null,
  };
  const root = {
    querySelectorAll: selector => selector === ".it[data-search]" ? [alpha, beta, completedRow] : [],
    querySelector: selector => selector === "[data-search-empty]" ? empty : selector === "#task-completed" ? completed : null,
  };
  filterRenderedSearch({ value: " alpha " }, root);
  assert.equal(alpha.hidden, false);
  assert.equal(beta.hidden, true);
  assert.equal(completedRow.hidden, false);
  assert.equal(completed.hidden, false);
  assert.equal(count.textContent, 1);
  assert.equal(empty.hidden, true);
  filterRenderedSearch({ value: "missing" }, root);
  assert.equal(completed.hidden, true);
  assert.equal(count.textContent, 0);
  assert.equal(empty.hidden, false);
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

test("imported icons, task IDs, and group titles cannot inject HTML (Phase 4 audit)", () => {
  const icon = evIc({ kind: "Event", icon: '<img src=x onerror="alert(1)">' });
  assert.ok(icon.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  assert.equal(icon.includes("<img"), false);
  const task = {
    id: 'bad"><img src=x onerror="alert(1)">', title: "Imported", done: false, parked: true,
    priority: "Important", people: [], tags: [], checklist: [{ t: "Step", done: false }],
  };
  const card = taskCard(task);
  assert.equal(card.includes("<img"), false);
  assert.ok(card.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  D.projects.push({ id: "p1", title: '<img src=x onerror="alert(1)">', status: "Active" });
  D.tasks.push({ ...task, id: "t1", project: "p1", parked: false });
  const html = withActionDom(({ main }) => main.innerHTML);
  assert.equal(html.includes('<img src=x onerror="alert(1)">'), false);
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("legacy habit, upcoming, recipe, and task markup escapes imported values (final audit)", () => {
  const attack = '<img src=x onerror="alert(1)">', id = 'bad"><img src=x onerror="alert(1)">';
  D.habits.push({ id, title: "Habit", freq: "Daily", log: [], rest: [] });
  const habits = views.habits();
  assert.equal(habits.includes("<img"), false);
  assert.ok(habits.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));

  D.habits = [];
  D.events.push({ id: "event", title: "Future", date: add(today(), 1), time: "09:00" + attack, sub: attack, people: [] });
  const home = views.today();
  assert.equal(home.includes("<img"), false);
  assert.ok(home.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));

  D.events = [];
  const recipe = recipeCard({ id: "recipe", title: "Recipe", prepTime: attack, cookTime: "", ingr: [] }, new Set());
  assert.equal(recipe.includes("<img"), false);
  assert.ok(recipe.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));

  const task = taskCard({ id: "task", title: "Task", done: false, due: `2026-${attack}-01`, priority: "Important", people: [], tags: [], checklist: [] });
  assert.equal(task.includes("<img"), false);
  assert.equal(task.includes("NaN"), false);
  assert.equal(task.includes("Due"), false, "malformed due dates are not rendered");
});

test("malformed task dates render neither NaN nor raw markup (PL-002)", () => {
  const attack = '<img src=x onerror="alert(1)">';
  for (const due of [`2020-${attack}-01`, `2999-${attack}-01`, "2026-13-45", "not-a-date", "2026-02-30"]) {
    const card = taskCard({ id: "task", title: "Task", done: false, due, start: due, priority: "Important", people: [], tags: [], checklist: [] });
    assert.equal(card.includes("NaN"), false, `taskCard due: ${due}`);
    assert.equal(card.includes("<img"), false, `taskCard due: ${due}`);
    assert.equal(card.includes("Due"), false, `taskCard due: ${due}`);
    const subtitle = S.tasks.su({ id: "task", title: "Task", done: false, due, start: due, checklist: [] });
    assert.equal(subtitle.includes("NaN"), false, `subtitle due: ${due}`);
    assert.equal(subtitle.includes("<img"), false, `subtitle due: ${due}`);
  }
  const valid = taskCard({ id: "task", title: "Task", done: false, due: add(today(), 7), start: today(), priority: "Important", people: [], tags: [], checklist: [] });
  assert.ok(valid.includes("Due"), "valid due dates still render");
  assert.ok(valid.includes("Start"), "valid start dates still render");
});

test("collection rows and linked pills reject imported markup and unsafe colors (final audit)", () => {
  const id = 'bad"><img src=x onerror="alert(1)">';
  D.projects.push({ id, title: "Project", status: "Active", color: "red;background-image:url(https://example.test/tracker)" });
  const html = withActionDom(({ main }) => {
    A.sub({ k: "projects" });
    return main.innerHTML;
  }, "more");
  assert.equal(html.includes("<img"), false);
  assert.equal(html.includes("background-image"), false);
  assert.ok(html.includes("--c:var(--acc)"));

  D.tasks.push({ id: "task", title: "Task", done: false, project: id, priority: "Important", people: [], tags: [], checklist: [] });
  const card = taskCard(D.tasks[0]);
  assert.equal(card.includes("background-image"), false);
  assert.ok(card.includes("--c:var(--acc)"));
});

test("Fitness routines tolerate linked legacy workouts without dates (final audit)", () => {
  D.routines.push({ id: "routine", title: "Routine", ex: [] });
  D.workouts.push({ id: "workout", routine: "routine", exercise: "Legacy workout", session: [] });
  withActionDom(({ main }) => {
    A.sub({ k: "routines" });
    assert.ok(main.innerHTML.includes("Routine"));
    assert.ok(main.innerHTML.includes("0 exercises"));
  }, "more");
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

test("legacy workout history opens with its historical sets intact (Phase 5 audit)", () => {
  const form = buildWorkoutForm({ id: "w2", exercise: "Squat", reps: 3, weight: 120, sets: 2 }, null);
  assert.equal(form.title, "Squat");
  assert.deepEqual(form.model, [{
    n: "Squat", plan: "", note: "", sets: [{ r: 3, w: 120 }, { r: 3, w: 120 }],
  }]);
});

test("exercise history links logged workouts and preserves read-only legacy rows (AUD-027)", () => {
  const workouts = [
    { id: "w1", routine: "r1", date: "2026-01-01", session: [{ n: "Squat", sets: [{ r: 5, w: 100 }] }, { n: "Bench", sets: [{ r: 5, w: 80 }] }] },
    { id: "w2", routine: "", date: "2026-01-03", exercise: "Squat", reps: 3, weight: 120, sets: 2 },
  ];
  const routines = [{ log: [{ d: "2026-01-02", ex: [{ n: "Squat", r: 4, w: 90 }] }] }];
  const history = exerciseHistory(workouts, routines, "Squat");
  assert.deepEqual(history.map(row => [row.id, row.routine, row.date]), [["w2", "", "2026-01-03"], ["", "", "2026-01-02"], ["w1", "r1", "2026-01-01"]]);
  assert.equal(history[0].sets.length, 2);
  assert.deepEqual(history[1].sets.map(set => [set.r, set.w]), [[4, 90]]);
  assert.deepEqual(history[2].sets.map(set => [set.r, set.w]), [[5, 100]]);
  assert.equal(exerciseHistory(workouts, routines, "Missing").length, 0);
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
    { clAdd: "quick-focus" },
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
  D.notes.push({ id: "n1", body: "First", status: "Unprocessed" }, { id: "n2", body: "Second", status: "Processed" });
  const { more, tasks } = withActionDom(({ main }) => {
    goTab("more");
    A.sub({ k: "notes" });
    const moreHtml = main.innerHTML;
    goTab("tasks");
    return { more: moreHtml, tasks: main.innerHTML };
  });
  assert.ok(more.includes('<span class="lbl2" id="filter_status_lbl">Status</span>'));
  assert.ok(more.includes('<summary aria-labelledby="filter_status_lbl">'));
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
  const html = withActionDom(({ main }) => { goTab("more"); A.sub({ k: "review" }); return main.innerHTML; });
  assert.ok(html.includes('data-a="edit" data-type="tasks" data-id="t1"'));
  assert.match(html, /<button type="button" class="card-open" data-a="edit" data-type="tasks" data-id="t1"><span class="tx"><b>Review this task<\/b><\/span><\/button>/);
});

test("Restore clears both parked and dropped state, saves, renders, and rejects invalid transitions (AUD-023)", async () => {
  D.tasks.push({ id: "t1", title: "Recover me", done: false, priority: "Important", people: [], tags: [], due: today(), parked: true, dropped: true, updated_at: "2000-01-01T00:00:00.000Z" });
  await withActionDomAsync(async ({ main, storage }) => {
    goTab("tasks");
    assert.equal(await A.tunpark({ id: "t1" }), true);
    assert.equal(D.tasks[0].parked, false);
    assert.equal(D.tasks[0].dropped, false);
    assert.notEqual(D.tasks[0].updated_at, "2000-01-01T00:00:00.000Z");
    assert.equal(storage.writes, 1);
    assert.ok(main.innerHTML.includes("Recover me"));
    assert.equal(await A.tunpark({ id: "t1" }), false);
    assert.equal(await A.tunpark({ id: "missing" }), false);
    assert.equal(storage.writes, 1);
    assert.equal(UNDO.tunpark, "Task restored");
  });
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

test("task card linked pills are sibling buttons and metadata stays non-interactive (AUD-005)", () => {
  D.projects.push({ id: "project", title: "Project <One>", color: "#123456", status: "Active" });
  D.events.push({ id: "event", title: "Linked event", kind: "Event" });
  D.people.push({ id: "person", name: "Linked person" });
  D.places.push({ id: "place", name: "Linked place" });
  const html = taskCard({
    id: "task", title: "Task", done: false, priority: "Important", project: "project", event: "event",
    people: ["person"], places: ["place"], tags: ["home"], checklist: [], due: today(), start: today(),
  });
  for (const [type, id] of [["projects", "project"], ["events", "event"], ["places", "place"], ["people", "person"]]) {
    assert.ok(html.includes(`data-nav-type="${type}" data-nav-id="${id}"`), `${type} link`);
  }
  assert.equal((html.match(/<button type="button" class="pill pill-link /g) || []).length, 4);
  assert.ok(html.includes("Project &lt;One&gt;"));
  assert.ok(!html.includes("Project <One>"));
  assert.ok(html.includes('<span class="pill p-Important">Important</span>'));
  assert.ok(html.includes('<span class="pill mono">Due '));
  assert.ok(html.includes('<span class="pill tag">Start '));
  assert.ok(html.includes('<span class="pill tag">#home</span>'));

  const openStart = html.indexOf('<button type="button" class="card-open"');
  const openEnd = html.indexOf("</button>", openStart);
  const openHtml = html.slice(openStart, openEnd);
  assert.ok(openStart >= 0 && openEnd > openStart);
  assert.equal((openHtml.match(/<button\b/g) || []).length, 1);
  assert.ok(!openHtml.includes("data-nav-type"));
  assert.ok(html.indexOf('<div class="card-pills">') > openEnd);
});

test("checklist Convert is a labelled sibling of the checkbox row (AUD-006)", () => {
  D.tasks.push({
    id: "convert-view", title: "Checklist task", done: false, priority: "Important", people: [], tags: [],
    checklist: [{ t: "Step <1>", done: false }],
  });
  withActionDom(() => {
    A.tcl({ id: "convert-view" });
    const html = taskCard(D.tasks[0]);
    const rowStart = html.indexOf('<div class="clr-row">');
    const checkboxStart = html.indexOf('<div class="clr"', rowStart);
    const checkboxEnd = html.indexOf("</div>", checkboxStart);
    const checkbox = html.slice(checkboxStart, checkboxEnd);
    const convertStart = html.indexOf('<button type="button" class="chk-convert"', checkboxEnd);
    assert.ok(rowStart >= 0 && checkboxStart > rowStart && checkboxEnd > checkboxStart);
    assert.ok(!checkbox.includes("<button"));
    assert.ok(!checkbox.includes("chk2task"));
    assert.ok(convertStart > checkboxEnd);
    assert.ok(html.slice(convertStart).includes('data-a="chk2task" data-id="convert-view" data-i="0"'));
    assert.ok(html.slice(convertStart).includes('aria-label="Convert Step &lt;1&gt; to task"'));
    assert.ok(html.slice(convertStart).includes(">Convert</button>"));
  });
});

test("expanded checklists keep a labelled quick-add row visible when all items are done (AUD-010)", () => {
  D.tasks.push({
    id: "quick-\"<", title: "Quick add", done: false, priority: "Important", people: [], tags: [],
    checklist: [{ t: "Done", done: true }],
  });
  withActionDom(() => {
    A.tcl({ id: "quick-\"<" });
    const html = taskCard(D.tasks[0]), rowStart = html.indexOf('<div class="cl-add-row">');
    const openStart = html.indexOf('<button type="button" class="card-open"');
    const openEnd = html.indexOf("</button>", openStart);
    assert.ok(html.includes("All done."));
    assert.ok(rowStart > openEnd);
    assert.ok(html.includes('data-cl-add="quick-&quot;&lt;"'));
    assert.ok(html.includes('data-a="cladd" data-id="quick-&quot;&lt;"'));
    assert.equal((html.slice(rowStart).match(/aria-label="Add checklist item"/g) || []).length, 2);
    const inputStart = html.indexOf('<input type="text" class="cl-add-input"', rowStart);
    const buttonStart = html.indexOf('<button type="button" class="sm cl-add-button"', rowStart);
    assert.ok(inputStart > rowStart && buttonStart > inputStart);
    A.tcl({ id: "quick-\"<" });
    assert.equal(taskCard(D.tasks[0]).includes("cl-add-row"), false);
  });
});

test("checklist quick-add validates input, saves, and restores through task undo (AUD-010)", async () => {
  D.tasks.push({
    id: "quick-action", title: "Quick action", done: false, priority: "Important", people: [], tags: [],
    checklist: [], updated_at: "2000-01-01T00:00:00.000Z",
  });
  await withActionDomAsync(async ({ storage }) => {
    const input = { value: "  New step  " };
    const cl = { querySelector: selector => selector === ".cl-add-input" ? input : null };
    const el = { closest: selector => selector === ".cl" ? cl : null };
    const before = snapshotCollection("tasks");
    assert.equal(await A.cladd({ id: "quick-action" }, el), true);
    assert.deepEqual(D.tasks[0].checklist, [{ done: false, t: "New step" }]);
    assert.notEqual(D.tasks[0].updated_at, "2000-01-01T00:00:00.000Z");
    assert.ok(storage.writes > 0);
    pushUndo(before);
    assert.equal(await popUndo(), true);
    assert.deepEqual(D.tasks[0].checklist, []);
    const unchanged = JSON.stringify(D.tasks);
    input.value = "   ";
    assert.equal(await A.cladd({ id: "quick-action" }, el), false);
    assert.equal(await A.cladd({ id: "missing" }, el), false);
    assert.equal(await A.cladd({ id: "quick-action" }, { closest: () => null }), false);
    assert.equal(JSON.stringify(D.tasks), unchanged);
    D.tasks[0].checklist = "malformed";
    const malformed = JSON.stringify(D.tasks);
    input.value = "Valid";
    assert.equal(await A.cladd({ id: "quick-action" }, el), false);
    assert.equal(JSON.stringify(D.tasks), malformed);
  });
  assert.equal(UNDO.cladd, "Checklist item added");
  assert.equal(UNDO_COLLECTIONS.cladd, "tasks");
  assert.equal(UNDO_COLLECTIONS.tchk, "tasks");
});

test("parent and child task links use current indexes without per-card filtering (AUD-006)", () => {
  const makeTask = (id, title, parentTask = "") => ({
    id, title, parentTask, done: false, priority: "Important", people: [], tags: [], checklist: [],
  });
  const parent = makeTask("parent", "Parent");
  const child = makeTask("child", "Child", "parent");
  D.tasks.push(parent, child, makeTask("missing", "Missing parent", "unknown"), makeTask("parent", "Duplicate parent"));
  const parentHtml = taskCard(parent);
  assert.ok(parentHtml.includes("Child tasks:"));
  assert.ok(parentHtml.includes('data-nav-type="tasks" data-nav-id="child"'));
  const childHtml = taskCard(child);
  assert.ok(childHtml.includes("Parent task:"));
  assert.ok(childHtml.includes('data-nav-type="tasks" data-nav-id="parent"'));
  assert.ok(childHtml.includes("Parent"));
  assert.ok(!childHtml.includes("Duplicate parent"));
  assert.ok(!taskCard(D.tasks[2]).includes("task-parent"));

  const originalFilter = D.tasks.filter;
  D.tasks.filter = () => { throw new Error("Unexpected per-card task filter"); };
  try {
    assert.doesNotThrow(() => taskCard(parent));
    assert.doesNotThrow(() => taskCard(child));
  } finally {
    D.tasks.filter = originalFilter;
  }
  child.title = "Updated child";
  assert.ok(taskCard(parent).includes("Updated child"));
});

test("task export shares hierarchy indexes instead of rebuilding them per task (AUD-006)", () => {
  D.projects.push({ id: "p1", title: "Project", status: "Active" });
  for (let i = 0; i < 3; i++) {
    D.tasks.push({
      id: `t${i}`, title: `Task ${i}`, done: false, priority: "Important", project: "p1",
      people: [], places: [], tags: [], checklist: [], parentTask: i ? `t${i - 1}` : "",
    });
  }
  const originalForEach = D.tasks.forEach;
  let calls = 0;
  D.tasks.forEach = function (...args) { calls++; return originalForEach.apply(this, args); };
  try {
    setTaskQ("task");
    assert.equal(currentTaskExportList().length, 3);
    assert.ok(calls <= 2, `Filtered export rebuilt task indexes ${calls} times`);
    calls = 0;
    setTaskQ("");
    assert.equal(currentTaskExportList().length, 3);
    assert.equal(calls, 0, "Unfiltered export rebuilt hierarchy indexes");
  } finally {
    D.tasks.forEach = originalForEach;
    setTaskQ("");
  }
});

test("task editor passes the edited or retry ID into hierarchy validation (AUD-006)", () => {
  const source = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
  assert.ok(source.includes("const er=sc.chk&&sc.chk(o,id||saveId);if(er)return toast(er);"));
});

test("checklist conversion creates an isolated child and removes only the selected item (AUD-006)", async () => {
  const old = "2000-01-01T00:00:00.000Z";
  const project = { id: "p1", title: "Project", status: "Active" };
  const parent = {
    id: "convert-parent", title: "Parent", done: false, priority: "Essential", project: "p1", area: "a1",
    people: ["person"], places: ["place"], tags: ["one", "two"],
    checklist: [{ t: "First", done: false }, { t: "  Convert me  ", done: false }, { t: "Last", done: false }],
    due: today(), start: today(), repeat: "Weekly", event: "e1", notes: "Parent notes", description: "Parent description",
    created_at: old, updated_at: old,
  };
  D.projects.push(project);
  D.tasks.push(parent);
  await withActionDomAsync(async ({ main, storage }) => {
    assert.equal(await A.chk2task({ id: parent.id, i: "1" }), true);
    assert.equal(D.tasks.length, 2);
    const child = D.tasks[1];
    assert.ok(child.id && child.id !== parent.id);
    assert.equal(child.title, "Convert me");
    assert.equal(child.parentTask, parent.id);
    assert.equal(child.project, "p1");
    assert.equal(child.area, "a1");
    assert.deepEqual(child.people, ["person"]);
    assert.deepEqual(child.places, ["place"]);
    assert.deepEqual(child.tags, ["one", "two"]);
    assert.notStrictEqual(child.people, parent.people);
    assert.notStrictEqual(child.places, parent.places);
    assert.notStrictEqual(child.tags, parent.tags);
    assert.deepEqual(parent.checklist.map(item => item.t), ["First", "Last"]);
    assert.notEqual(parent.updated_at, old);
    assert.equal(child.done, false);
    assert.equal(child.priority, D.settings.defPrio);
    assert.equal(child.showFromStart, false);
    assert.deepEqual(child.checklist, []);
    assert.equal(child.due, undefined);
    assert.equal(child.start, undefined);
    assert.equal(child.repeat, undefined);
    assert.equal(child.event, undefined);
    assert.equal(child.notes, undefined);
    assert.equal(child.description, undefined);
    assert.ok(child.created_at && child.updated_at);
    assert.ok(main.innerHTML.includes("Child tasks:"));
    assert.ok(main.innerHTML.includes("Convert me"));
    assert.ok(S.projects.su(project).includes("2 open tasks"));
    assert.ok(storage.writes > 0);
    child.people.push("other");
    child.places.push("other");
    child.tags.push("other");
    assert.deepEqual(parent.people, ["person"]);
    assert.deepEqual(parent.places, ["place"]);
    assert.deepEqual(parent.tags, ["one", "two"]);
  });
});

test("undoable actions all map to collection patches (AUD-007/AUD-020)", () => {
  assert.deepEqual(UNDO_COLLECTIONS, {
    tog: "tasks", tunpark: "tasks", tstale: "tasks", hab: "habits",
    hrest: "habits", achk: "areas", chk2task: "tasks", tchk: "tasks", cladd: "tasks",
    pact: "projects", snooze: "tasks", trtoday: "tasks", trnext: "tasks", groceries: "tasks",
  });
  assert.equal(UNDO.chk2task, "Checklist item converted to task");
  assert.equal(UNDO.tchk, "Checklist updated");
  assert.equal(UNDO.snooze, "Task snoozed");
});

test("checklist conversion rejects invalid parents, indices, and titles without mutation (AUD-006)", async () => {
  const parent = {
    id: "invalid-parent", title: "Parent", done: false, priority: "Important", people: [], tags: [],
    checklist: [{ t: "  ", done: false }, { t: "Valid", done: false }], updated_at: "2000-01-01T00:00:00.000Z",
  };
  D.tasks.push(parent, { id: "broken", title: "Broken", checklist: null });
  await withActionDomAsync(async ({ storage }) => {
    D.tasks.push({ id: "null-item", title: "Null item", checklist: [null] });
    const before = structuredClone(D.tasks);
    for (const data of [
      { id: "missing", i: "0" }, { id: parent.id }, { id: parent.id, i: "" },
      { id: parent.id, i: "-1" }, { id: parent.id, i: "1.5" },
      { id: parent.id, i: "1e0" }, { id: parent.id, i: "01" },
      { id: parent.id, i: "99" }, { id: parent.id, i: "0" },
      { id: "null-item", i: "0" }, { id: "broken", i: "0" },
    ]) {
      assert.equal(await A.chk2task(data), false, JSON.stringify(data));
    }
    assert.deepEqual(D.tasks, before);
    assert.equal(storage.writes, 0);
  });
});

test("conversion and checklist toggles restore through tasks collection undo (AUD-006)", async () => {
  D.tasks.push({
    id: "undo-parent", title: "Parent", done: false, priority: "Important", people: [], tags: [],
    checklist: [{ t: "One", done: false }, { t: "Two", done: false }],
  });
  await withActionDomAsync(async () => {
    const original = structuredClone(D.tasks);
    let before = snapshotCollection("tasks");
    assert.equal(await A.chk2task({ id: "undo-parent", i: "0" }), true);
    assert.equal(D.tasks.length, 2);
    pushUndo(before);
    assert.equal(await popUndo(), true);
    assert.deepEqual(D.tasks, original);

    before = snapshotCollection("tasks");
    assert.equal(await A.tchk({ id: "undo-parent", i: "0" }), true);
    assert.equal(D.tasks[0].checklist[0].done, true);
    pushUndo(before);
    assert.equal(await popUndo(), true);
    assert.deepEqual(D.tasks, original);
    assert.equal(await A.tchk({ id: "undo-parent", i: "1e0" }), false);
    assert.equal(await A.tchk({ id: "undo-parent", i: "99" }), false);
    assert.deepEqual(D.tasks, original);
  });
});

test("checklist and rest actions stamp parents so merges retain their edits (final audit)", async () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.tasks.push({ id: "t1", title: "Task", done: false, checklist: [{ t: "Step", done: false }], updated_at: old });
  D.areas.push({ id: "a1", title: "Area", checklist: [{ t: "Routine", done: false }], updated_at: old });
  D.habits.push({ id: "h1", title: "Habit", log: [], rest: [], updated_at: old });
  const before = fresh({ tasks: structuredClone(D.tasks), areas: structuredClone(D.areas), habits: structuredClone(D.habits) });
  await withActionDomAsync(async () => {
    assert.equal(await A.tchk({ id: "t1", i: "0" }), true);
    assert.equal(await A.achk({ id: "a1", i: "0" }), true);
    assert.equal(await A.hrest({ id: "h1" }), true);
    assert.notEqual(D.tasks[0].updated_at, old);
    assert.notEqual(D.areas[0].updated_at, old);
    assert.notEqual(D.habits[0].updated_at, old);
    assert.equal(diffMerge(before, D).updated.length, 3);
    assert.deepEqual(mergeData(before, D), { added: 0, updated: 3 });
    assert.equal(before.tasks[0].checklist[0].done, true);
    assert.equal(before.areas[0].checklist[0].done, true);
    assert.deepEqual(before.habits[0].rest, [today()]);
  });
});

test("repeat spawning clears parentTask and does not clone existing children (AUD-006)", async () => {
  const makeTask = (id, title, parentTask = "") => ({
    id, title, parentTask, done: false, priority: "Important", people: [], tags: [], checklist: [],
  });
  const parent = {
    ...makeTask("repeat-parent", "Repeat parent", "outer"), due: today(), repeat: "daily",
    checklist: [{ t: "Step", done: true }], spawned: false,
  };
  D.tasks.push(makeTask("outer", "Outer"), parent, makeTask("existing-child", "Existing child", parent.id));
  await withActionDomAsync(async () => {
    assert.match(await A.tog({ id: parent.id }, null), /^Repeats: next due /);
    assert.equal(D.tasks.length, 4);
    const clone = D.tasks[3];
    assert.ok(clone.id && ![parent.id, "existing-child"].includes(clone.id));
    assert.equal(clone.parentTask, "");
    assert.equal(clone.done, false);
    assert.equal(clone.due, add(today(), 1));
    assert.equal(clone.checklist[0].done, false);
    assert.equal(parent.parentTask, "outer");
    assert.equal(parent.spawned, true);
    assert.equal(D.tasks.find(task => task.id === "existing-child").parentTask, parent.id);
    assert.equal(D.tasks.filter(task => task.parentTask === parent.id).length, 1);
    assert.equal(D.tasks.filter(task => task.parentTask === clone.id).length, 0);
  });
});

test("completing an unknown recurrence does not spawn an invalid task", async () => {
  D.tasks.push({
    id: "unknown-repeat", title: "Unknown repeat", done: false, priority: "Important",
    people: [], tags: [], checklist: [], due: today(), repeat: "fortnightly", spawned: false,
  });
  await withActionDomAsync(async ({ storage }) => {
    assert.equal(await A.tog({ id: "unknown-repeat" }, null), true);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].done, true);
    assert.equal(D.tasks[0].spawned, false);
    assert.ok(storage.writes > 0);
  });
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

test("project activation retains its explicit activate-anyway decision (AUD-006)", async () => {
  for (let i = 0; i < 4; i++) D.projects.push({ id: "active" + i, status: "Active" });
  D.projects.push({ id: "target", title: "Target", status: "Parking lot" });
  const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
  const nav = { innerHTML: "", querySelectorAll: () => [] };
  const doc = { activeElement: null, title: "", querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : null };
  await withGlobalAsync("document", doc, () => withGlobalAsync("localStorage", storageMock(), async () => {
    goTab("tasks");
    assert.equal(await A.pact({ id: "target" }, null, async () => true), true);
  }));
  assert.equal(D.projects.find(p => p.id === "target").status, "Active");
  assert.equal(undoDepth(), 0, "the action dispatcher owns the undo snapshot");
});

test("contact form saving preserves IDs, trims values, and filters empty rows", () => {
  const makeRow = (id, kind, label, value) => ({
    dataset: { cid: id },
    querySelector(selector) {
      if (selector === '[data-c="kind"]') return { value: kind };
      if (selector === '[data-c="label"]') return { value: label };
      if (selector === '[data-c="value"]') return { value };
      return null;
    },
  });
  const rows = [
    makeRow("existing", "phone", " Personal ", " +61 400 000 000 "),
    makeRow("empty", "email", "Work", "   "),
    makeRow("", "email", " Work ", " person@example.com "),
  ];
  const result = contactFormValue({ querySelectorAll: selector => selector === ".contact-row" ? rows : [] });
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], { id: "existing", kind: "phone", label: "Personal", value: "+61 400 000 000" });
  assert.equal(result[1].kind, "email");
  assert.equal(result[1].label, "Work");
  assert.equal(result[1].value, "person@example.com");
  assert.ok(result[1].id);
  assert.notEqual(result[1].id, "existing");
});

test("quote form saving preserves IDs and text, creates IDs, and filters blank quotes", () => {
  const makeRow = (id, text, context) => ({
    dataset: { qid: id },
    querySelector(selector) {
      if (selector === '[data-q="text"]') return { value: text };
      if (selector === '[data-q="context"]') return { value: context };
      return null;
    },
  });
  const result = quoteFormValue({ querySelectorAll: selector => selector === ".quote-row" ? [
    makeRow("existing", "  Keep my exact text.  ", "  Original context  "),
    makeRow("blank", " \n ", "Context without a quote"),
    makeRow("", "New quote", ""),
  ] : [] });
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], { id: "existing", text: "  Keep my exact text.  ", context: "  Original context  " });
  assert.equal(result[1].text, "New quote");
  assert.equal(result[1].context, "");
  assert.ok(result[1].id);
  assert.notEqual(result[1].id, "existing");
  const source = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
  assert.ok(source.includes('else if(f.t==="quotes")o[f.k]=quoteFormValue(el);'));
  assert.ok(source.includes("wireFormHelpers(sh);"));
});

test("people quote details escape text and context and tolerate malformed optional data", () => {
  const html = peopleQuoteItems({ quotes: [
    { id: "q1", text: "  <Be curious>  ", context: "A & B\nWorkshop" },
    { id: "q2", text: "No context", context: "  " },
    { id: "blank", text: " \n ", context: "Hidden" },
    null,
    "malformed",
  ] }).join("");
  assert.ok(html.includes('class="quote-display"'));
  assert.ok(html.includes("  &lt;Be curious&gt;  "));
  assert.ok(html.includes("A &amp; B\nWorkshop"));
  assert.ok(html.includes("No context"));
  assert.ok(!html.includes("Hidden"));
  assert.ok(!html.includes("<Be curious>"));
  assert.equal((html.match(/class="quote-display"/g) || []).length, 2);
  assert.deepEqual(peopleQuoteItems({}), []);
  assert.deepEqual(peopleQuoteItems({ quotes: "malformed" }), []);
  assert.deepEqual(peopleQuoteItems(null), []);
  const source = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
  assert.ok(source.includes('type==="people"?section("Memorable quotes",peopleQuoteItems(r)):""'));
});

test("contact actions show raw values but clean hrefs and omit unsafe or unsupported methods", () => {
  const html = contactActions({ contacts: [
    { kind: "phone", label: "Personal", value: "+61 (400) 000-000" },
    { kind: "email", label: "Work", value: "person @example.com" },
    { kind: "address", label: "Home", value: " 1 Main St " },
    { kind: "phone", label: "Bad", value: "javascript:alert(1)" },
    { kind: "other", label: "Ignored", value: "not-an-action" },
  ] }, "Canberra").join("");
  assert.ok(html.includes('href="tel:+61400000000"'));
  assert.ok(html.includes("Personal: +61 (400) 000-000"));
  assert.ok(html.includes('href="mailto:person@example.com"'));
  assert.ok(html.includes("Work: person @example.com"));
  assert.ok(html.includes("1%20Main%20St%2C%20Canberra"));
  assert.ok(html.includes("Home:  1 Main St "));
  assert.ok(!html.includes("javascript:"));
  assert.ok(!html.includes("not-an-action"));
  assert.deepEqual(contactActions({ contacts: null }), []);
  assert.deepEqual(contactActions({ contacts: [{ kind: "email", value: "java script:alert(1)" }] }), []);
});

test("global search indexes contacts and people quotes without adding quotes to task cards", () => {
  const person = { id: "p1", name: "Person", groups: [], contacts: [
    { kind: "phone", label: "City Office", value: "+61 400 000 000" },
    { kind: "email", label: "Personal", value: "person@example.com" },
  ], quotes: [
    { id: "q1", text: "Quote Needle", context: "Context Needle" },
    null,
    "malformed",
  ] };
  const personText = globalSearchText("people", person);
  assert.ok(personText.includes("city office"));
  assert.ok(personText.includes("+61 400 000 000"));
  assert.ok(personText.includes("person@example.com"));
  assert.ok(personText.includes("quote needle"));
  assert.ok(personText.includes("context needle"));
  const placeText = globalSearchText("places", { name: "Place", contacts: [
    { kind: "address", label: "Warehouse", value: "2 Second St" },
  ], quotes: [{ text: "Not a people quote" }] });
  assert.ok(placeText.includes("warehouse"));
  assert.ok(placeText.includes("2 second st"));
  assert.ok(!placeText.includes("not a people quote"));
  D.people.push(person);
  const task = { id: "t1", title: "Task", done: false, priority: "Important", people: ["p1"], tags: [], checklist: [] };
  D.tasks.push(task);
  const card = taskCard(task);
  assert.ok(!card.includes("quote needle"));
  assert.ok(!card.includes("context needle"));
  assert.ok(!globalSearchText("tasks", { ...task, quotes: person.quotes }).includes("quote needle"));
});

test("restore rejects newer schemas and malformed data before mutation", async () => {
  const before = JSON.stringify(D), box = { value: "" };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#bk" ? box : selector === "#toast" ? toastEl : null };
  const restore = () => withGlobalAsync("document", doc, () => withGlobalAsync("setTimeout", () => 1, () => withGlobalAsync("clearTimeout", () => {}, () => A.restore())));
  box.value = JSON.stringify({ schema_version: SCHEMA_VERSION + 1, data: fresh({}) });
  await restore();
  assert.equal(JSON.stringify(D), before);
  assert.equal(toastEl.textContent, "This backup is from a newer version of PerkyLater and cannot be imported.");
  box.value = JSON.stringify({ schema_version: "invalid", data: fresh({}) });
  await restore();
  assert.equal(JSON.stringify(D), before);
  assert.equal(toastEl.textContent, "That text is not a valid backup");
  box.value = JSON.stringify({ schema_version: SCHEMA_VERSION, data: fresh({ tasks: [null] }) });
  await restore();
  assert.equal(JSON.stringify(D), before);
  assert.equal(toastEl.textContent, "That text is not a valid backup");
  box.value = JSON.stringify({ schema_version: SCHEMA_VERSION, data: fresh({ settings: { holidayRegion: JSON.parse('{"toString":null,"valueOf":null}') } }) });
  await restore();
  assert.equal(JSON.stringify(D), before);
  assert.equal(toastEl.textContent, "That text is not a valid backup");
});

test("Backup view stays empty and serializes only on explicit generation (AUD-020)", () => {
  D.tasks.push({ id: "t1", title: "Unique backup marker" });
  const html = withGlobal("screen", { width: 375, height: 812 }, () => withGlobal("innerWidth", 375, () => withGlobal("innerHeight", 812, () => dataView())));
  assert.ok(!html.includes("Unique backup marker"));
  assert.match(html, /<textarea id="bk"[^>]*><\/textarea>/);
  assert.ok(html.includes('data-a="genbk"'));
  assert.ok(html.includes('data-a="ulics"'));
  assert.match(html, /<input type="file" id="icsimpf" accept="\.ics,text\/calendar">/);
  const box = { value: "" }, toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#bk" ? box : selector === "#toast" ? toastEl : null };
  withGlobal("document", doc, () => withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => {
    A.genbk();
    const parsed = JSON.parse(box.value);
    assert.equal(parsed.app_version, APP_VERSION);
    assert.equal(parsed.schema_version, SCHEMA_VERSION);
    assert.equal(parsed.data.tasks[0].title, "Unique backup marker");
    box.value = "";
    let clipboardWrites = 0;
    withGlobal("navigator", { clipboard: { writeText: () => { clipboardWrites++; } } }, () => A.copy());
    assert.equal(clipboardWrites, 0);
    assert.equal(toastEl.textContent, "Generate or paste a backup first");
  })));
});

test("Copy backup handles absent, successful, and rejected Clipboard API writes (final audit)", async () => {
  const run = async writeText => {
    const writes = [];
    const box = { value: "backup", selected: 0, select() { this.selected++; } };
    const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
    const doc = { querySelector: selector => selector === "#bk" ? box : selector === "#toast" ? toastEl : null };
    const navigator = writeText ? { clipboard: { writeText: value => { writes.push(value); return writeText(value); } } } : {};
    await withGlobalAsync("document", doc, () => withGlobalAsync("navigator", navigator, () => withGlobalAsync("setTimeout", () => 1, () => withGlobalAsync("clearTimeout", () => {}, async () => {
      A.copy();
      await Promise.resolve();
      await Promise.resolve();
    }))));
    return { selected: box.selected, message: toastEl.textContent, writes };
  };
  assert.deepEqual(await run(undefined), { selected: 1, message: "Select the text and copy it", writes: [] });
  assert.deepEqual(await run(async () => {}), { selected: 0, message: "Backup copied", writes: ["backup"] });
  assert.deepEqual(await run(() => Promise.reject(new Error("Denied"))), { selected: 1, message: "Select the text and copy it", writes: ["backup"] });
});

test("Backup view shows linked-file controls only when the browser supports them (AUD-030)", () => {
  const render = () => withGlobal("screen", { width: 375, height: 812 }, () => withGlobal("innerWidth", 375, () => withGlobal("innerHeight", 812, () => dataView())));
  const unsupported = render();
  assert.ok(!unsupported.includes("Link local backup file"));
  assert.ok(unsupported.includes("Download .json"));
  assert.ok(unsupported.includes("Import .json file"));
  const supported = withGlobal("showSaveFilePicker", () => {}, render);
  assert.ok(supported.includes("Link local backup file"));
  assert.ok(supported.includes("Save to linked file"));
  assert.ok(supported.includes("Unlink"));
  assert.ok(supported.includes('id="backup-link-status"'));
  assert.ok(supported.includes("Download .json"));
  assert.ok(supported.includes("Import .json file"));
});

test("linked backup actions explain fallback paths when storage or permission is unavailable (AUD-030)", async () => {
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const doc = { querySelector: selector => selector === "#toast" ? toastEl : null };
  await withGlobalAsync("document", doc, () => withGlobalAsync("localStorage", storageMock(), () => withGlobalAsync("setTimeout", () => 1, () => withGlobalAsync("clearTimeout", () => {}, async () => {
    await withGlobalAsync("showSaveFilePicker", undefined, () => A.linkbackup());
    assert.equal(toastEl.textContent, "Linked files are not supported here. Use Download .json and Import .json file instead.");
    await A.savebackup();
    assert.equal(toastEl.textContent, "Could not save the linked file. Use Download .json instead.");
    await A.unlinkbackup();
    assert.equal(toastEl.textContent, "Could not unlink that file. Your backup data has not changed.");
  }))));
});

test("Home backup nudge and Calendar expose direct backup and ICS import actions (AUD-028)", () => {
  D.settings.lastBackup = add(today(), -14);
  const home = views.today();
  assert.ok(home.includes("Back up your data"));
  assert.ok(home.includes('data-a="dljson">Download .json</button>'));
  assert.ok(home.includes('data-a="sub" data-k="data">Open Backup</button>'));
  const calendar = views.cal();
  assert.ok(calendar.includes('data-a="ulics">Import .ics</button>'));
  assert.ok(calendar.includes('id="icsimpf"'));
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.ok(css.includes("#impf,#icsimpf{display:none}"));
  let clicks = 0;
  const input = { click() { clicks++; } };
  withGlobal("document", { querySelector: selector => selector === "#icsimpf" ? input : null }, () => A.ulics());
  assert.equal(clicks, 1);
  D.settings.lastBackup = today();
  assert.ok(!views.today().includes("Back up your data"));
});

test("Home backup download clears the nudge after persistence (Phase 5 audit/PL-005)", async () => {
  D.settings.lastBackup = add(today(), -15);
  await withActionDomAsync(async ({ main, doc }) => {
    let downloads = 0;
    doc.createElement = () => ({ click() { downloads++; } });
    await withGlobalAsync("Blob", class { constructor(parts) { this.parts = parts; } }, () => {
      return withGlobalAsync("URL", { createObjectURL: () => "blob:backup", revokeObjectURL() {} }, async () => {
        assert.ok(main.innerHTML.includes("Back up your data"));
        assert.equal(await A.dljson(), true);
        assert.equal(downloads, 1);
        assert.equal(D.settings.lastBackup, today());
        assert.ok(!main.innerHTML.includes("Back up your data"));
      });
    });
  }, "today");
});

test("Home lookahead falls back to a documented range for invalid imported settings (final audit)", () => {
  const t = today();
  D.events.push({ id: "future", title: "Future event", date: add(t, 10), lead: 30, people: [] });
  for (const look of [-1, Infinity, "invalid"]) {
    D.settings.look = look;
    assert.doesNotThrow(() => views.today());
  }
  D.settings.look = "3";
  assert.ok(views.today().includes("Future event"));
});

test("Home perk totals evaluate scheduled habits on the rendered date (Phase 6 final audit)", () => {
  const t = today();
  D.habits.push({ id: "weekly", title: "Weekly habit", freq: "Weekly", target: 1, days: [pd(t).getDay()], log: [], rest: [] });
  const html = views.today();
  assert.ok(html.includes("DAILY PERK"));
  assert.ok(html.includes("0/1 (0%)"));
  D.habits[0].rest = [t];
  assert.ok(!views.today().includes("DAILY PERK"));
});

test("Stale review Do action enforces the three-priority limit (final audit)", async () => {
  await withActionDomAsync(async ({ doc }) => {
    for (let index = 0; index < 4; index++) D.tasks.push({ id: "t" + index, title: "Task " + index, done: false, next: index < 3, priority: "Important" });
    assert.equal(await A.tstale({ id: "t3", v: "do" }), false);
    assert.equal(D.tasks[3].next, false);
    assert.equal(doc.querySelector("#toast").textContent, "Choose up to 3 Do next priorities");
  });
});

test("Day Flow renders interactive all-day, due, timed, and habit cards in order (AUD-021)", () => {
  const t = today();
  D.events.push(
    { id: "all", title: "All-day event", date: t, kind: "Event" },
    { id: "timed", title: "Timed event", date: t, time: "10:00", kind: "Meeting" },
  );
  D.tasks.push({ id: "due", title: "Due task", done: false, due: t, priority: "Important", people: [], tags: [], checklist: [] });
  D.habits.push({ id: "habit", title: "Morning habit", freq: "Daily", group: "Morning", log: [], rest: [] });
  const html = dayFlow(t, D.events, D.tasks);
  assert.ok(html.indexOf("All-day event") < html.indexOf("Due task"));
  assert.ok(html.indexOf("Due task") < html.indexOf("Morning habit"));
  assert.ok(html.indexOf("Morning habit") < html.indexOf("Timed event"));
  assert.ok(html.includes('data-a="edit" data-type="events" data-id="all"'));
  assert.ok(html.includes('data-a="edit" data-type="events" data-id="timed"'));
  assert.ok(html.includes('data-a="tog" data-id="due"'));
  assert.ok(html.includes('data-a="hab" data-id="habit"'));
  assert.ok(html.includes('data-a="edit" data-type="habits" data-id="habit"'));
  assert.ok(!html.includes('<div class="tx">'));
  D.habits[0].log = [t];
  const done = dayFlow(t, D.events, D.tasks);
  assert.ok(done.includes("it day-flow-item done"));
  assert.ok(done.includes("Mark Morning habit not done"));
  D.habits = [];
  assert.ok(dayFlow(t, [], []).includes("No events, tasks, or habits for today."));
});

test("Day Flow evaluates habits on its captured date (final audit)", () => {
  const date = add(today(), -1);
  D.habits.push({ id: "captured", title: "Captured date habit", freq: "Daily", log: [], rest: [date] });
  assert.ok(!dayFlow(date, [], []).includes("Captured date habit"));
  D.habits[0].rest = [];
  D.habits[0].log = [date];
  assert.ok(dayFlow(date, [], []).includes("Captured date habit"));
});

test("Day Flow uses Anytime for unknown and prototype-named habit groups (final audit)", () => {
  for (const group of ["constructor", "__proto__", "toString", "Unknown"]) {
    setD(fresh({ habits: [
      { id: "h1", title: "First", freq: "Daily", group: "Anytime", log: [] },
      { id: "h2", title: "Second", freq: "Daily", group, log: [] },
    ] }));
    const html = dayFlow("2026-01-05", [], []);
    assert.ok(html.includes("First") && html.includes("Second"));
    assert.equal(html.match(/12:00/g).length, 2);
    assert.doesNotMatch(html, /native code|function Object/);
  }
});

test("Quick Capture stores parsed Task and Event fields and strips Note tags (AUD-026)", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: storageMock() });
  try {
    D.projects.push({ id: "p1", title: "Home", status: "Active" });
    assert.equal(await addCapturedRecord("Task", "Task #home !essential @tomorrow +Home", "Important"), true);
    assert.equal(D.tasks[0].title, "Task");
    assert.equal(D.tasks[0].priority, "Essential");
    assert.equal(D.tasks[0].due, add(today(), 1));
    assert.equal(D.tasks[0].project, "p1");
    assert.deepEqual(D.tasks[0].tags, ["home"]);
    assert.equal(await addCapturedRecord("Event", "Party !important @tomorrow 14:30 +Home #fun", "Important"), true);
    assert.equal(D.events[0].title, "Party !important +Home");
    assert.equal(D.events[0].date, add(today(), 1));
    assert.equal(D.events[0].time, "14:30");
    assert.deepEqual(D.events[0].tags, ["fun"]);
    assert.equal(await addCapturedRecord("Note", "Note #home @today", "Important"), true);
    assert.equal(D.notes[0].body, "Note @today");
    assert.deepEqual(D.notes[0].tags, ["home"]);
    assert.equal(await addCapturedRecord("Note", "#only", "Important"), false);
    assert.equal(D.notes.length, 1);
    assert.equal(await addCapturedRecord("Task", "#only", "Important"), false);
    assert.equal(D.tasks.length, 1);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("Quick Capture reports storage failure and retries one draft without duplication (PL-005)", async () => {
  await withActionDomAsync(async ({ storage }) => {
    const setItem = storage.setItem;
    storage.setItem = () => { throw new Error("Quota exceeded"); };
    assert.equal(await addCapturedRecord("Task", "Draft task", "Important", "capture-retry"), false);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].title, "Draft task");
    storage.setItem = setItem;
    assert.equal(await addCapturedRecord("Task", "Draft task edited", "Important", "capture-retry"), true);
    assert.equal(D.tasks.length, 1);
    assert.equal(D.tasks[0].title, "Draft task edited");
  });
});

test("capture and grocery tasks normalize malformed priorities and preserve backup validity (final audit)", async () => {
  const hostile = JSON.parse('{"toString":null,"valueOf":null}');
  await withGlobalAsync("localStorage", storageMock(), async () => {
    for (const value of [{}, hostile, "constructor", null]) {
      setD(fresh({ settings: { defPrio: value } }));
      assert.equal(await addCapturedRecord("Task", "Task", value), true);
      assert.equal(D.tasks[0].priority, "Important");
      assert.equal(isValidBackup(D), true);
    }
    setD(fresh({ settings: { defPrio: "constructor" } }));
    assert.equal(await addCapturedRecord("Task", "Task", "constructor"), true);
    assert.equal(D.tasks[0].priority, "Important");
    assert.equal(isValidBackup(D), true);
  });
  setD(fresh({
    recipes: [{ id: "priority-recipe", title: "Recipe", ingr: [{ t: "Milk", q: "1", u: "L" }] }],
    settings: { defPrio: "constructor" },
  }));
  await withActionDomAsync(async () => {
    assert.equal(await A.groceries({ id: "priority-recipe" }), true);
    assert.equal(D.tasks[0].priority, "Important");
    assert.equal(isValidBackup(D), true);
  });
});

test("quick-input previews show extracted pills and preserve Event-specific behavior (AUD-025)", () => {
  D.projects.push({ id: "p1", title: "Home", status: "Active" });
  const task = quickPreview("Task #home !important @tomorrow +Home");
  assert.ok(task.includes("#home"));
  assert.ok(task.includes("!important"));
  assert.ok(task.includes("@"));
  assert.ok(task.includes("+Home"));
  const event = quickPreview("Party !important @tomorrow 14:30 +Home", "Event");
  assert.ok(event.includes("@"));
  assert.ok(event.includes("@14:30"));
  assert.ok(!event.includes("!important"));
  assert.ok(!event.includes("+Home"));
  const note = quickPreview("Note #home !important @tomorrow +Home", "Note");
  assert.ok(note.includes("#home"));
  assert.ok(!note.includes("!important"));
  assert.ok(!note.includes("@"));
  assert.ok(!note.includes("+Home"));
  assert.ok(quickPreview("", "Note").includes("Try #tag"));
  assert.ok(!quickPreview("", "Note").includes("!important"));
  assert.ok(views.tasks().includes('id="qapreview"'));
  assert.ok(views.tasks().includes("#tag !priority @date +Project"));
});

test("four-week review and exercise trends calculate tasks, habits, volume, and e1RM (AUD-026)", () => {
  const weeks = ["2025-12-15", "2025-12-22", "2025-12-29", "2026-01-05"];
  const tasks = [{ doneOn: "2025-12-15" }, { doneOn: "2026-01-05" }, { doneOn: "2026-01-06" }];
  const habits = [{ freq: "Daily", log: ["2026-01-05", "2026-01-06"], rest: [] }];
  const review = reviewTrendData(tasks, habits, weeks);
  assert.deepEqual(review.map(x => x.tasks), [1, 0, 0, 2]);
  assert.deepEqual(review.map(x => x.habits), [0, 0, 0, 29]);
  const flexible = reviewTrendData([], [
    { freq: "Weekly", target: 3, log: ["2026-01-05", "2026-01-06", "2026-01-07"], rest: ["2026-01-08"] },
    { freq: "Monthly", target: 2, log: ["2026-01-05"], rest: [] },
  ], weeks);
  assert.deepEqual(flexible.map(x => x.habits), [0, 0, 0, 29]);
  const fixed = reviewTrendData([], [{ freq: "Weekly", days: [1], log: ["2026-01-05", "2026-01-06"], rest: [] }], weeks);
  assert.deepEqual(fixed.map(x => x.habits), [0, 0, 0, 100]);
  setD(fresh({ tasks, habits }));
  const reviewHtml = reviewTrends("2026-01-07");
  assert.equal((reviewHtml.match(/<svg /g) || []).length, 2);
  assert.ok(reviewHtml.includes("Tasks completed"));
  assert.ok(reviewHtml.includes("Average daily habit completion"));
  assert.ok(reviewHtml.includes('role="img"'));
  const sets = [
    { n: "Squat", d: "2025-12-15", r: 10, w: 60 },
    { n: "Squat", d: "2026-01-05", r: 5, w: 100 },
    { n: "Squat", d: "2026-01-06", r: 3, w: 80 },
    { n: "Other", d: "2026-01-06", r: 5, w: 200 },
  ];
  const exercise = exerciseTrendData(sets, "Squat", weeks);
  assert.equal(exercise[0].volume, 600);
  assert.equal(exercise[0].e1rm, 80);
  assert.equal(exercise[3].volume, 740);
  assert.equal(exercise[3].e1rm, 116.7);
  setD(fresh({ workouts: [{ date: today(), session: [{ n: "Squat", sets: [{ r: 5, w: 100 }] }] }] }));
  const exerciseHtml = exerciseTrends("Squat");
  assert.equal((exerciseHtml.match(/<svg /g) || []).length, 2);
  assert.ok(exerciseHtml.includes("Volume"));
  assert.ok(exerciseHtml.includes("Estimated 1RM"));
});

test("task Markdown export uses the current filter and search with completed matches (AUD-026)", () => {
  D.projects.push({ id: "p1", title: "One", status: "Active" }, { id: "p2", title: "Two", status: "Active" });
  D.tasks.push(
    { id: "t1", title: "Alpha one", project: "p1", done: false, priority: "Important", people: [], tags: [], checklist: [] },
    { id: "t2", title: "Alpha two", project: "p2", done: false, priority: "Important", people: [], tags: [], checklist: [] },
    { id: "t3", title: "Beta", project: "p1", done: false, priority: "Important", people: [], tags: [], checklist: [] },
    { id: "t4", title: "Alpha done elsewhere", project: "p2", done: true, priority: "Important", people: [], tags: [], checklist: [] },
    { id: "t5", title: "Alpha done here", project: "p1", done: true, priority: "Important", people: [], tags: [], checklist: [] },
  );
  setTaskFilt(["p:p1"]);
  setTaskQ("alpha");
  assert.deepEqual(currentTaskExportList().map(x => x.id), ["t1", "t5"]);
  setTaskQ("beta");
  assert.deepEqual(currentTaskExportList().map(x => x.id), ["t3"]);
  setTaskQ("");
  setTaskFilt([]);
  assert.deepEqual(new Set(currentTaskExportList().map(x => x.id)), new Set(["t1", "t2", "t3", "t4", "t5"]));
});

test("completed task Markdown export honors place, schedule, parked, dropped, and inbox filters (AUD-026)", () => {
  const t = today();
  setD(fresh({
    projects: [{ id: "p1", title: "One", status: "Active" }],
    places: [{ id: "l1", name: "Home" }, { id: "l2", name: "Away" }],
    tasks: [
      { id: "place", title: "Place", project: "p1", places: ["l1"], done: true },
      { id: "overdue", title: "Overdue", due: add(t, -1), done: true },
      { id: "today", title: "Today", due: t, done: true },
      { id: "parked", title: "Parked", parked: true, done: true },
      { id: "dropped", title: "Dropped", dropped: true, done: true },
      { id: "inbox", title: "Inbox", done: true },
    ],
  }));
  for (const [filter, expected] of [
    ["l:l1", ["place"]],
    ["overdue", ["overdue"]],
    ["today", ["today"]],
    ["parked", ["parked"]],
    ["dropped", ["dropped"]],
    ["inbox", ["inbox"]],
  ]) {
    setTaskFilt([filter]);
    assert.deepEqual(currentTaskExportList().map(x => x.id), expected, filter);
  }
});

test("Project detail headings render an existing logo beside the escaped title (AUD-022)", () => {
  const html = detailHeading("projects", { img: "data:image/webp;base64,abc" }, "My <Project>");
  assert.ok(html.includes('class="detail-logo"'));
  assert.ok(html.includes('src="data:image/webp;base64,abc"'));
  assert.ok(html.includes("My &lt;Project&gt;"));
  assert.equal(detailHeading("projects", {}, "Plain"), "Plain");
});

test("project cards and detail headings omit remote image URLs (final audit)", () => {
  const url = "https://example.test/tracker.png";
  assert.equal(detailHeading("projects", { img: url }, "Project"), "Project");
  D.projects.push({ id: "project", title: "Project", status: "Active", img: url });
  const html = withActionDom(({ main }) => {
    A.sub({ k: "projects" });
    return main.innerHTML;
  }, "more");
  assert.equal(html.includes(url), false);
  assert.equal(html.includes("<img"), false);
});

test("selective export actions download CSV and Markdown content (AUD-026)", () => {
  D.recipes.push({ title: "Soup", ingr: [{ t: "Water", q: 1, u: "cup" }], method: "Heat" });
  D.workouts.push({ date: today(), session: [{ n: "Squat", sets: [{ r: 5, w: 100 }] }] });
  D.tasks.push({ id: "t1", title: "Export me", done: false, priority: "Important", people: [], tags: [], checklist: [] });
  const blobs = [], downloads = [], toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class BlobMock { constructor(parts, options) { this.parts = parts; this.options = options; } }
  const url = { createObjectURL(blob) { blobs.push(blob); return "blob:test"; }, revokeObjectURL() {} };
  const doc = {
    querySelector: selector => selector === "#toast" ? toastEl : null,
    createElement: () => ({ click() { downloads.push(this.download); } }),
  };
  withGlobal("Blob", BlobMock, () => withGlobal("URL", url, () => withGlobal("document", doc, () => withGlobal("setTimeout", fn => { fn(); return 1; }, () => withGlobal("clearTimeout", () => {}, () => {
    A.recipesmd();
    A.fitnesscsv();
    A.tasksmd();
  })))));
  assert.equal(blobs.length, 3);
  assert.ok(blobs[0].parts[0].includes("# Soup"));
  assert.ok(blobs[1].parts[0].startsWith("date,exercise,reps,weight_kg,volume_kg"));
  assert.ok(blobs[2].parts[0].includes("- [ ] Export me"));
  assert.ok(downloads[0].endsWith(".md"));
  assert.ok(downloads[1].endsWith(".csv"));
  assert.ok(downloads[2].endsWith(".md"));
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
  const grip = css.match(/\.grip\{([^}]*)\}/);
  assert.ok(grip);
  assert.match(grip[1], /min-width:44px/);
  assert.match(grip[1], /min-height:44px/);
  assert.match(css, /\.grip:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px\}/);
  assert.match(css, /\.contact-row button\{[^}]*min-width:44px;min-height:44px/);
});

test("linked pills and Convert controls meet focus and actual hit-target rules (AUD-005/AUD-006)", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const cardPills = css.match(/\.card-pills\{([^}]*)\}/);
  const pill = css.match(/\.pill-link\{([^}]*)\}/);
  const hitArea = css.match(/\.pill-link::after\{([^}]*)\}/);
  const convert = css.match(/\.chk-convert\{([^}]*)\}/);
  assert.ok(cardPills && pill && hitArea && convert);
  assert.match(cardPills[1], /gap:12px/);
  assert.match(pill[1], /min-width:32px/);
  assert.match(pill[1], /min-height:32px/);
  assert.match(pill[1], /position:relative/);
  assert.match(hitArea[1], /inset:-6px/);
  assert.equal(32 + 2 * 6, 44);
  assert.match(css, /\.pill-link:hover\{[^}]*background:var\(--acc\)/);
  assert.match(css, /\.pill-link:active\{[^}]*transform:/);
  assert.match(css, /\.pill-link:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px\}/);
  assert.match(css, /\.pill\.proj\{[^}]*border-left:3px solid var\(--c,var\(--acc\)\)/);
  assert.match(convert[1], /min-width:44px/);
  assert.match(convert[1], /min-height:44px/);
  assert.match(css, /\.chk-convert:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px\}/);
  assert.match(css, /\.clr-row\{[^}]*display:flex/);
});

test("checklist quick-add controls meet touch, text, and focus rules (AUD-010)", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const row = css.match(/\.cl-add-row\{([^}]*)\}/);
  const input = css.match(/\.cl-add-input\{([^}]*)\}/);
  const button = css.match(/\.cl-add-row button\{([^}]*)\}/);
  assert.ok(row && input && button);
  assert.match(row[1], /gap:8px/);
  assert.match(row[1], /margin-top:8px/);
  assert.match(input[1], /min-width:0/);
  assert.match(input[1], /min-height:44px/);
  assert.match(input[1], /font-size:16px/);
  assert.match(button[1], /min-width:44px/);
  assert.match(button[1], /min-height:44px/);
  assert.match(css, /\.cl-add-input:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px;border-color:var\(--acc\)\}/);
});

test("quote controls and detail display meet responsive touch, text, and focus rules", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const row = css.match(/\.quote-row\{([^}]*)\}/);
  const grip = css.match(/\.grip\{([^}]*)\}/);
  const inputs = css.match(/\.quote-row \[data-q="text"\],\.quote-row \[data-q="context"\]\{([^}]*)\}/);
  const buttons = css.match(/\.quote-row button,\[data-act="add-quote"\]\{([^}]*)\}/);
  const display = css.match(/\.quote-display\{([^}]*)\}/);
  assert.ok(row && grip && inputs && buttons && display);
  assert.match(row[1], /flex-wrap:wrap/);
  assert.match(row[1], /gap:8px/);
  assert.match(grip[1], /min-width:44px/);
  assert.match(grip[1], /min-height:44px/);
  assert.match(inputs[1], /flex:1 1 140px/);
  assert.match(inputs[1], /min-width:0/);
  assert.match(inputs[1], /min-height:44px/);
  assert.match(inputs[1], /font-size:16px/);
  assert.match(buttons[1], /min-width:44px/);
  assert.match(buttons[1], /min-height:44px/);
  assert.match(css, /\.grip:focus-visible\{outline:3px solid var\(--acc\);outline-offset:2px\}/);
  assert.match(display[1], /border-left:3px solid var\(--acc\)/);
  assert.match(display[1], /font-style:italic/);
  assert.match(display[1], /white-space:pre-wrap/);
  assert.match(display[1], /overflow-wrap:anywhere/);
});
