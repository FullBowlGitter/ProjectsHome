import { test } from "node:test";
import assert from "node:assert/strict";
import { readBackupFile, fileSystemAccessSupported, backupLinkStatus, linkBackupFile, saveLinkedBackup, unlinkBackupFile, isValidBackup } from "../js/backup.js";
import { today, fileStamp, fresh } from "../js/core.js";

function withGlobals(values, run) {
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  try { return run(); } finally {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    }
  }
}

test("backup validation accepts current data and supported legacy shapes (final audit)", () => {
  assert.equal(isValidBackup(fresh({})), true);
  const legacy = fresh({
    areas: [{ id: "area", name: "Legacy area" }],
    tasks: [{ id: "task", title: "Legacy task", tags: "one, two", people: "person" }],
    recipes: [{ id: "recipe", title: "Legacy recipe", ingredients: "Flour\nSugar" }, { id: "recipe-2", title: "Freeform recipe", ingr: [{ t: "Salt", q: "to taste", u: "" }] }],
    workouts: [{ id: "workout", exercise: "Legacy workout", routine: "routine", reps: "5", weight: "100", sets: "2" }],
    routines: [{ id: "routine", title: "Routine", ex: [{ n: "Squat", s: 3, r: 5, w: 80 }, { n: "Legacy exercise", s: "2", r: "5", w: "80" }] }],
    rels: [{ id: "rel", a: "person", b: "me", grp: "Family", type: "familygroup" }],
  });
  assert.equal(isValidBackup(legacy), true);
  for (const parked of [true, false, 0, 1, "0"]) assert.equal(isValidBackup(fresh({ events: [{ title: "Event", date: "2026-01-01", parked }] })), true);
  const withSettings = fresh({ settings: { lastBackup: today(), lastTriage: today(), lv: { tasks: { g: "Project", f: { project: ["p1"] } } } } });
  assert.equal(isValidBackup(withSettings), true);
  const nullOptionalValues = [
    { events: [], settings: null, days: null, tasks: null },
    { events: null, tasks: null },
    { events: [], workouts: [{ exercise: "Legacy", session: null }] },
    { events: [], habits: [{ title: "Habit", log: null, rest: null }] },
    { events: [], routines: [{ title: "Routine", ex: [], log: null, rest: null }] },
    { events: [], tasks: [{ title: "Task", checklist: null, created_at: null }] },
    { events: [], settings: { lv: { tasks: null } } },
    { events: [], workouts: [{ exercise: "Workout", session: [{ n: "Exercise", note: null, plan: null, sets: [{ r: null, w: null }] }] }] },
    { events: [], routines: [{ title: "Routine", ex: [{ n: "Exercise", note: null, sets: null }] }] },
    { events: [], recipes: [{ title: "Recipe", ingr: [{ t: null, q: null, u: null }] }] },
    { events: [], people: [{ name: "Person", contacts: [{ kind: "phone", label: null, value: "123" }] }] },
    { events: [], people: [{ name: "Person", quotes: [{ text: "Quote", context: null }] }] },
  ];
  for (const data of nullOptionalValues) assert.equal(isValidBackup(data), true);
  for (const key of ["__proto__", "constructor", "toString"]) {
    const data = JSON.parse(`{"events":[],"${key}":[{"id":"x","title":"X"}]}`);
    assert.equal(isValidBackup(data), true, key);
  }
});

