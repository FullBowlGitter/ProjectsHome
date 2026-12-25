import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, today } from "../js/core.js";
import { markSheetDirty } from "../js/ui.js";
import { openG, recipeCard, workoutModel, filterCards, filterRenderedSearch, trackGroupToggle, views } from "../js/views.js";

beforeEach(() => {
  setD(fresh({}));
  openG.clear();
});

test("recipe cards index all searchable recipe fields (AUD-007)", () => {
  const html = recipeCard({
    id: "r1",
    title: "Soup",
    mealType: "Lunch",
    cuisine: "Thai",
    dietary: "Vegan",
    serves: 2,
    ingr: [{ t: "Coconut milk", q: 1, u: "cup" }],
    method: "Simmer gently",
  });
  assert.ok(html.includes('data-search="soup lunch thai vegan 1 cup coconut milk simmer gently"'));
});

test("workout editing separates routine notes and preserves historical titles (AUD-010)", () => {
  const existing = {
    exercise: "Original session title",
    session: [{ n: "Squat", note: "Felt strong", sets: [{ r: 5, w: 100 }] }],
  };
  const routine = {
    title: "Renamed routine",
    notes: "Routine notes",
    ex: [{ n: "Squat", note: "Brace hard", s: 3, r: 5, w: 100 }],
  };
  const built = workoutModel(existing, routine);
  assert.equal(built.title, "Original session title");
  assert.equal(built.model[0].plan, "Brace hard");
  assert.equal(built.model[0].note, "Felt strong");
  const withoutRoutine = workoutModel(existing, null);
  assert.equal(withoutRoutine.title, "Original session title");
  assert.equal(withoutRoutine.model[0].plan, "");
  assert.equal(withoutRoutine.model[0].note, "Felt strong");
});

test("markSheetDirty marks the open sheet (AUD-006)", () => {
  const previous = globalThis.document;
  const sheet = { dataset: {} };
  globalThis.document = { querySelector: selector => selector === ".sheet" ? sheet : null };
  try {
    markSheetDirty();
    assert.equal(sheet.dataset.dirty, "1");
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

const searchFixture = () => {
  let message = null;
  const group = {
    dataset: { g: "group" },
    open: false,
    hidden: false,
    querySelectorAll: () => [card],
  };
  const card = {
    dataset: { search: "milk" },
    textContent: "Milk",
    hidden: false,
    closest: () => group.hidden ? group : null,
  };
  const root = {
    querySelectorAll: selector => selector === "details.grp" ? [group] : [card],
    querySelector: selector => selector === "#task-completed" ? null : message,
    append: element => { message = element; },
  };
  return {
    group,
    card,
    root,
    message: () => message,
    createMessage: () => ({ dataset: {}, className: "", textContent: "", remove: () => { message = null; } }),
  };
};

test("live search expands matches and restores actual group state (AUD-007-F1)", () => {
  const selector = ".it[data-search]";
  const initiallyOpen = searchFixture();
  initiallyOpen.group.open = true;
  openG.clear();
  filterCards(initiallyOpen.root, "milk", selector);
  assert.equal(initiallyOpen.group.open, true);
  filterCards(initiallyOpen.root, "", selector);
  assert.equal(initiallyOpen.group.open, true);
  assert.equal(openG.has("group"), false);
  const initiallyClosed = searchFixture();
  filterCards(initiallyClosed.root, "milk", selector);
  assert.equal(initiallyClosed.group.open, true);
  filterCards(initiallyClosed.root, "", selector);
  assert.equal(initiallyClosed.group.open, false);
});

test("user summary toggles during search update restored and saved state (AUD-007-F4)", () => {
  const fixture = searchFixture(), selector = ".it[data-search]";
  fixture.group.open = true;
  openG.clear();
  filterCards(fixture.root, "milk", selector);
  trackGroupToggle(fixture.group);
  fixture.group.open = false;
  filterCards(fixture.root, "", selector);
  assert.equal(fixture.group.open, false);
  assert.equal(openG.has("group"), false);
});

test("no-matches feedback preserves the raw query and clears afterwards (AUD-007-F2)", () => {
  const previous = globalThis.document;
  const fixture = searchFixture();
  fixture.group.open = true;
  globalThis.document = {
    querySelector: selector => selector === "#task-results" ? fixture.root : null,
    createElement: () => fixture.createMessage(),
  };
  try {
    filterRenderedSearch({ value: "  Missing  " }, "#task-results");
    assert.equal(fixture.card.hidden, true);
    assert.equal(fixture.group.hidden, true);
    assert.equal(fixture.message().textContent, "No matches for “Missing”.");
    filterRenderedSearch({ value: "" }, "#task-results");
    assert.equal(fixture.group.hidden, false);
    assert.equal(fixture.group.open, true);
    assert.equal(fixture.message(), null);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("Calendar keeps parked events recoverable without showing them on the day (AUD-017)", () => {
  D.events.push(
    { id: "active", title: "Active event", kind: "Event", date: today(), repeat: "None", people: [] },
    { id: "parked", title: "Parked event", kind: "Event", date: today(), repeat: "None", people: [], parked: true },
  );
  const html = views.cal();
  assert.ok(html.includes("Parked events"));
  assert.equal(html.split("<b>Active event</b>").length - 1, 1);
  assert.equal(html.split("<b>Parked event</b>").length - 1, 1);
  assert.ok(html.includes("turn off “Put in the parking lot”"));
});
