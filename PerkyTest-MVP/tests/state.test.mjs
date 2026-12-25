import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { D, K, setD, fresh, mergeData } from "../js/core.js";
import { seed, saveBeforeImport, getBeforeImport, clearBeforeImport } from "../js/state.js";

const values = new Map();
globalThis.localStorage = {
  getItem: key => values.has(key) ? values.get(key) : null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key),
};

beforeEach(() => {
  values.clear();
  setD(fresh({}));
  clearBeforeImport();
});

after(() => {
  delete globalThis.localStorage;
});

test("seed removes legacy undefined list-filter keys (AUD-005)", () => {
  setD(fresh({ settings: { seeded: 1, lv: {
    recipes: { f: { undefined: ["stale"], mealType: ["Dinner"] } },
    projects: { f: { undefined: [] } },
  } } }));
  seed();
  assert.equal("undefined" in D.settings.lv.recipes.f, false);
  assert.equal("undefined" in D.settings.lv.projects.f, false);
  assert.deepEqual(D.settings.lv.recipes.f.mealType, ["Dinner"]);
});

test("pre-import snapshots survive Merge and return defensive copies (AUD-009)", async () => {
  D.tasks.push({ id: "t1", title: "Before", updated_at: "2026-01-01" });
  await saveBeforeImport();
  const incoming = fresh({});
  incoming.tasks.push(
    { id: "t1", title: "After", updated_at: "2999-01-01" },
    { id: "t2", title: "Incoming", updated_at: "2999-01-01" },
  );
  mergeData(D, incoming);
  assert.equal(D.tasks[0].title, "After");
  assert.equal(D.tasks.length, 2);
  const persisted = JSON.parse(values.get(K + "-before-import"));
  assert.equal(persisted.data.tasks[0].title, "Before");
  assert.equal(persisted.data.tasks.length, 1);
  const snapshot = await getBeforeImport();
  assert.equal(snapshot.tasks[0].title, "Before");
  assert.equal(snapshot.tasks.length, 1);
  snapshot.tasks[0].title = "Changed outside storage";
  const next = await getBeforeImport();
  assert.equal(next.tasks[0].title, "Before");
  assert.notEqual(next, snapshot);
  assert.notEqual(next.tasks, snapshot.tasks);
});