test("backup validation rejects malformed records and nested fields before restore (final audit)", () => {
  const mutations = [
    data => { data.tasks = [null]; },
    data => { data.tasks = [{}]; },
    data => { data.tasks = [{ title: "Task", checklist: {} }]; },
    data => { data.tasks = [{ title: "Task", checklist: [null] }]; },
    data => { data.events = [{ title: "Event", date: "2026-02-30" }]; },
    data => { data.events = [{ title: "Event", date: "NaN-NaN-NaN" }]; },
    data => { data.routines = [{ title: "Routine" }]; },
    data => { data.workouts = [{ exercise: "Workout", session: {} }]; },
    data => { data.days = { "2026-01-01": "Invalid" }; },
    data => { data.settings = []; },
    data => { data.settings = { lv: "invalid" }; },
    data => { data.settings = { lastBackup: {} }; },
    data => { data.habits = [{ title: "Habit", log: {} }]; },
    data => { data.tasks = [{ title: "Task", created_at: {} }]; },
    data => { data.tasks = {}; },
    data => { data.workouts = [{ exercise: "Workout", weight: 1e309 }]; },
    data => { data.workouts = [{ exercise: "Workout", weight: "Infinity" }]; },
    data => { data.routines = [{ title: "Routine", ex: [{ n: "Squat", s: 1e309 }] }]; },
    data => { data.routines = [{ title: "Routine", ex: [{ n: "Squat", r: "not-a-number" }] }]; },
    data => { data.recipes = [{ title: "Recipe", serves: 1e309 }]; },
    data => { data.events = {}; },
    data => { data.events = [null]; },
    data => { data.events = [{ title: "Event", date: "2026-01-01", parked: 1e309 }]; },
  ];
  for (const mutate of mutations) {
    const data = fresh({});
    mutate(data);
    assert.equal(isValidBackup(data), false);
  }
  const parsedInfinity = JSON.parse('{"events":[],"routines":[{"title":"Routine","ex":[{"n":"Squat","s":1e309}]}]}');
  assert.equal(Number.isFinite(parsedInfinity.routines[0].ex[0].s), false);
  assert.equal(isValidBackup(parsedInfinity), false);
  const missingEvents = fresh({});
  delete missingEvents.events;
  assert.equal(isValidBackup(missingEvents), false);
  const parsedToggle = JSON.parse('{"events":[{"title":"Event","date":"2026-01-01","parked":1e309}]}');
  assert.equal(isValidBackup(parsedToggle), false);
});

test("backup validation checks known setting types without rejecting legacy strings or nulls (final audit)", () => {
  const hostile = JSON.parse('{"toString":null,"valueOf":null}');
  const textKeys = ["theme", "palette", "fx", "weekStart", "holidayRegion", "homeFlow", "defKind", "defGroup", "defPrio", "energy", "qa1", "qa2", "qa3", "taskGroup", "taskSort"];
  for (const key of textKeys) {
    assert.equal(isValidBackup(fresh({ settings: { [key]: "constructor" } })), true, key);
    assert.equal(isValidBackup(fresh({ settings: { [key]: null } })), true, key);
    for (const value of [{}, [], hostile]) assert.equal(isValidBackup(fresh({ settings: { [key]: value } })), false, key);
  }
  for (const value of ["invalid", "30", 30, null]) assert.equal(isValidBackup(fresh({ settings: { look: value } })), true);
  for (const value of [{}, [], hostile, Infinity]) assert.equal(isValidBackup(fresh({ settings: { look: value } })), false);
  for (const value of [0, 3, "3", "", null]) assert.equal(isValidBackup(fresh({ settings: { wakeMin: value } })), true);
  for (const value of [{}, [], hostile, "Infinity", Infinity, false]) assert.equal(isValidBackup(fresh({ settings: { wakeMin: value } })), false);
  for (const value of [1, "1", null]) assert.equal(isValidBackup(fresh({ settings: { schemaVersion: value } })), true);
  for (const value of [{}, [], "invalid", 0, false]) assert.equal(isValidBackup(fresh({ settings: { schemaVersion: value } })), false);
  for (const value of [true, 1, "1", null]) assert.equal(isValidBackup(fresh({ settings: { seeded: value } })), true);
  for (const value of [{}, [], hostile, Infinity]) assert.equal(isValidBackup(fresh({ settings: { seeded: value } })), false);
  assert.equal(isValidBackup(fresh({ settings: { icsExport: { dateFrom: "2026-01-01", dateTo: "2026-01-31", kinds: ["Event"], includeBirthdays: false } } })), true);
  assert.equal(isValidBackup(fresh({ settings: { icsExport: null } })), true);
  for (const value of [[], { dateFrom: {} }, { dateTo: [] }, { kinds: {} }, { kinds: [1] }, { includeBirthdays: "yes" }, { dateFrom: hostile }]) {
    assert.equal(isValidBackup(fresh({ settings: { icsExport: value } })), false);
  }
  assert.equal(isValidBackup(fresh({ settings: { customSetting: hostile } })), true);
});

