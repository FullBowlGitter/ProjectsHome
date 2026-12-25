import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, today, clearUndo, setTaskFilt } from "../js/core.js";
import {
  recipeCard, recipeSearchText, buildWorkoutForm, views, filterCards, syncGroupOpen,
  toggleListFilter, toggleListFilterTarget, openG, setTaskQ,
} from "../js/views.js";

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  openG.clear();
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
    const closed = makeGroup("closed", openG.has("closed"), [alpha, beta]);
    const opened = makeGroup("opened", openG.has("opened"), [alphaTwo]);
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
  openG.add("opened");
  let view = buildView();
  assert.equal(filterCards(view.root, "alpha", ".it[data-search]"), 2);
  assert.equal(view.closed.open, true);
  assert.equal(view.closed.hidden, false);
  assert.equal(view.opened.open, true);
  assert.equal(view.empty.hidden, true);
  flush(view);
  assert.deepEqual([...openG], ["opened"]);
  view = buildView();
  assert.equal(view.closed.open, false);
  assert.equal(filterCards(view.root, "alpha", ".it[data-search]"), 2);
  flush(view);
  assert.equal(filterCards(view.root, "", ".it[data-search]"), 3);
  flush(view);
  assert.equal(view.closed.open, false);
  assert.equal(view.opened.open, true);
  assert.deepEqual([...openG], ["opened"]);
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
  assert.deepEqual([...openG], ["opened"]);
  view.closed.open = true; syncGroupOpen(view.closed);
  assert.equal(openG.has("closed"), true);
  view.closed.open = false; syncGroupOpen(view.closed);
  assert.equal(openG.has("closed"), false);
});

test("task groups keep their keys and saved open state when rendered during search (AUD-007)", () => {
  D.tasks.push({ id: "t1", title: "Alpha", done: false, priority: "Important", people: [], tags: [], checklist: [] });
  setTaskQ("alpha");
  const key = "t:ProjectNo project";
  const groupTag = html => html.match(/<details class="grp"[^>]*>/g)?.find(tag => tag.includes(`data-g="${key}"`));
  const closed = groupTag(views.tasks());
  assert.ok(closed);
  assert.equal(closed.includes(" open"), false);
  openG.add(key);
  assert.ok(groupTag(views.tasks()).includes(" open"));
  openG.clear();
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
