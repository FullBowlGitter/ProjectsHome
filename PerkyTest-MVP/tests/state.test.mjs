import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, mergeData, K } from "../js/core.js";
import { seed, saveBeforeImport, getBeforeImport, clearBeforeImport } from "../js/state.js";

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

beforeEach(() => {
  const data = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: key => data.has(key) ? data.get(key) : null,
      setItem: (key, value) => data.set(key, String(value)),
      removeItem: key => data.delete(key),
    },
  });
  setD(fresh({}));
  clearBeforeImport();
});

after(() => {
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else delete globalThis.localStorage;
});

test("seed removes legacy undefined list filters and preserves valid filters (AUD-005)", () => {
  D.settings.lv = {
    recipes: { f: { undefined: ["legacy"], mealType: ["Dinner"] } },
    notes: { f: { undefined: ["legacy"], status: ["Unprocessed"] } },
  };
  seed();
  assert.equal("undefined" in D.settings.lv.recipes.f, false);
  assert.equal("undefined" in D.settings.lv.notes.f, false);
  assert.deepEqual(D.settings.lv.recipes.f.mealType, ["Dinner"]);
  assert.deepEqual(D.settings.lv.notes.f.status, ["Unprocessed"]);
});

test("seed omits legacy Group relation types on fresh and existing data (AUD-018)", () => {
  seed();
  assert.equal(D.relTypes.some(t => t.mode === "Group"), false);
  D.relTypes = [];
  D.settings.seeded = 1;
  seed();
  assert.equal(D.relTypes.some(t => t.mode === "Group"), false);
});

test("seed retains the one-time legacy group migration without relation-type backfill (AUD-018)", () => {
  D.people.push({ id: "p1", name: "Person", groups: [] });
  D.rels.push({ id: "r1", a: "p1", b: "me", grp: "Family", type: "familygroup" });
  seed();
  assert.equal(D.relTypes.some(t => t.mode === "Group"), false);
  assert.equal(D.groups.length, 1);
  assert.equal(D.groups[0].kind, "Family group");
  assert.deepEqual(D.people.find(p => p.id === "p1").groups, [D.groups[0].id]);
  assert.equal(D.rels.length, 0);
});

test("Merge cannot mutate the pre-import snapshot and restores are isolated (AUD-009)", async () => {
  D.tasks.push({ id: "t1", title: "Before", updated_at: "2026-01-01T00:00:00.000Z" });
  await saveBeforeImport();
  const incoming = fresh({
    tasks: [{ id: "t1", title: "After", updated_at: "2999-01-01T00:00:00.000Z" }],
  });
  mergeData(D, incoming);
  assert.equal(D.tasks[0].title, "After");
  const persisted = JSON.parse(localStorage.getItem(K + "-before-import"));
  assert.equal(persisted.data.tasks[0].title, "Before");
  const restored = await getBeforeImport();
  assert.equal(restored.tasks[0].title, "Before");
  restored.tasks[0].title = "Caller mutation";
  restored.tasks.push({ id: "t2", title: "Extra" });
  const again = await getBeforeImport();
  assert.equal(again.tasks[0].title, "Before");
  assert.equal(again.tasks.length, 1);
});