test("backup validation rejects invalid ICS export dates and preserves empty optional values (FULL-001)", () => {
  for (const key of ["dateFrom", "dateTo"]) {
    for (const value of ["2026-02-30", "2026-13-01", "2026-01-32", "not-a-date", "2026-1-01"]) {
      assert.equal(isValidBackup(fresh({ settings: { icsExport: { [key]: value } } })), false, `${key}: ${value}`);
    }
    for (const value of [null, "", "2026-02-28", "2024-02-29"]) {
      assert.equal(isValidBackup(fresh({ settings: { icsExport: { [key]: value } } })), true, `${key}: ${value}`);
    }
  }
});

test("backup file reads reset the input before restore and allow the same file again (AUD-025)", () => {
  const readers = [], restored = [];
  class Reader {
    constructor() { readers.push(this); }
    readAsText(file) { this.file = file; }
  }
  const file = { name: "backup.json" }, input = { files: [file], value: "selected" };
  assert.equal(readBackupFile(input, result => restored.push(result), Reader), true);
  assert.equal(readers[0].file, file);
  assert.equal(input.value, "selected");
  readers[0].result = "{\"one\":1}";
  readers[0].onload();
  assert.equal(input.value, "");
  assert.deepEqual(restored, ["{\"one\":1}"]);

  input.value = "selected";
  assert.equal(readBackupFile(input, result => restored.push(result), Reader), true);
  readers[1].result = "{\"two\":2}";
  readers[1].onload();
  assert.equal(input.value, "");
  assert.deepEqual(restored, ["{\"one\":1}", "{\"two\":2}"]);
  assert.equal(readBackupFile({ files: [], value: "" }, () => {}, Reader), false);
});

test("backup read errors reset the input and show feedback (AUD-025)", () => {
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const document = { querySelector: selector => selector === "#toast" ? toastEl : null };
  withGlobals({ document, setTimeout: () => 1, clearTimeout: () => {} }, () => {
    let reader;
    class Reader {
      constructor() { reader = this; }
      readAsText() {}
    }
    const input = { files: [{}], value: "selected" };
    assert.equal(readBackupFile(input, () => {}, Reader), true);
    reader.onerror();
    assert.equal(input.value, "");
    assert.equal(toastEl.textContent, "Could not read that backup file");

    class ThrowingReader {
      readAsText() { throw new Error("Blocked"); }
    }
    input.value = "selected";
    assert.equal(readBackupFile(input, () => {}, ThrowingReader), false);
    assert.equal(input.value, "");
  });
});

