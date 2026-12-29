import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSnapshots } from "../js/sync-merge.js";

const record = (id, fields = {}) => ({ id, ...fields });

test("three-way merge preserves distinct additions and independent field edits", () => {
  const base = { tasks: [record("same", { title: "Title", done: false })], settings: { theme: "System", weekStart: "Monday" } };
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.tasks.push(record("local", { title: "Local" }));
  remote.tasks.push(record("remote", { title: "Remote" }));
  local.tasks[0].done = true;
  remote.tasks[0].title = "Updated";
  remote.settings.weekStart = "Sunday";
  local.settings.theme = "Dark";

  const result = mergeSnapshots(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.data.tasks.map(task => task.id), ["same", "local", "remote"]);
  assert.equal(result.data.tasks[0].title, "Updated");
  assert.equal(result.data.tasks[0].done, true);
  assert.equal(result.data.settings.theme, "Dark");
  assert.equal(result.data.settings.weekStart, "Sunday");
  assert.equal(base.tasks.length, 1, "inputs are not mutated");
  assert.equal(local.tasks[0].title, "Title");
  assert.equal(remote.tasks[0].done, false);
});

test("three-way merge distinguishes clean deletion from delete-update conflicts", () => {
  const base = { tasks: [record("delete", { title: "Delete" }), record("conflict", { title: "Base" })] };
  const local = { tasks: [record("conflict", { title: "Local" })] };
  const remote = structuredClone(base);
  remote.tasks[0].title = "Remote delete";
  remote.tasks[1].title = "Remote";

  const result = mergeSnapshots(base, local, remote);
  assert.deepEqual(new Set(result.conflicts.map(conflict => JSON.stringify(conflict.path))), new Set([JSON.stringify(["tasks", "delete"]), JSON.stringify(["tasks", "conflict", "title"])]));
  assert.equal(result.data.tasks.some(task => task.id === "delete"), false);

  const cleanBase = { tasks: [record("delete", { title: "Delete" })] };
  const clean = mergeSnapshots(cleanBase, { tasks: [] }, cleanBase);
  assert.deepEqual(clean, { data: { tasks: [] }, conflicts: [] });
});

test("conflict resolver can select either side without losing non-conflicting edits", () => {
  const base = { tasks: [record("same", { title: "Base", done: false })], notes: [] };
  const local = { tasks: [record("same", { title: "Local", done: true })], notes: [record("local-note", { body: "Local" })] };
  const remote = { tasks: [record("same", { title: "Remote", done: false })], notes: [record("remote-note", { body: "Remote" })] };

  for (const side of ["local", "remote"]) {
    const result = mergeSnapshots(base, local, remote, conflict => ({ resolved: true, value: conflict[side] }));
    assert.equal(result.conflicts.length, 1);
    assert.equal(result.data.tasks[0].title, side === "local" ? "Local" : "Remote");
    assert.equal(result.data.tasks[0].done, true);
    assert.deepEqual(result.data.notes.map(note => note.id), ["local-note", "remote-note"]);
  }
});

test("primitive collections merge additions and removals without resurrecting deleted values", () => {
  const base = { tasks: [record("task", { tags: ["a", "b"] })] };
  const local = { tasks: [record("task", { tags: ["b", "local"] })] };
  const remote = { tasks: [record("task", { tags: ["a", "b", "remote"] })] };
  const result = mergeSnapshots(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.data.tasks[0].tags, ["b", "local", "remote"]);
});

test("ambiguous object-array edits and duplicate IDs require explicit resolution", () => {
  const base = { tasks: [{ title: "Base", done: false }] };
  const local = { tasks: [{ title: "Local", done: false }] };
  const remote = { tasks: [{ title: "Remote", done: false }] };
  assert.equal(mergeSnapshots(base, local, remote).conflicts.length, 1);

  const duplicateBase = { tasks: [record("duplicate", { title: "A" }), record("duplicate", { title: "B" })] };
  const duplicateLocal = structuredClone(duplicateBase);
  const duplicateRemote = structuredClone(duplicateBase);
  duplicateLocal.tasks[0].title = "Local";
  duplicateRemote.tasks[1].title = "Remote";
  assert.equal(mergeSnapshots(duplicateBase, duplicateLocal, duplicateRemote).conflicts.length, 1);
});

test("prototype-named keys remain own data during recursive merges", () => {
  const base = JSON.parse('{"settings":{"__proto__":{"value":"base"},"safe":true}}');
  const local = JSON.parse('{"settings":{"__proto__":{"value":"local"},"safe":true,"local":1}}');
  const remote = JSON.parse('{"settings":{"__proto__":{"value":"remote"},"safe":true,"remote":2}}');
  const result = mergeSnapshots(base, local, remote);
  assert.equal(result.conflicts.length, 1);
  assert.equal(Object.getPrototypeOf(result.data.settings), Object.prototype);
  assert.equal(Object.hasOwn(result.data.settings, "__proto__"), true);
  assert.equal(result.data.settings.local, 1);
  assert.equal(result.data.settings.remote, 2);
});
