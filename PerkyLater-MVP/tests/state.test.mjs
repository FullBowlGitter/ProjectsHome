import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { D, setD, fresh, mergeData, K, RT, S, allTags } from "../js/core.js";
import { seed, save, saveBeforeImport, getBeforeImport, clearBeforeImport } from "../js/state.js";

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

beforeEach(async () => {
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
  await clearBeforeImport();
});

after(() => {
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else delete globalThis.localStorage;
});

test("seed preserves legacy person data and uses neutral five-position relation types", () => {
  D.people.push({ id: "p1", name: "Person", sex: "Female", groups: [] });
  seed();
  assert.equal(D.people.find(p => p.id === "p1").sex, "Female");
  assert.ok(D.relTypes.length > 0);
  assert.equal(S.relTypes.f.some(field => field.k === "fn" || field.k === "mn"), false);
  for (const type of D.relTypes) {
    const tuple = RT.find(row => row[0] === type.id);
    assert.ok(tuple, `Missing RT tuple for ${type.id}`);
    assert.equal(tuple.length, 5);
    assert.deepEqual([type.id, type.name, type.inverse, type.mode, type.desc], tuple);
    assert.equal(Object.hasOwn(type, "fn"), false);
    assert.equal(Object.hasOwn(type, "mn"), false);
  }
});

test("seed reports real mutations and is idempotent", () => {
  assert.equal(seed(), true);
  const snapshot = JSON.stringify(D);
  assert.equal(seed(), false);
  assert.equal(JSON.stringify(D), snapshot);
});

test("seed keeps prototype-named legacy enums cloneable and idempotent (final audit)", () => {
  for (const value of ["constructor", "__proto__", "toString"]) {
    setD(fresh({
      areas: [{ id: "a1", title: "Area", reset: value, checklist: [] }],
      rels: [{ id: "r1", a: "p1", b: "me", grp: "Legacy group", type: value }],
      people: [{ id: "p1", name: "Person", groups: [] }],
    }));
    assert.equal(seed(), true);
    assert.equal(D.areas[0].rk, undefined);
    assert.equal(D.groups[0].kind, "Other");
    assert.doesNotThrow(() => structuredClone(D));
    assert.equal(seed(), false);
  }
});

test("save invalidates the reused tag cache after local persistence (AUD-025)", async () => {
  D.tasks.push({ id: "t1", tags: ["alpha"] });
  const first = allTags();
  assert.strictEqual(allTags(), first);
  D.tasks[0].tags = ["beta"];
  assert.strictEqual(allTags(), first);
  assert.equal(await save(), true);
  const second = allTags();
  assert.notStrictEqual(second, first);
  assert.deepEqual(second, ["beta"]);
});