function fakeDB(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    transaction() {
      const tx = {
        objectStore() {
          return {
            get(key) {
              const request = { result: values.get(key) };
              queueMicrotask(() => request.onsuccess?.());
              return request;
            },
            put(value, key) { values.set(key, value); },
            delete(key) { values.delete(key); },
          };
        },
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
}

const picker = () => {};

test("linked backup availability and status preserve the unsupported fallback (AUD-030)", async () => {
  assert.equal(fileSystemAccessSupported(null), false);
  assert.equal(fileSystemAccessSupported(picker), true);
  assert.deepEqual(await backupLinkStatus({ db: fakeDB(), picker: null }), { supported: false, name: "", permission: "", error: false });
  assert.deepEqual(await backupLinkStatus({ db: null, picker }), { supported: true, name: "", permission: "", error: true });
  const handle = { name: "backup.json", queryPermission: async () => "prompt" };
  const db = fakeDB({ "backup-handle": handle });
  assert.deepEqual(await backupLinkStatus({ db, picker }), { supported: true, name: "backup.json", permission: "prompt", error: false });
});

test("backup filenames include local time with seconds so same-day backups do not collide", () => {
  assert.equal(fileStamp(new Date(2026, 11, 28, 14, 30, 45)), "2026-12-28_14-30-45");
  assert.equal(fileStamp(new Date(2026, 0, 2, 3, 4, 5)), "2026-01-02_03-04-05");
  assert.notEqual(fileStamp(new Date(2026, 11, 28, 14, 30, 45)), fileStamp(new Date(2026, 11, 28, 14, 30, 46)));
});

test("linking a backup requests readwrite permission and stores only the handle in IndexedDB (AUD-030)", async () => {
  const db = fakeDB(), permissions = [];
  const handle = {
    name: "portable.json",
    createWritable() {},
    queryPermission: async ({ mode }) => { permissions.push(["query", mode]); return "prompt"; },
    requestPermission: async ({ mode }) => { permissions.push(["request", mode]); return "granted"; },
  };
  let options;
  const result = await linkBackupFile({ db, picker: async value => { options = value; return handle; } });
  assert.deepEqual(result, { status: "linked", name: "portable.json" });
  assert.equal(db.values.get("backup-handle"), handle);
  assert.deepEqual(permissions, [["query", "readwrite"], ["request", "readwrite"]]);
  assert.match(options.suggestedName, /^perkylater-backup-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/);
  assert.deepEqual(options.types, [{ description: "PerkyLater backup", accept: { "application/json": [".json"] } }]);
});

test("link denial and picker cancellation do not persist a handle (AUD-030)", async () => {
  const db = fakeDB();
  const denied = { createWritable() {}, queryPermission: async () => "denied", requestPermission: async () => "denied" };
  assert.deepEqual(await linkBackupFile({ db, picker: async () => denied }), { status: "denied" });
  assert.equal(db.values.has("backup-handle"), false);
  const abort = new Error("Cancelled"); abort.name = "AbortError";
  assert.deepEqual(await linkBackupFile({ db, picker: async () => { throw abort; } }), { status: "cancelled" });
  assert.equal(db.values.has("backup-handle"), false);
  assert.deepEqual(await linkBackupFile({ db, picker: null }), { status: "unsupported" });
  let called = false;
  assert.deepEqual(await linkBackupFile({ db: null, picker: async () => { called = true; } }), { status: "error" });
  assert.equal(called, false);
});

test("saving a linked backup uses an existing grant and closes a complete JSON write (AUD-030)", async () => {
  const writes = [];
  let closeCount = 0, requestCount = 0;
  const writable = { write: async value => writes.push(value), close: async () => { closeCount++; }, abort: async () => { throw new Error("unexpected abort"); } };
  const handle = {
    name: "portable.json",
    queryPermission: async () => "granted",
    requestPermission: async () => { requestCount++; return "granted"; },
    createWritable: async () => writable,
  };
  const db = fakeDB({ "backup-handle": handle });
  const result = await saveLinkedBackup({ data: { tasks: [{ title: "One" }] } }, { db });
  assert.deepEqual(result, { status: "saved", name: "portable.json" });
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]), { data: { tasks: [{ title: "One" }] } });
  assert.equal(closeCount, 1);
  assert.equal(requestCount, 0);
});

test("linked saves handle missing handles, denied permission, and aborted writes (AUD-030)", async () => {
  assert.deepEqual(await saveLinkedBackup({}, { db: null }), { status: "error" });
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB() }), { status: "missing" });
  let created = false;
  const denied = { queryPermission: async () => "prompt", requestPermission: async () => "denied", createWritable: async () => { created = true; } };
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB({ "backup-handle": denied }) }), { status: "denied" });
  assert.equal(created, false);
  let aborted = false, closed = false;
  const failing = {
    queryPermission: async () => "granted",
    createWritable: async () => ({ write: async () => { throw new Error("Full"); }, close: async () => { closed = true; }, abort: async () => { aborted = true; } }),
  };
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB({ "backup-handle": failing }) }), { status: "error" });
  assert.equal(aborted, true);
  assert.equal(closed, false);
});

test("unlinking forgets only the stored handle (AUD-030)", async () => {
  const db = fakeDB({ "backup-handle": { name: "portable.json" }, app: { data: true } });
  assert.deepEqual(await unlinkBackupFile({ db }), { status: "unlinked" });
  assert.equal(db.values.has("backup-handle"), false);
  assert.deepEqual(db.values.get("app"), { data: true });
});