test("seed migrates legacy recipe ingredients and deletes stale source text (AUD-018)", () => {
  D.recipes.push(
    { id: "legacy", title: "Legacy", ingredients: " Flour\n\n Sugar " },
    { id: "current", title: "Current", ingr: [{ t: "Fresh", q: 1, u: "cup" }], ingredients: "Deleted stale text" },
  );
  seed();
  assert.deepEqual(D.recipes.find(r => r.id === "legacy").ingr, [{ t: "Flour", q: "", u: "" }, { t: "Sugar", q: "", u: "" }]);
  assert.deepEqual(D.recipes.find(r => r.id === "current").ingr, [{ t: "Fresh", q: 1, u: "cup" }]);
  for (const recipe of D.recipes) assert.equal(Object.hasOwn(recipe, "ingredients"), false);
  const snapshot = JSON.stringify(D);
  assert.equal(seed(), false);
  assert.equal(JSON.stringify(D), snapshot);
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

test("seed upgrades schema-v3 task data without rewriting hierarchy links (AUD-006)", () => {
  D.settings.schemaVersion = 3;
  D.tasks.push(
    { id: "parent", title: "Parent", parentTask: "", tags: [], people: [] },
    { id: "child", title: "Child", parentTask: "parent", tags: [], people: [] },
    { id: "legacy", title: "Legacy", tags: [], people: [] },
  );
  seed();
  assert.equal(D.settings.schemaVersion, 4);
  assert.equal(D.tasks.find(task => task.id === "child").parentTask, "parent");
  assert.equal(D.tasks.find(task => task.id === "legacy").parentTask, undefined);
});

test("seed migrates full and partial legacy contacts for people and places exactly once", () => {
  D.settings.schemaVersion = 2;
  D.people.push({
    id: "p1", name: "Person", groups: [], phone: "+61 400 000 000",
    email: "person@example.com", address: "1 Main St",
  });
  D.places.push({ id: "l1", name: "Place", phone: "02 1234 5678", address: "2 Second St" });
  seed();
  const person = D.people.find(p => p.id === "p1"), place = D.places.find(p => p.id === "l1");
  assert.equal(D.settings.schemaVersion, 4);
  assert.deepEqual(person.contacts.map(c => [c.kind, c.label, c.value]), [
    ["phone", "Phone", "+61 400 000 000"],
    ["email", "Email", "person@example.com"],
    ["address", "Address", "1 Main St"],
  ]);
  assert.deepEqual(place.contacts.map(c => [c.kind, c.label, c.value]), [
    ["phone", "Phone", "02 1234 5678"],
    ["address", "Address", "2 Second St"],
  ]);
  assert.equal(new Set([...person.contacts, ...place.contacts].map(c => c.id)).size, 5);
  for (const record of [person, place]) {
    for (const key of ["phone", "email", "address"]) assert.equal(key in record, false);
  }
  const migrated = JSON.stringify([person.contacts, place.contacts]);
  seed();
  assert.equal(JSON.stringify([person.contacts, place.contacts]), migrated);
});

test("seed handles empty, partial, and coexisting legacy contact data without inventing rows", () => {
  const existing = [{ id: "existing", kind: "email", label: "Work", value: "new@example.com" }];
  D.people.push(
    { id: "partial", name: "Partial", groups: [], phone: " 123 ", email: "" },
    { id: "empty", name: "Empty", groups: [], phone: "   ", email: "\n\t", address: "" },
    { id: "both", name: "Both", groups: [], contacts: existing, phone: "legacy", email: "old@example.com" },
  );
  seed();
  const partial = D.people.find(p => p.id === "partial"), empty = D.people.find(p => p.id === "empty"), both = D.people.find(p => p.id === "both");
  assert.deepEqual(partial.contacts.map(c => [c.kind, c.value]), [["phone", " 123 "]]);
  assert.equal("email" in partial, false);
  assert.equal(empty.contacts, undefined);
  assert.equal(empty.phone, "   ");
  assert.deepEqual(both.contacts, existing);
  assert.equal(both.phone, "legacy");
  assert.equal(both.email, "old@example.com");
  const snapshot = JSON.stringify(both);
  seed();
  assert.equal(JSON.stringify(both), snapshot);
});

test("seed migrates legacy values merged into empty current contact arrays", () => {
  D.people.push({ id: "p1", name: "Person", groups: [], contacts: [] });
  D.places.push({ id: "l1", name: "Place", contacts: [] });
  mergeData(D, fresh({
    people: [{ id: "p1", name: "Person", groups: [], phone: "123", updated_at: "2999-01-01T00:00:00.000Z" }],
    places: [{ id: "l1", name: "Place", address: "1 Main St", updated_at: "2999-01-01T00:00:00.000Z" }],
  }));
  seed();
  const person = D.people.find(p => p.id === "p1"), place = D.places.find(p => p.id === "l1");
  assert.deepEqual(person.contacts.map(c => [c.kind, c.value]), [["phone", "123"]]);
  assert.deepEqual(place.contacts.map(c => [c.kind, c.value]), [["address", "1 Main St"]]);
  assert.equal("phone" in person, false);
  assert.equal("address" in place, false);
  const migrated = JSON.stringify([person.contacts, place.contacts]);
  seed();
  assert.equal(JSON.stringify([person.contacts, place.contacts]), migrated);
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

test("clearBeforeImport reports denied local cleanup and keeps the snapshot discoverable (P2-AUD-003)", async () => {
  D.tasks.push({ id: "private", title: "Private" });
  await saveBeforeImport();
  const removeItem = localStorage.removeItem;
  localStorage.removeItem = () => { throw new Error("Denied"); };
  try {
    assert.equal(await clearBeforeImport(), false);
    assert.equal((await getBeforeImport()).tasks[0].id, "private");
  } finally {
    localStorage.removeItem = removeItem;
    await clearBeforeImport();
  }
});

test("seed refuses newer and unknown schema versions before mutation", () => {
  for (const schemaVersion of [5, 999, 0, -1, 1.5, "invalid"]) {
    setD(fresh({ settings: { schemaVersion }, tasks: [{ id: "safe", title: "Safe" }] }));
    const before = JSON.stringify(D);
    assert.throws(() => seed(), /schema/i);
    assert.equal(JSON.stringify(D), before);
  }
});
