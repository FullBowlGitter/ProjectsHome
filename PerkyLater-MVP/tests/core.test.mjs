import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  D, setD, fresh, today, add, diffDays, pd,
  starts, eventsOn, eventsForDates, nextDue, taskProjectsOn, habStreak, habDue, habitScheduledOn, isDaily, onHome,
  dayType, graph, invalidateGraph, mergeData, diffMerge, buildICSLines, buildSingleEventICS, parseQuickInput, fitnessCSV, recipesMarkdown, tasksMarkdown, allTags, S, SCHEMA_VERSION, cleanAddressForMaps, APP_VERSION,
  normStore, pickStoreEntry, deleteEntity, cnt, normPrio, taskFilt, setTaskFilt, snapshotCollection, snapshotDelete,
  pushUndo, popUndo, clearUndo, setUndoRestore,
  allSets, invalidateSets, sessionVolume, scaleQuantity, recipeChecklist, prsOf, exNames, rname,
} from "../js/core.js";
import { ymd, weekStart } from "../js/dates.js";
import { occurs } from "../js/recurrence.js";
import { pubHol } from "../js/calendar.js";
import { cleanPhoneForDial, cleanEmailForMailto } from "../js/contact-utils.js";
import { habFreq } from "../js/habits.js";
import { lastSets } from "../js/fitness.js";
import { undoDepth } from "../js/undo.js";
import { isLiveTask } from "../js/tasks.js";
import { resetAreas } from "../js/areas.js";
import { syncGroupMembership } from "../js/relationships.js";
import { buildWorkoutForm } from "../js/workout.js";
import { exerciseTrends } from "../js/trends.js";
import { EK, eventKind } from "../js/constants.js";

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  invalidateGraph();
  setTaskFilt([]);
});

test("date helpers round-trip", () => {
  const t = today();
  assert.equal(ymd(pd(t)), t);
  assert.equal(diffDays(t, add(t, 7)), 7);
  assert.equal(weekStart(t), add(t, -((pd(t).getDay() - 1 + 7) % 7))); // Monday start default
});

test("recurrence: daily/weekly/yearly and until", () => {
  const t = today();
  const daily = { date: add(t, -10), repeat: "Daily" };
  assert.equal(starts(daily, t), true);
  assert.equal(occurs(daily, add(t, 5)), true);
  const weekly = { date: add(t, -7), repeat: "Weekly" };
  assert.equal(starts(weekly, t), true);
  assert.equal(starts(weekly, add(t, 1)), false);
  const bounded = { date: add(t, -10), repeat: "Daily", until: add(t, -5) };
  assert.equal(occurs(bounded, t), false);
  for (const repeat of ["", null, undefined]) {
    assert.equal(starts({ date: t, repeat }, t), true);
    assert.equal(starts({ date: t, repeat }, add(t, 1)), false);
  }
  const yearly = { date: "2020-06-15", repeat: "Yearly" };
  assert.equal(starts(yearly, "2026-06-15"), true);
  assert.equal(starts(yearly, "2026-06-16"), false);
});

test("nextDue returns bounded case-insensitive occurrences and rejects invalid recurrence", () => {
  const t = today();
  assert.equal(nextDue(t, "Daily"), add(t, 1));
  assert.equal(nextDue(add(t, -3), "weekly"), add(t, 4));
  assert.equal(nextDue(add(t, -400), "daily"), add(t, 1));
  assert.equal(nextDue(add(t, 10), "Daily"), add(t, 11));
  assert.ok(nextDue(add(t, -40), "monthly") > t);
  assert.ok(nextDue("2000-02-29", "yearly") > t);
  assert.equal(nextDue(add(t, -3), "fortnightly"), "");
  assert.equal(nextDue(add(t, -3), "None"), "");
  assert.equal(nextDue("not-a-date", "Daily"), "");
  assert.equal(nextDue("2026-02-30", "Daily"), "");
  assert.equal(nextDue("", "Daily"), "");
});

test("daily best streak ignores rest days (AUD-012)", () => {
  const t = today();
  const h = {
    freq: "Daily",
    log: [add(t, -6), t],
    rest: [add(t, -5), add(t, -4), add(t, -3), add(t, -2), add(t, -1)],
  };
  const s = habStreak(h);
  assert.equal(s.cur, 2);
  assert.equal(s.best, 2);
  assert.equal(s.total, 2);
});

test("daily streak: consecutive days and gaps", () => {
  const t = today();
  assert.equal(habStreak({ freq: "Daily", log: [add(t, -2), add(t, -1), t] }).best, 3);
  assert.equal(habStreak({ freq: "Daily", log: [add(t, -20), t] }).best, 1);
  assert.equal(habStreak({ freq: "Daily", log: [] }).best, 0);
});

test("weekly streak counts qualifying weeks", () => {
  const t = today();
  const ws = weekStart(t);
  const log = [ws, add(ws, 7), add(ws, 14)];
  const s = habStreak({ freq: "Weekly", target: 1, log });
  assert.equal(s.best, 3);
});

test("weekly and monthly rest days bridge targets without inflating streaks", () => {
  const t = today(), cw = weekStart(t);
  const weekly = habStreak({
    freq: "Weekly", target: 3,
    log: [add(cw, -7), add(cw, -6), add(cw, -5), cw, add(cw, 1)],
    rest: [add(cw, 2)],
  });
  assert.equal(weekly.cur, 2);
  assert.equal(weekly.best, 2);
  const weeklyRestOnly = habStreak({
    freq: "Weekly", target: 3,
    log: [add(cw, -7), add(cw, -6), add(cw, -5)],
    rest: [cw, add(cw, 1), add(cw, 2)],
  });
  assert.equal(weeklyRestOnly.cur, 1);
  assert.equal(weeklyRestOnly.best, 1);

  const month = offset => ymd(new Date(pd(t).getFullYear(), pd(t).getMonth() + offset, 1)).slice(0, 7);
  const previous = month(-1), current = month(0);
  const monthly = habStreak({
    freq: "Monthly", target: 3,
    log: [previous + "-01", previous + "-02", previous + "-03", current + "-01", current + "-02"],
    rest: [current + "-03"],
  });
  assert.equal(monthly.cur, 2);
  assert.equal(monthly.best, 2);
  const monthlyRestOnly = habStreak({
    freq: "Monthly", target: 3,
    log: [previous + "-01", previous + "-02", previous + "-03"],
    rest: [current + "-01", current + "-02", current + "-03"],
  });
  assert.equal(monthlyRestOnly.cur, 1);
  assert.equal(monthlyRestOnly.best, 1);

  const weeklyOverlap = habStreak({ freq: "Weekly", target: 2, log: [cw], rest: [cw] });
  assert.equal(weeklyOverlap.cur, 0);
  assert.equal(weeklyOverlap.best, 0);
  const monthlyOverlap = habStreak({ freq: "Monthly", target: 2, log: [current + "-01"], rest: [current + "-01"] });
  assert.equal(monthlyOverlap.cur, 0);
  assert.equal(monthlyOverlap.best, 0);
});

test("habDue: daily habits always show", () => {
  assert.equal(isDaily({ freq: "Daily" }), true);
  assert.equal(habDue({ freq: "Daily" }).show, true);
  assert.equal(habFreq({ target: 7 }), "Daily");
  assert.equal(habFreq({ target: 3 }), "Weekly");
});

test("onHome respects rest days", () => {
  const t = today();
  assert.equal(onHome({ freq: "Daily", log: [t] }), true);
  assert.equal(onHome({ freq: "Daily", log: [], rest: [t] }), false);
});

test("public holidays: fixed dates and weekends", () => {
  D.settings.holidayRegion = "NSW";
  const hol = pubHol(2026);
  assert.equal(hol["2026-01-01"], "New Year’s Day");
  assert.equal(hol["2026-12-25"], "Christmas Day");
  assert.equal(hol["2026-12-26"], "Boxing Day");
  assert.equal(dayType("2026-12-25").t, "Holiday");
  // 2026-01-03 is a Saturday
  assert.equal(dayType("2026-01-03").t, "Weekend");
});

test("South Australian Proclamation Day keeps its name on substitute days", () => {
  D.settings.holidayRegion = "SA";
  const holidays = pubHol(2026);
  assert.equal(holidays["2026-12-26"], "Proclamation Day");
  assert.equal(holidays["2026-12-28"], "Proclamation Day (additional day)");
  assert.equal(Object.values(holidays).some(name => name.startsWith("Boxing Day")), false);
});

test("relationship graph infers transitive links", () => {
  D.people.push({ id: "me", name: "Me", me: true }, { id: "p1", name: "A" }, { id: "p2", name: "B" }, { id: "p3", name: "C" });
  D.relTypes.push(
    { id: "parent", name: "Parent", mode: "Directed", inverse: "child" },
    { id: "child", name: "Child", mode: "Directed", inverse: "parent" },
    { id: "grandparent", name: "Grandparent", mode: "Directed", inverse: "grandchild" },
    { id: "grandchild", name: "Grandchild", mode: "Directed", inverse: "grandparent" },
  );
  D.relRules.push({ id: "r1", a: "parent", b: "parent", c: "grandparent" });
  D.rels.push({ id: "rel1", a: "p1", b: "me", type: "parent" }, { id: "rel2", a: "p2", b: "p1", type: "parent" });
  const g = graph();
  assert.equal(g["p2|me"].t, "grandparent");
  assert.equal(g["me|p2"].t, "grandchild");
});

test("prototype-named enum values use safe metadata, holiday, recurrence, and quick-input fallbacks (final audit)", () => {
  const values = ["constructor", "__proto__", "toString"];
  for (const value of values) {
    assert.equal(normPrio(value), "Important");
    assert.equal(eventKind(value), EK.Event);
    const parsed = parseQuickInput(`Task !${value}`, [], "2026-01-01");
    assert.equal(parsed.title, `Task !${value}`);
    assert.equal(parsed.priority, "");
  }
  assert.equal(normPrio("High"), "Essential");
  assert.equal(normPrio("Low"), "Optional");
  assert.equal(eventKind("Meeting"), EK.Meeting);
  assert.equal(parseQuickInput("Task !essential", [], "2026-01-01").priority, "Essential");

  D.settings.holidayRegion = "NSW";
  const expectedHolidays = pubHol(2026);
  for (const value of values) {
    D.settings.holidayRegion = value;
    assert.deepEqual(pubHol(2026), expectedHolidays);
    D.events = [{ id: "e1", title: "Event", date: "2026-01-01", repeat: value }];
    assert.equal(buildICSLines({ includeBirthdays: false }).some(line => line.startsWith("RRULE:")), false);
  }
  D.events = [{ id: "e1", title: "Event", date: "2026-01-01", repeat: "Weekly" }];
  assert.ok(buildICSLines({ includeBirthdays: false }).includes("RRULE:FREQ=WEEKLY"));
});

test("mergeData merges collections and scopes log/rest to habits", () => {
  const L = fresh({});
  L.habits.push({ id: "h1", title: "Read", log: ["2026-01-01"] });
  L.tasks.push({ id: "t1", title: "Task", log: ["keep-local"] });
  const I = fresh({});
  I.habits.push({ id: "h1", title: "Read", log: ["2026-01-02"], updated_at: "2999-01-01" });
  I.tasks.push({ id: "t1", title: "Task", log: ["incoming-should-not-union"] });
  I.notes.push({ id: "n1", body: "Note" });
  const r = mergeData(L, I);
  assert.equal(r.added, 1);
  assert.deepEqual(L.habits[0].log.sort(), ["2026-01-01", "2026-01-02"]);
  assert.deepEqual(L.tasks[0].log, ["keep-local"]);
  assert.equal(L.notes.length, 1);
});

test("group membership and area reset mutations advance merge timestamps (final audit)", () => {
  const old = "2000-01-01T00:00:00.000Z", timestamp = "2026-01-02T00:00:00.000Z";
  D.people.push(
    { id: "p1", name: "One", groups: [], updated_at: old },
    { id: "p2", name: "Two", groups: ["g1"], updated_at: old },
    { id: "p3", name: "Three", groups: [], updated_at: old },
  );
  const beforePeople = fresh({ people: structuredClone(D.people) });
  syncGroupMembership("g1", new Set(["p1"]), timestamp);
  assert.deepEqual(D.people.map(person => person.groups), [["g1"], [], []]);
  assert.deepEqual(D.people.map(person => person.updated_at), [timestamp, timestamp, old]);
  assert.equal(diffMerge(beforePeople, D).updated.length, 2);
  assert.deepEqual(mergeData(beforePeople, D), { added: 0, updated: 2 });
  assert.deepEqual(beforePeople.people.map(person => person.groups), [["g1"], [], []]);

  D.areas.push({ id: "a1", title: "Area", reset: "Daily", rk: add(today(), -1), checklist: [{ t: "Step", done: true }], updated_at: old });
  const beforeAreas = fresh({ areas: structuredClone(D.areas) });
  assert.equal(resetAreas(), true);
  assert.equal(D.areas[0].checklist[0].done, false);
  assert.equal(D.areas[0].rk, today());
  assert.notEqual(D.areas[0].updated_at, old);
  assert.equal(diffMerge(beforeAreas, D).updated.length, 1);
  const stamped = D.areas[0].updated_at;
  assert.equal(resetAreas(), false);
  assert.equal(D.areas[0].updated_at, stamped);
});

test("diffMerge is pure and matches additions updates unchanged and days (AUD-008)", () => {
  const L = fresh({}), I = fresh({});
  L.settings.theme = "Dark";
  I.settings.theme = "Light";
  L.days = { "2026-01-01": "Holiday", "2026-01-02": "" };
  I.days = { "2026-01-01": "Incoming", "2026-01-02": "Filled", "2026-01-03": "New" };
  L.tasks.push(
    { id: "t1", title: "Old", updated_at: "2026-01-01" },
    { id: "same", title: "Same", updated_at: "2026-01-01" },
    { title: "No id", value: 1 },
  );
  I.tasks.push(
    { id: "t1", title: "New", updated_at: "2026-02-01" },
    { id: "same", title: "Same", updated_at: "2026-01-01" },
    { id: "new", title: "Added" },
    { title: "No id", value: 1 },
  );
  const beforeL = structuredClone(L), beforeI = structuredClone(I), diff = diffMerge(L, I);
  assert.deepEqual(L, beforeL);
  assert.deepEqual(I, beforeI);
  assert.deepEqual(diff.added.filter(entry => entry.collection === "days").map(entry => entry.key), ["2026-01-02", "2026-01-03"]);
  assert.equal(diff.added.filter(entry => entry.collection === "tasks").length, 1);
  assert.equal(diff.updated.length, 1);
  assert.equal(diff.updated[0].changes.title.to, "New");
  assert.equal(diff.unchanged.length, 3);
  const dayConflict = diff.unchanged.find(entry => entry.collection === "days" && entry.key === "2026-01-01");
  assert.equal(dayConflict.conflict, true);
  assert.equal(dayConflict.skipped, true);
  assert.equal(dayConflict.existing, "Holiday");
  assert.ok(Object.values(diff).every(entries => entries.every(entry => entry.collection !== "settings")));

  const actualL = structuredClone(L), actualI = structuredClone(I);
  mergeData(actualL, actualI);
  assert.equal(actualL.days["2026-01-01"], "Holiday");
  assert.equal(actualL.days["2026-01-02"], "Filled");
  assert.equal(actualL.days["2026-01-03"], "New");
  assert.equal(actualL.settings.theme, "Dark");
  for (const entry of diff.added.filter(entry => entry.collection === "days")) {
    assert.equal(actualL.days[entry.key], entry.item);
  }
});

test("diffMerge does not create missing local collections or days (AUD-008)", () => {
  const L = {}, I = { tasks: [{ id: "t1", title: "Task" }], days: { "2026-01-01": "Holiday" } };
  const beforeI = structuredClone(I), result = diffMerge(L, I);
  assert.deepEqual(L, {});
  assert.deepEqual(I, beforeI);
  assert.equal(result.added.length, 2);
});

test("diffMerge reports actual habit and routine union results (AUD-008)", () => {
  const L = fresh({}), I = fresh({});
  L.habits.push(
    { id: "h1", title: "Old", log: ["2026-01-01"], rest: ["2026-01-03"], updated_at: "2026-01-01" },
    { id: "h2", title: "Same", log: ["a"], rest: [], updated_at: "2026-01-01" },
  );
  I.habits.push(
    { id: "h1", title: "New", log: ["2026-01-02"], rest: ["2026-01-03"], updated_at: "2999-01-01" },
    { id: "h2", title: "Same", log: ["a"], rest: [], updated_at: "2026-01-01" },
  );
  L.routines.push(
    { id: "r1", title: "Local routine", log: ["b", "a"], rest: [], updated_at: "2026-02-01" },
    { id: "r2", title: "Missing incoming arrays", log: ["b", "a"], rest: ["y"], updated_at: "2026-02-01" },
  );
  I.routines.push(
    { id: "r1", title: "Incoming older", log: ["a"], rest: ["x"], updated_at: "2026-01-01" },
    { id: "r2", title: "Incoming without arrays", updated_at: "2026-01-01" },
  );
  L.tasks.push({ id: "t1", title: "Task", log: ["local"], updated_at: "2026-01-01" });
  I.tasks.push({ id: "t1", title: "Task", log: ["incoming"], updated_at: "2999-01-01" });
  const beforeL = structuredClone(L), beforeI = structuredClone(I), diff = diffMerge(L, I);
  assert.deepEqual(L, beforeL);
  assert.deepEqual(I, beforeI);

  const habitUpdate = diff.updated.find(entry => entry.collection === "habits" && entry.item.id === "h1");
  assert.ok(habitUpdate);
  assert.deepEqual(habitUpdate.changes.log.to, ["2026-01-01", "2026-01-02"]);
  assert.equal(habitUpdate.display, "New");
  assert.equal(diff.logMerged.some(entry => entry.collection === "habits" && entry.item.id === "h1"), false);
  assert.equal([...diff.updated, ...diff.logMerged].filter(entry => entry.item?.id === "h1").length, 1);

  const routineLog = diff.logMerged.find(entry => entry.collection === "routines" && entry.item.id === "r1");
  assert.ok(routineLog);
  assert.deepEqual(routineLog.fields, ["log", "rest"]);
  assert.deepEqual(routineLog.changes.log.to, ["a", "b"]);
  assert.deepEqual(routineLog.changes.rest.to, ["x"]);
  assert.equal(routineLog.display, "Local routine");
  const missingArrays = diff.logMerged.find(entry => entry.collection === "routines" && entry.item.id === "r2");
  assert.ok(missingArrays);
  assert.deepEqual(missingArrays.fields, ["log"]);
  assert.deepEqual(missingArrays.changes.log.to, ["a", "b"]);
  assert.equal(Object.hasOwn(missingArrays.changes, "rest"), false);
  assert.equal(diff.updated.some(entry => entry.collection === "routines"), false);
  assert.equal(diff.unchanged.some(entry => entry.item?.id === "h2"), true);
  assert.equal(diff.logMerged.some(entry => entry.item?.id === "h2"), false);
  const taskUpdate = diff.updated.find(entry => entry.collection === "tasks");
  assert.deepEqual(taskUpdate.changes.log.to, ["incoming"]);
  assert.equal(diff.logMerged.some(entry => entry.collection === "tasks"), false);

  const actualL = structuredClone(L), actualI = structuredClone(I);
  mergeData(actualL, actualI);
  assert.deepEqual(actualL.habits.find(entry => entry.id === "h1").log, habitUpdate.changes.log.to);
  assert.equal(actualL.habits.find(entry => entry.id === "h1").title, "New");
  assert.deepEqual(actualL.routines[0].log, routineLog.changes.log.to);
  assert.deepEqual(actualL.routines[0].rest, routineLog.changes.rest.to);
  assert.equal(actualL.routines[0].title, "Local routine");
  assert.deepEqual(actualL.routines.find(entry => entry.id === "r2").log, missingArrays.changes.log.to);
  assert.deepEqual(actualL.routines.find(entry => entry.id === "r2").rest, ["y"]);
  assert.equal(actualL.routines.find(entry => entry.id === "r2").title, "Missing incoming arrays");
  assert.deepEqual(actualL.tasks[0].log, ["incoming"]);
});

test("merge diff and updates treat __proto__ as own data without changing prototypes (AUD-008)", () => {
  const L = fresh({ tasks: [{ id: "t1", title: "Local", updated_at: "2026-01-01" }] });
  const incoming = JSON.parse('{"id":"t1","title":"Incoming","updated_at":"2026-02-01","__proto__":{"admin":true}}');
  const I = fresh({ tasks: [incoming] }), diff = diffMerge(L, I), changes = diff.updated[0].changes;
  assert.equal(Object.getPrototypeOf(changes), Object.prototype);
  assert.equal(Object.hasOwn(changes, "__proto__"), true);
  const change = Object.getOwnPropertyDescriptor(changes, "__proto__").value;
  assert.equal(change.from, Object.prototype);
  assert.deepEqual(change.to, { admin: true });
  const actualL = structuredClone(L), actualI = structuredClone(I);
  mergeData(actualL, actualI);
  const merged = actualL.tasks[0];
  assert.equal(Object.getPrototypeOf(merged), Object.prototype);
  assert.equal(Object.hasOwn(merged, "__proto__"), true);
  assert.deepEqual(Object.getOwnPropertyDescriptor(merged, "__proto__").value, { admin: true });
  assert.equal(merged.admin, undefined);
  assert.equal({}.admin, undefined);
});

test("merge handles prototype-named top-level collections and day keys as own data (final audit)", () => {
  for (const key of ["__proto__", "constructor", "toString"]) {
    const incoming = JSON.parse(`{"events":[],"${key}":[{"id":"x","title":"X"}]}`);
    const diff = diffMerge(fresh({}), incoming);
    assert.equal(diff.added.length, 1, key);
    assert.equal(diff.added[0].collection, key);
    const local = fresh({});
    assert.deepEqual(mergeData(local, incoming), { added: 1, updated: 0 });
    assert.equal(Object.getPrototypeOf(local), Object.prototype);
    assert.equal(Object.hasOwn(local, key), true);
    assert.ok(Array.isArray(local[key]));
    assert.equal(local[key][0].id, "x");
  }
  const incoming = JSON.parse('{"days":{"__proto__":"Holiday","constructor":"Weekend","toString":"Day off"}}');
  const diff = diffMerge(fresh({}), incoming);
  assert.equal(diff.added.length, 3);
  const local = fresh({});
  assert.deepEqual(mergeData(local, incoming), { added: 3, updated: 0 });
  assert.equal(Object.getPrototypeOf(local), Object.prototype);
  assert.equal(Object.getPrototypeOf(local.days), Object.prototype);
  for (const [key, value] of [["__proto__", "Holiday"], ["constructor", "Weekend"], ["toString", "Day off"]]) {
    assert.equal(Object.hasOwn(local.days, key), true);
    assert.equal(local.days[key], value);
  }
  assert.equal({}.admin, undefined);
});

test("diffMerge displays days relationships standard and fallback names (AUD-008)", () => {
  const L = fresh({}), I = fresh({});
  I.days["2026-01-01"] = "Holiday";
  I.rels.push({ id: "r1", a: "p1", b: "me", type: "parent" });
  I.people.push({ id: "p1", name: "Person", nickname: "Nick", groups: [] });
  I.tasks.push({ id: "t1", title: "Task" });
  I.notes.push({ id: "n1", body: "Note body", pinned: "No" });
  I.custom = [{ id: "x1", name: "Custom" }];
  const added = diffMerge(L, I).added;
  const display = collection => added.find(entry => entry.collection === collection)?.display;
  assert.equal(display("days"), "2026-01-01: Holiday");
  assert.equal(display("rels"), "Relationship: p1→me");
  assert.equal(display("people"), "Person “Nick”");
  assert.equal(display("tasks"), "Task");
  assert.equal(display("notes"), "Note body");
  assert.equal(display("custom"), "Custom");
});

test("buildICSLines exports events and birthdays", () => {
  D.events.push({ id: "e1", title: "Meet", date: "2026-03-01", time: "10:00", repeat: "None" });
  D.people.push({ id: "p1", name: "Sam", birthday: "1990-05-20" });
  const lines = buildICSLines();
  assert.ok(lines.includes("BEGIN:VCALENDAR"));
  assert.ok(lines.includes("END:VCALENDAR"));
  assert.ok(lines.some(l => l.startsWith("DTSTART:20260301T100000")));
  assert.ok(lines.some(l => l.includes("UID:birthday-p1@perkylater")));
  assert.ok(lines.some(l => l.includes("RRULE:FREQ=YEARLY")));
});

test("buildICSLines normalizes recurrence and omits unknown rules", () => {
  D.events.push(
    { id: "lower", title: "Lowercase", date: "2026-03-01", repeat: "weekly", until: "2026-04-01" },
    { id: "unknown", title: "Unknown", date: "2026-03-02", repeat: "fortnightly", until: "2026-04-01" },
  );
  const lines = buildICSLines({ includeBirthdays: false });
  assert.ok(lines.includes("RRULE:FREQ=WEEKLY;UNTIL=20260401"));
  const unknownStart = lines.indexOf("UID:unknown@perkylater");
  const unknownEnd = lines.indexOf("END:VEVENT", unknownStart);
  assert.ok(unknownStart >= 0 && unknownEnd > unknownStart);
  assert.equal(lines.slice(unknownStart, unknownEnd).some(line => line.startsWith("RRULE:")), false);
});

test("buildICSLines filters inclusively by start date and kind without mutating inputs (AUD-009)", () => {
  D.events.push(
    { id: "e1", title: "Boundary start", date: "2026-03-01", edate: "2026-03-02", kind: "Meeting", repeat: "Weekly", until: "2026-06-01" },
    { id: "e2", title: "Boundary end", date: "2026-03-05" },
    { id: "e3", title: "Wrong kind", date: "2026-03-05", kind: "Travel" },
    { id: "e4", title: "Too early", date: "2026-02-28", kind: "Meeting" },
    { id: "e5", title: "Too late", date: "2026-03-06", kind: "Meeting" },
    { id: "e6", title: "Parked", date: "2026-03-03", kind: "Meeting", parked: true },
  );
  const filter = { dateFrom: "2026-03-01", dateTo: "2026-03-05", kinds: ["Meeting", "Event"], includeBirthdays: false };
  const beforeD = structuredClone(D), beforeFilter = structuredClone(filter), lines = buildICSLines(filter);
  assert.deepEqual(D, beforeD);
  assert.deepEqual(filter, beforeFilter);
  const uid = id => lines.some(line => line.includes(`UID:${id}@perkylater`));
  assert.equal(uid("e1"), true);
  assert.equal(uid("e2"), true);
  for (const id of ["e3", "e4", "e5", "e6"]) assert.equal(uid(id), false, id);
  assert.ok(lines.includes("DTSTART;VALUE=DATE:20260301"));
  assert.ok(lines.includes("DTEND;VALUE=DATE:20260303"));
  assert.ok(lines.includes("RRULE:FREQ=WEEKLY;UNTIL=20260601"));
});

test("buildICSLines filters recurring events by start date rather than occurrences (AUD-009)", () => {
  D.events.push(
    { id: "old", title: "Earlier weekly", date: "2026-01-01", kind: "Meeting", repeat: "Weekly" },
    { id: "inside", title: "March weekly", date: "2026-03-10", kind: "Meeting", repeat: "Weekly" },
  );
  const lines = buildICSLines({ dateFrom: "2026-03-01", dateTo: "2026-03-31", includeBirthdays: false });
  assert.equal(lines.some(line => line.includes("UID:old@perkylater")), false);
  assert.equal(lines.some(line => line.includes("UID:inside@perkylater")), true);
});

test("single-event ICS keeps UID, suppresses birthdays, and preserves filtered folding (AUD-009)", () => {
  D.events.push(
    { id: "e1", title: "🎉".repeat(40) + " ,;", date: "2026-03-01", kind: "Meeting" },
    { id: "e2", title: "Other", date: "2026-03-02", kind: "Event" },
  );
  D.people.push({ id: "p1", name: "Sam", birthday: "1990-05-20" });
  const single = buildSingleEventICS("e1");
  assert.equal(single.some(line => line.includes("UID:e1@perkylater")), true);
  assert.equal(single.some(line => line.includes("UID:e2@perkylater")), false);
  assert.equal(single.some(line => line.includes("UID:birthday-p1@perkylater")), false);
  const physical = single.join("\r\n").split("\r\n"), encoder = new TextEncoder();
  assert.ok(physical.every(line => encoder.encode(line).length <= 75));
  assert.ok(single.join("\r\n").includes("\r\n "));
  const forced = buildICSLines({ eventIds: ["e1"], includeBirthdays: true });
  assert.equal(forced.some(line => line.includes("UID:birthday-p1@perkylater")), false);
  const emptyFilters = buildICSLines({ eventIds: [], kinds: [], includeBirthdays: true });
  for (const id of ["e1", "e2", "birthday-p1"]) assert.equal(emptyFilters.some(line => line.includes(`UID:${id}@perkylater`)), true, id);
  const independentBirthdays = buildICSLines({ dateFrom: "2026-01-01", dateTo: "2026-01-31", kinds: ["Meeting"], includeBirthdays: true });
  assert.equal(independentBirthdays.some(line => line.includes("UID:e1@perkylater")), false);
  assert.equal(independentBirthdays.some(line => line.includes("UID:birthday-p1@perkylater")), true);
  assert.equal(buildICSLines({ includeBirthdays: false }).some(line => line.includes("UID:birthday-p1@perkylater")), false);
});

test("storage entry normalization and newest-wins", () => {
  assert.equal(normStore(null), null);
  const legacy = normStore({ tasks: [] });
  assert.equal(legacy.savedAt, 0);
  assert.deepEqual(legacy.data, { tasks: [] });
  const env = { savedAt: 5, data: { a: 1 } };
  assert.equal(normStore(env), env);
  const older = { savedAt: 1, data: { v: "old" } }, newer = { savedAt: 2, data: { v: "new" } };
  assert.equal(pickStoreEntry(older, newer), newer);
  assert.equal(pickStoreEntry(newer, older), newer);
  assert.equal(pickStoreEntry(older, null), older);
  assert.equal(pickStoreEntry(null, null), null);
});

test("deleteEntity removes records and cascades references", () => {
  D.tasks.push({ id: "t1", title: "Task", project: "p1", people: ["me"], checklist: [{ t: "Step", done: false }] });
  D.projects.push({ id: "p1", title: "Proj" });
  assert.equal(deleteEntity("tasks", "t1"), true);
  assert.equal(D.tasks.length, 0);
  assert.equal(deleteEntity("tasks", "missing"), true);
  assert.equal(deleteEntity("tasks", "me"), false);
});

test("task hierarchy schema initializes child defaults and prevents circular parents (AUD-006)", () => {
  const init = S.tasks.init();
  assert.equal(init.done, false);
  assert.equal(init.showFromStart, false);
  assert.deepEqual(init.places, []);
  assert.deepEqual(init.checklist, []);
  assert.equal(init.parentTask, "");
  assert.ok(S.tasks.f.some(field => field.k === "parentTask" && field.t === "ref" && field.o === "tasks"));

  D.tasks.push(
    { id: "a", title: "A", parentTask: "" },
    { id: "b", title: "B", parentTask: "a" },
    { id: "c", title: "C", parentTask: "b" },
  );
  assert.equal(S.tasks.chk({ parentTask: "a" }, "a"), "A task cannot be its own parent.");
  assert.equal(S.tasks.chk({ parentTask: "c" }, "a"), "A task cannot be its own ancestor.");
  assert.equal(S.tasks.chk({ parentTask: "c" }, "new"), "");
  assert.equal(S.tasks.chk({ parentTask: "" }, "a"), "");
  assert.equal(
    S.tasks.chk({ start: "2026-02-02", due: "2026-01-01", parentTask: "a" }, "a"),
    "Suggested start date is after the due date.",
  );
});

test("deleting tasks orphans direct children without deleting descendants (AUD-006)", () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.tasks.push(
    { id: "parent", title: "Parent", updated_at: old },
    { id: "child", title: "Child", parentTask: "parent", updated_at: old },
    { id: "grandchild", title: "Grandchild", parentTask: "child", updated_at: old },
    { id: "other", title: "Other", parentTask: "", updated_at: old },
  );
  assert.equal(deleteEntity("tasks", "parent"), true);
  assert.deepEqual(D.tasks.map(task => task.id), ["child", "grandchild", "other"]);
  assert.equal(D.tasks[0].parentTask, "");
  assert.notEqual(D.tasks[0].updated_at, old);
  assert.equal(D.tasks[1].parentTask, "child");
  assert.equal(D.tasks[1].updated_at, old);
  assert.equal(D.tasks[2].updated_at, old);
  assert.equal(deleteEntity("tasks", "child"), true);
  assert.equal(D.tasks[0].id, "grandchild");
  assert.equal(D.tasks[0].parentTask, "");
  assert.notEqual(D.tasks[0].updated_at, old);
});

test("deleteEntity relTypes cascades to rels, rules and inverses", () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.relTypes.push({ id: "rt1", name: "Type", inverse: "rt2", updated_at: old }, { id: "rt2", name: "Other", inverse: "rt1", updated_at: old });
  D.rels.push({ id: "r1", a: "me", b: "p1", type: "rt1" }, { id: "r2", a: "me", b: "p2", type: "rt2" });
  D.relRules.push({ id: "rule1", a: "rt1", b: "rt2", c: "rt1" });
  deleteEntity("relTypes", "rt1");
  assert.equal(D.rels.length, 1);
  assert.equal(D.rels[0].type, "rt2");
  assert.equal(D.relRules.length, 0);
  assert.equal(D.relTypes.find(t => t.id === "rt2").inverse, "");
  assert.notEqual(D.relTypes.find(t => t.id === "rt2").updated_at, old);
});

test("VIC Melbourne Cup is the first Tuesday of November (AUD-013)", () => {
  D.settings.holidayRegion = "VIC";
  const hol = pubHol(2026);
  // 2026-11-01 is a Sunday, so the first Tuesday is 2026-11-03
  assert.equal(hol["2026-11-03"], "Melbourne Cup Day");
  assert.equal(hol["2026-11-02"], undefined);
});

test("ACT Reconciliation Day is the first Monday on or after 27 May (AUD-013)", () => {
  D.settings.holidayRegion = "ACT";
  // 2026-05-27 is a Wednesday, so the first Monday on/after is 2026-06-01
  assert.equal(pubHol(2026)["2026-06-01"], "Reconciliation Day");
  // 2024-05-27 is already a Monday
  assert.equal(pubHol(2024)["2024-05-27"], "Reconciliation Day");
});

test("iCalendar all-day DTEND is exclusive (AUD-014)", () => {
  D.events.push({ id: "e1", title: "Vacation", date: "2026-12-20", edate: "2026-12-25", repeat: "None" });
  const lines = buildICSLines();
  assert.ok(lines.includes("DTSTART;VALUE=DATE:20261220"));
  assert.ok(lines.includes("DTEND;VALUE=DATE:20261226")); // day after the inclusive end date
});

test("iCalendar UNTIL matches the DTSTART value type (AUD-014)", () => {
  D.events.push(
    { id: "e1", title: "All-day repeat", date: "2026-01-01", repeat: "Weekly", until: "2026-06-01" },
    { id: "e2", title: "Timed repeat", date: "2026-01-01", time: "09:00", repeat: "Daily", until: "2026-06-01" },
  );
  const lines = buildICSLines();
  assert.ok(lines.includes("RRULE:FREQ=WEEKLY;UNTIL=20260601"));
  assert.ok(lines.includes("RRULE:FREQ=DAILY;UNTIL=20260601T235959"));
  assert.ok(!lines.some(l => l.includes("UNTIL") && l.includes("Z")));
});

test("cnt and normPrio helpers", () => {
  D.tasks.push({ id: "t1" }, { id: "t2" });
  D.notes.push({ id: "n1" });
  assert.equal(cnt(D), 3);
  assert.equal(normPrio("High"), "Essential");
  assert.equal(normPrio("Low"), "Optional");
  assert.equal(normPrio("Important"), "Important");
});

test("task defaults normalize malformed priority settings (final audit)", () => {
  const hostile = JSON.parse('{"toString":null,"valueOf":null}');
  for (const value of [null, undefined, {}, [], hostile, "constructor"]) {
    D.settings.defPrio = value;
    assert.equal(normPrio(value), "Important");
    assert.equal(S.tasks.init().priority, "Important");
  }
  D.settings.defPrio = "Essential";
  assert.equal(S.tasks.init().priority, "Essential");
});

test("undo restores structured snapshots and keeps ten entries (AUD-025)", async () => {
  D.tasks.push({ id: "t1", title: "Before" });
  pushUndo();
  D.tasks[0].title = "After";
  assert.equal(await popUndo(), true);
  assert.equal(D.tasks[0].title, "Before");
  for (let i = 0; i < 12; i++) pushUndo();
  assert.equal(undoDepth(), 10);
});

test("popUndo waits for restore persistence and reports failure (PL-005)", async () => {
  D.tasks.push({ id: "t1", title: "Before" });
  pushUndo();
  D.tasks[0].title = "After";
  let release;
  setUndoRestore(() => new Promise(resolve => { release = resolve; }));
  try {
    const restoring = popUndo();
    let settled = false;
    restoring.then(() => { settled = true; });
    await Promise.resolve();
    assert.equal(settled, false);
    assert.equal(D.tasks[0].title, "Before");
    release(false);
    assert.equal(await restoring, false);
  } finally { setUndoRestore(() => {}); }
});

test("popUndo serializes rapid restorations in invocation order (P2-AUD-002)", async () => {
  D.tasks.push({ id: "t1", title: "one" });
  pushUndo();
  D.tasks[0].title = "two";
  pushUndo();
  D.tasks[0].title = "current";
  const resolvers = [], completions = [];
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  setUndoRestore(() => new Promise(resolve => resolvers.push(resolve)));
  const first = popUndo().then(result => completions.push({ call: "first", result }));
  const second = popUndo().then(result => completions.push({ call: "second", result }));
  try {
    await flush();
    assert.equal(resolvers.length, 1);
    assert.equal(D.tasks[0].title, "two");
    resolvers[0](true);
    await first;
    await flush();
    assert.equal(resolvers.length, 2);
    assert.equal(D.tasks[0].title, "one");
    resolvers[1](true);
    await second;
    assert.deepEqual(completions, [{ call: "first", result: true }, { call: "second", result: true }]);
    assert.equal(D.tasks[0].title, "one");
  } finally {
    resolvers.forEach(resolve => resolve(true));
    await Promise.allSettled([first, second]);
    setUndoRestore(() => {});
  }
});

test("clearUndo cancels queued restorations but lets the running restoration finish (P2-AUD-002)", async () => {
  D.tasks.push({ id: "t1", title: "one" });
  pushUndo();
  D.tasks[0].title = "two";
  pushUndo();
  D.tasks[0].title = "current";
  const resolvers = [];
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  setUndoRestore(() => new Promise(resolve => resolvers.push(resolve)));
  const first = popUndo(), second = popUndo();
  try {
    await flush();
    assert.equal(resolvers.length, 1);
    clearUndo();
    resolvers[0](true);
    assert.equal(await first, true);
    assert.equal(await second, false);
    assert.equal(resolvers.length, 1);
    assert.equal(D.tasks[0].title, "two");
    assert.equal(undoDepth(), 0);
  } finally {
    resolvers.forEach(resolve => resolve(true));
    await Promise.allSettled([first, second]);
    setUndoRestore(() => {});
  }
});

test("a failed restoration cancels Undo calls queued behind it (P2-AUD-001/P2-AUD-002)", async () => {
  D.tasks.push({ id: "t1", title: "one" });
  pushUndo();
  D.tasks[0].title = "two";
  pushUndo();
  D.tasks[0].title = "current";
  const resolvers = [];
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  setUndoRestore(() => new Promise(resolve => resolvers.push(resolve)));
  const first = popUndo(), second = popUndo();
  try {
    await flush();
    assert.equal(resolvers.length, 1);
    resolvers[0](false);
    assert.equal(await first, false);
    assert.equal(await second, false);
    assert.equal(resolvers.length, 1);
    assert.equal(D.tasks[0].title, "two");
  } finally {
    resolvers.forEach(resolve => resolve(true));
    await Promise.allSettled([first, second]);
    setUndoRestore(() => {});
  }
});

test("a rejected restoration releases the Undo queue for later calls (P2-AUD-002)", async () => {
  D.tasks.push({ id: "t1", title: "one" });
  pushUndo(structuredClone(D));
  setUndoRestore(() => Promise.reject(new Error("restore failed")));
  try {
    await assert.rejects(popUndo(), /restore failed/);
    setUndoRestore(() => true);
    D.tasks[0].title = "two";
    pushUndo(structuredClone(D));
    D.tasks[0].title = "three";
    assert.equal(await popUndo(), true);
    assert.equal(D.tasks[0].title, "two");
  } finally { setUndoRestore(() => {}); }
});

test("collection undo patches restore only their target and remain isolated (AUD-020)", async () => {
  D.tasks.push({ id: "t1", title: "Before" });
  D.habits.push({ id: "h1", title: "Keep this habit" });
  const patch = snapshotCollection("tasks");
  assert.deepEqual(Object.keys(patch).sort(), ["key", "snapshot"]);
  D.tasks[0].title = "After";
  D.habits[0].title = "Newer unrelated change";
  assert.equal(patch.snapshot[0].title, "Before");
  pushUndo(patch);
  assert.equal(await popUndo(), true);
  assert.equal(D.tasks[0].title, "Before");
  assert.equal(D.habits[0].title, "Newer unrelated change");
  pushUndo({ key: "missing", snapshot: [] });
  assert.equal(await popUndo(), false);
  assert.throws(() => snapshotCollection("missing"), TypeError);
  pushUndo({ key: "tasks", snapshot: null });
  assert.equal(await popUndo(), false);
  assert.equal(Array.isArray(D.tasks), true);
});

test("object collection undo restores day overrides without replacing unrelated state (AUD-007)", async () => {
  const date = today();
  D.days[date] = "Focus";
  D.tasks.push({ id: "keep", title: "Unrelated" });
  const patch = snapshotCollection("days");
  D.days[date] = "Admin";
  D.tasks[0].title = "Newer unrelated change";
  pushUndo(patch);
  assert.equal(await popUndo(), true);
  assert.equal(D.days[date], "Focus");
  assert.equal(D.tasks[0].title, "Newer unrelated change");
  pushUndo({ key: "days", snapshot: [] });
  assert.equal(await popUndo(), false);
  assert.equal(Array.isArray(D.days), false);
  assert.equal(D.days[date], "Focus");
});

test("delete snapshots use leaf collections except for cascades, children, and saved filters (AUD-025)", async () => {
  D.notes.push({ id: "n1", title: "Note" });
  D.tasks.push({ id: "parent", title: "Parent" }, { id: "child", title: "Child", parentTask: "parent" }, { id: "leaf", title: "Leaf" });
  assert.equal(snapshotDelete("notes", "n1").key, "notes");
  assert.equal(snapshotDelete("tasks", "leaf").key, "tasks");
  const leafSnapshot = snapshotDelete("notes", "n1");
  deleteEntity("notes", "n1");
  D.tasks.find(task => task.id === "leaf").title = "Newer unrelated change";
  pushUndo(leafSnapshot);
  assert.equal(await popUndo(), true);
  assert.equal(D.notes[0].title, "Note");
  assert.equal(D.tasks.find(task => task.id === "leaf").title, "Newer unrelated change");
  for (const [type, id] of [["tasks", "parent"], ["people", "p1"], ["projects", "p1"], ["areas", "a1"], ["places", "l1"], ["groups", "g1"], ["relTypes", "rt1"], ["events", "e1"], ["routines", "r1"]]) {
    const snapshot = snapshotDelete(type, id);
    assert.equal(snapshot.key, "$full", type);
    assert.notStrictEqual(snapshot, D, type);
    assert.notStrictEqual(snapshot.snapshot, D, type);
  }
  D.settings.lv = { notes: { f: { status: ["n1"] } } };
  assert.equal(snapshotDelete("notes", "n1").key, "$full");
});

test("full delete undo restores ephemeral project and place task filters (AUD-025)", async () => {
  D.projects.push({ id: "p1", title: "Project", status: "Active" });
  D.places.push({ id: "l1", title: "Place" });
  setTaskFilt(["p:p1", "l:l1", "inbox"]);
  const projectSnapshot = snapshotDelete("projects", "p1");
  deleteEntity("projects", "p1");
  assert.deepEqual(taskFilt, ["l:l1", "inbox"]);
  pushUndo(projectSnapshot);
  assert.equal(await popUndo(), true);
  assert.deepEqual(taskFilt, ["p:p1", "l:l1", "inbox"]);
  assert.equal(D.projects[0].id, "p1");
  const placeSnapshot = snapshotDelete("places", "l1");
  deleteEntity("places", "l1");
  assert.deepEqual(taskFilt, ["p:p1", "inbox"]);
  pushUndo(placeSnapshot);
  assert.equal(await popUndo(), true);
  assert.deepEqual(taskFilt, ["p:p1", "l:l1", "inbox"]);
  assert.equal(D.places[0].id, "l1");
});

test("fresh defaults and the shared live-task predicate support indexed projects (AUD-016/AUD-019)", () => {
  const data = fresh({});
  assert.equal(data.settings.energy, "Any");
  assert.equal(data.settings.wakeMin, 3);
  D.projects.push({ id: "p1", status: "Parking lot" }, { id: "p1", status: "Active" });
  const task = { done: false, parked: false, dropped: false, project: "p1" };
  assert.equal(isLiveTask(task), false);
  assert.equal(isLiveTask(task, new Map([["p1", D.projects[1]]])), true);
  assert.equal(isLiveTask({ ...task, done: true }, new Map([["p1", D.projects[1]]])), false);
  assert.equal(isLiveTask({ ...task, parked: true }, new Map([["p1", D.projects[1]]])), false);
  assert.equal(isLiveTask({ ...task, dropped: true }, new Map([["p1", D.projects[1]]])), false);
});

test("note summaries and sorting tolerate missing or invalid timestamps (AUD-018)", () => {
  const note = { body: "Imported note", tags: [] };
  assert.equal(S.notes.su(note), "Unprocessed");
  note.created_at = "not-a-date";
  assert.equal(S.notes.su(note), "Unprocessed");
  assert.doesNotThrow(() => [note, { body: "Dated", created_at: "2026-01-01", pinned: "No" }].sort(S.notes.sort));
});

test("birthday caches invalidate after people edits and data replacement (AUD-019)", () => {
  D.people.push({ id: "p1", name: "Sam", birthday: "2000-01-02" });
  assert.equal(eventsOn("2026-01-02").length, 1);
  D.people[0].birthday = "2000-01-03";
  invalidateGraph();
  assert.equal(eventsOn("2026-01-02").length, 0);
  assert.equal(eventsOn("2026-01-03").length, 1);
  setD(fresh({ people: [{ id: "p2", name: "Alex", birthday: "2000-01-04" }] }));
  assert.equal(eventsOn("2026-01-03").length, 0);
  assert.equal(eventsOn("2026-01-04").length, 1);
});

test("indexed relationship closure matches the reference algorithm and explicit precedence (AUD-019)", () => {
  D.relTypes.push(
    { id: "parent", mode: "Directed", inverse: "child" },
    { id: "child", mode: "Directed", inverse: "parent" },
    { id: "grandparent", mode: "Directed", inverse: "grandchild" },
    { id: "grandchild", mode: "Directed", inverse: "grandparent" },
  );
  D.relRules.push({ a: "parent", b: "parent", c: "grandparent" });
  D.rels.push(
    { a: "a", b: "b", type: "parent" },
    { a: "b", b: "c", type: "parent" },
    { a: "c", b: "d", type: "parent" },
    { a: "a", b: "c", type: "child" },
  );
  const reference = () => {
    const E = {}, ex = new Set();
    const inv = id => { const t = D.relTypes.find(x => x.id === id); return t && t.mode === "Directed" && t.inverse ? t.inverse : id; };
    const put = (a, b, t, s) => { E[a + "|" + b] = { a, b, t, s }; };
    D.rels.filter(r => !r.grp).forEach(r => {
      ex.add(r.a + "|" + r.b); ex.add(r.b + "|" + r.a);
      if (r.type) { put(r.a, r.b, r.type, "you"); put(r.b, r.a, inv(r.type), "you"); }
    });
    for (let n = 0; n < 3; n++) {
      let changed = 0; const L = Object.values(E);
      D.relRules.forEach(u => L.forEach(x => {
        if (x.t !== u.a) return;
        L.forEach(y => {
          if (y.t !== u.b || y.a !== x.b || x.a === y.b) return;
          const k = x.a + "|" + y.b;
          if (ex.has(k) || E[k]) return;
          put(x.a, y.b, u.c, "inherited"); put(y.b, x.a, inv(u.c), "inherited"); changed++;
        });
      }));
      if (!changed) break;
    }
    return E;
  };
  const expected = reference();
  assert.deepEqual(graph(), expected);
  assert.equal(graph()["b|d"].t, "grandparent");
  assert.equal(graph()["b|d"].s, "inherited");
  assert.equal(graph()["d|b"].t, "grandchild");
  assert.equal(graph()["a|c"].t, "child");
  assert.equal(graph()["a|c"].s, "you");
});

test("eventsForDates indexes recurring events and birthdays across a range (AUD-023)", () => {
  D.events.push({ id: "e1", title: "Weekly", date: "2026-01-01", repeat: "Weekly" });
  D.people.push({ id: "p1", name: "Sam", birthday: "1990-01-03" });
  const dates = ["2026-01-01", "2026-01-03", "2026-01-08"];
  const indexed = eventsForDates(dates);
  assert.ok(indexed["2026-01-01"].some(e => e.id === "e1"));
  assert.ok(indexed["2026-01-08"].some(e => e.id === "e1"));
  assert.ok(!indexed["2026-01-03"].some(e => e.id === "e1"));
  assert.ok(indexed["2026-01-03"].some(e => e.id === "p1" && e._t === "people"));
});

test("event range prefilters match the reference algorithm at multi-day boundaries (AUD-024)", () => {
  D.events.push(
    { id: "single", title: "Single", date: "2026-01-03", edate: "2026-01-05", repeat: "None" },
    { id: "tail", title: "Repeat tail", date: "2026-01-01", edate: "2026-01-03", repeat: "Daily", until: "2026-01-02" },
    { id: "future", title: "Future", date: "2026-02-01", repeat: "Daily" },
    { id: "unknown", title: "Unknown", date: "2026-01-02", repeat: "Sometimes" },
    { id: "parked", title: "Parked", date: "2026-01-02", repeat: "None", parked: true },
  );
  const dates = ["2026-01-04", "2026-01-01", "2026-01-03", "2026-01-03", "2026-01-05"];
  const reference = Object.fromEntries(dates.map(date => [date, []]));
  D.events.filter(event => !event.parked).forEach(event => dates.forEach(date => {
    if (occurs(event, date)) reference[date].push(event.id);
  }));
  const actual = eventsForDates(dates);
  for (const date of new Set(dates)) {
    assert.deepEqual(actual[date].map(event => event.id).sort(), reference[date].sort(), date);
  }
  assert.deepEqual(actual["2026-01-04"].map(event => event.id).sort(), ["single", "tail"]);
  assert.deepEqual(actual["2026-01-05"].map(event => event.id), ["single"]);
});

test("event range optimization preserves impossible-date reference behavior (Phase 4 audit)", () => {
  D.events.push({ id: "invalid", title: "Invalid", date: "2026-02-30", edate: "2026-03-02", repeat: "None" });
  const dates = ["2026-02-28", "2026-03-01", "2026-03-02"];
  const reference = Object.fromEntries(dates.map(date => [date, []]));
  D.events.forEach(event => dates.forEach(date => {
    if (occurs(event, date)) reference[date].push(event.id);
  }));
  const actual = eventsForDates(dates);
  for (const date of dates) assert.deepEqual(actual[date].map(event => event.id), reference[date], date);
  assert.deepEqual(actual["2026-03-01"], []);
});

test("event range cache is reused and invalidated for event and people changes (AUD-024)", () => {
  D.events.push({ id: "e1", title: "Event", date: "2026-01-01", repeat: "None" });
  D.people.push({ id: "p1", name: "Sam", birthday: "1990-01-02" });
  const dates = ["2026-01-01", "2026-01-02"];
  const first = eventsForDates(dates);
  assert.strictEqual(eventsForDates([...dates]), first);
  assert.strictEqual(eventsOn("2026-01-01"), eventsForDates(["2026-01-01"])["2026-01-01"]);
  D.events[0].date = "2026-01-03";
  invalidateGraph();
  const afterEvent = eventsForDates(dates);
  assert.notStrictEqual(afterEvent, first);
  assert.equal(afterEvent["2026-01-01"].some(event => event.id === "e1"), false);
  D.people[0].birthday = "1990-01-01";
  const beforePeopleInvalidation = eventsForDates(dates);
  invalidateGraph();
  const afterPeople = eventsForDates(dates);
  assert.notStrictEqual(afterPeople, beforePeopleInvalidation);
  assert.equal(afterPeople["2026-01-01"].some(event => event.id === "p1" && event._t === "people"), true);
  assert.equal(afterPeople["2026-01-02"].some(event => event.id === "p1" && event._t === "people"), false);
});

test("event merges invalidate cached date membership (AUD-024)", () => {
  D.events.push({ id: "e1", title: "Event", date: "2026-01-01", repeat: "None", updated_at: "2026-01-01T00:00:00.000Z" });
  const dates = ["2026-01-01", "2026-01-02"];
  const first = eventsForDates(dates);
  mergeData(D, fresh({ events: [{ id: "e1", title: "Event", date: "2026-01-02", repeat: "None", updated_at: "2999-01-01T00:00:00.000Z" }] }));
  const second = eventsForDates(dates);
  assert.notStrictEqual(second, first);
  assert.equal(second["2026-01-01"].length, 0);
  assert.deepEqual(second["2026-01-02"].map(event => event.id), ["e1"]);
});

test("tag cache is reused and invalidated by graph changes and data replacement (AUD-025)", () => {
  D.tasks.push({ id: "t1", tags: ["beta", "alpha"] });
  const first = allTags();
  assert.strictEqual(allTags(), first);
  assert.deepEqual(first, ["alpha", "beta"]);
  D.tasks[0].tags.push("gamma");
  assert.strictEqual(allTags(), first);
  invalidateGraph();
  const second = allTags();
  assert.notStrictEqual(second, first);
  assert.deepEqual(second, ["alpha", "beta", "gamma"]);
  setD(fresh({ notes: [{ id: "n1", tags: ["delta"] }] }));
  const third = allTags();
  assert.notStrictEqual(third, second);
  assert.deepEqual(third, ["delta"]);
});

test("sessionVolume calculates sets times reps times weight (AUD-026)", () => {
  const session = [{ n: "Squat", sets: [{ r: 5, w: 100 }, { r: 3, w: 120 }] }];
  assert.equal(sessionVolume(session), 860);
  assert.equal(sessionVolume([{ n: "Blank", sets: [{ r: "", w: "" }] }]), 0);
});

test("workout set cache is reused until invalidated (AUD-023)", () => {
  D.workouts.push({ id: "w1", date: "2026-01-01", session: [{ n: "Squat", sets: [{ r: 5, w: 100 }] }] });
  const first = allSets();
  assert.equal(allSets(), first);
  D.workouts[0].session[0].sets[0].w = 120;
  invalidateSets();
  assert.notEqual(allSets(), first);
  assert.equal(allSets()[0].w, 120);
});

test("taskProjectsOn projects recurring tasks without mutating them (AUD-029)", () => {
  const task = { id: "t1", due: "2026-01-01", repeat: "Weekly" };
  assert.equal(taskProjectsOn(task, "2026-01-01"), true);
  assert.equal(taskProjectsOn(task, "2026-01-08"), true);
  assert.equal(taskProjectsOn(task, "2026-01-09"), false);
  assert.equal(taskProjectsOn({ ...task, repeat: "None" }, "2026-01-08"), false);
  assert.equal(task.due, "2026-01-01");
});

test("habitScheduledOn respects weekly/monthly days and rest days (AUD-029)", () => {
  const weekly = { freq: "Weekly", days: [1, 3] };
  assert.equal(habitScheduledOn(weekly, "2026-01-05"), true);
  assert.equal(habitScheduledOn(weekly, "2026-01-07"), true);
  assert.equal(habitScheduledOn(weekly, "2026-01-06"), false);
  assert.equal(habitScheduledOn({ ...weekly, rest: ["2026-01-05"] }, "2026-01-05"), false);
  const monthly = { freq: "Monthly", mdays: "1, 15" };
  assert.equal(habitScheduledOn(monthly, "2026-01-15"), true);
  assert.equal(habitScheduledOn(monthly, "2026-01-16"), false);
});

test("recipeChecklist scales quantities and preserves freeform amounts (AUD-031)", () => {
  const recipe = { ingr: [{ t: "Flour", q: 2, u: "kg" }, { t: "Salt", q: "to taste", u: "" }] };
  assert.equal(scaleQuantity(2, 1.5), "3");
  assert.deepEqual(recipeChecklist(recipe, 1.5), [
    { done: false, t: "3 kg Flour" },
    { done: false, t: "to taste Salt" },
  ]);
});

test("Quick Capture strips tags without creating empty Task or Event titles (AUD-008/AUD-018)", () => {
  const parse = value => {
    const { title, tags } = parseQuickInput(value);
    return { title, tags };
  };
  assert.deepEqual(parse("Buy milk #groceries #weekend"), { title: "Buy milk", tags: ["groceries", "weekend"] });
  assert.deepEqual(parse("Buy #milk now"), { title: "Buy now", tags: ["milk"] });
  assert.deepEqual(parse("Préparer #café_2"), { title: "Préparer", tags: ["café_2"] });
  assert.deepEqual(parse("#groceries"), { title: "", tags: ["groceries"] });
  assert.deepEqual(parse("#one #two"), { title: "", tags: ["one", "two"] });
  assert.deepEqual(parse("Task#tag"), { title: "Task#tag", tags: [] });
});

test("Event tags are editable and shared with the tag picker (AUD-008)", () => {
  assert.ok(S.events.f.some(f => f.k === "tags" && f.t === "tags"));
  D.tasks.push({ id: "t1", tags: ["shared"] });
  D.events.push({ id: "e1", tags: ["event", "shared"] });
  D.projects.push({ id: "p1", tags: ["project"] });
  D.notes.push({ id: "n1", tags: ["note"] });
  assert.deepEqual(allTags(), ["event", "note", "project", "shared"]);
});

test("parked events are hidden from queries, day types, and iCalendar (AUD-017)", () => {
  const date = "2026-01-05";
  D.events.push(
    { id: "active", title: "Active", date, kind: "Event", repeat: "None" },
    { id: "parked", title: "Parked vacation", date, kind: "Vacation", repeat: "Daily", parked: true },
  );
  assert.deepEqual(eventsOn(date).map(e => e.id), ["active"]);
  assert.deepEqual(eventsForDates([date])[date].map(e => e.id), ["active"]);
  assert.equal(dayType(date).t, "Work day");
  assert.equal(dayType(date, [D.events[1]]).t, "Work day");
  const lines = buildICSLines();
  assert.ok(lines.includes("UID:active@perkylater"));
  assert.ok(!lines.includes("UID:parked@perkylater"));
  D.events.push({ id: "vacation", title: "Vacation", date: "2026-01-06", kind: "Vacation", repeat: "None" });
  assert.equal(dayType("2026-01-06").t, "Day off");
});

test("routine deletion clears historical workout references (AUD-010)", () => {
  D.routines.push({ id: "r1", title: "Routine", ex: [] });
  D.workouts.push({ id: "w1", routine: "r1", exercise: "Historical", session: [] });
  assert.equal(deleteEntity("routines", "r1"), true);
  assert.equal(D.routines.length, 0);
  assert.equal(D.workouts[0].routine, "");
  assert.equal(D.workouts[0].exercise, "Historical");
});

test("deleteEntity completes people and group cascades with timestamps (AUD-011)", () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.people.push(
    { id: "p1", groups: ["g1"], updated_at: old },
    { id: "p2", groups: ["g1"], updated_at: old },
  );
  D.groups.push({ id: "g1" });
  D.areas.push({ id: "a1", people: ["p1", "me"], updated_at: old });
  D.projects.push({ id: "pr1", people: ["p1"], groups: ["g1"], updated_at: old });
  D.tasks.push({ id: "t1", people: ["p1"], updated_at: old });
  D.events.push({ id: "e1", people: ["p1"], updated_at: old });
  D.routines.push({ id: "r1", updated_at: old });
  D.rels.push({ id: "r1", a: "p1", b: "me" }, { id: "r2", a: "p2", b: "me" });
  deleteEntity("people", "p1");
  assert.deepEqual(D.people.map(p => p.id), ["p2"]);
  assert.deepEqual(D.rels.map(r => r.id), ["r2"]);
  assert.deepEqual(D.areas[0].people, ["me"]);
  assert.deepEqual(D.projects[0].people, []);
  assert.deepEqual(D.tasks[0].people, []);
  assert.deepEqual(D.events[0].people, []);
  for (const record of [D.areas[0], D.projects[0], D.tasks[0], D.events[0]]) {
    assert.notEqual(record.updated_at, old);
  }
  assert.equal(D.routines[0].updated_at, old);
  deleteEntity("groups", "g1");
  assert.deepEqual(D.people[0].groups, []);
  assert.deepEqual(D.projects[0].groups, []);
  assert.notEqual(D.people[0].updated_at, old);
  assert.notEqual(D.projects[0].updated_at, old);
});

test("deleteEntity prunes task and saved filters and only stamps modified parents (AUD-011)", () => {
  const old = "2000-01-01T00:00:00.000Z";
  D.projects.push({ id: "p1" });
  D.places.push({ id: "l1" });
  D.tasks.push(
    { id: "t1", project: "p1", places: ["l1", "l2"], updated_at: old },
    { id: "t2", places: ["l2"], updated_at: old },
  );
  D.events.push({ id: "e1", place: "l1", updated_at: old });
  setTaskFilt(["p:p1", "l:l1", "inbox"]);
  D.settings.lv = {
    tasks: { f: { project: ["p1", "p2"], places: ["l1", "l2"], status: "Active" } },
    events: { f: { place: "l1" } },
    projects: { f: { status: ["Active"] } },
  };
  deleteEntity("projects", "p1");
  assert.deepEqual(taskFilt, ["l:l1", "inbox"]);
  assert.equal(D.tasks[0].project, "");
  assert.notEqual(D.tasks[0].updated_at, old);
  assert.equal(D.tasks[1].updated_at, old);
  assert.deepEqual(D.settings.lv.tasks.f.project, ["p2"]);
  deleteEntity("places", "l1");
  assert.deepEqual(taskFilt, ["inbox"]);
  assert.deepEqual(D.tasks[0].places, ["l2"]);
  assert.deepEqual(D.tasks[1].places, ["l2"]);
  assert.equal(D.tasks[1].updated_at, old);
  assert.equal(D.events[0].place, "");
  assert.notEqual(D.events[0].updated_at, old);
  assert.deepEqual(D.settings.lv.tasks.f.places, ["l2"]);
  assert.equal(D.settings.lv.events.f.place, "");
  assert.equal(D.settings.lv.tasks.f.status, "Active");
  assert.deepEqual(D.settings.lv.projects.f.status, ["Active"]);
});

test("ACT Canberra Day is the second Monday in March (AUD-012)", () => {
  D.settings.holidayRegion = "ACT";
  const holidays = pubHol(2026);
  assert.equal(holidays["2026-03-09"], "Canberra Day");
  assert.equal(holidays["2026-03-02"], undefined);
});

test("Feb 29 birthdays map correctly in non-leap and leap years (AUD-012)", () => {
  D.people.push({ id: "leap", name: "Leap", birthday: "2000-02-29" });
  const hasBirthday = date => eventsOn(date).some(e => e.id === "leap");
  assert.equal(hasBirthday("2026-02-28"), true);
  assert.equal(hasBirthday("2026-03-01"), false);
  assert.equal(hasBirthday("2028-02-28"), false);
  assert.equal(hasBirthday("2028-02-29"), true);
  assert.equal(hasBirthday("2100-02-28"), true);
  assert.equal(hasBirthday("2000-02-29"), true);
  const indexed = eventsForDates(["2026-02-28", "2026-03-01", "2028-02-28", "2028-02-29"]);
  assert.equal(indexed["2026-02-28"].some(e => e.id === "leap"), true);
  assert.equal(indexed["2026-03-01"].some(e => e.id === "leap"), false);
  assert.equal(indexed["2028-02-28"].some(e => e.id === "leap"), false);
  assert.equal(indexed["2028-02-29"].some(e => e.id === "leap"), true);
});

test("Feb 29 age and birthday announcements agree on Feb 28 in non-leap years", context => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 1, 28, 12) });
  const person = { id: "leap-age", name: "Leap", birthday: "2000-02-29", byk: "Known", groups: [], contacts: [] };
  D.people.push(person);
  assert.equal(eventsOn("2026-02-28").find(event => event.id === person.id)?.sub, "Turns 26");
  assert.ok(S.people.su(person).includes("(age 26)"));
});

test("timed multi-day iCalendar ends use the DTSTART value type (AUD-012)", () => {
  D.events.push(
    { id: "long", title: "Conference", date: "2026-03-01", edate: "2026-03-03", time: "09:00", repeat: "None" },
    { id: "short", title: "Short", date: "2026-03-01", time: "09:00", etime: "10:30", repeat: "None" },
  );
  const lines = buildICSLines();
  assert.ok(lines.includes("DTSTART:20260301T090000"));
  assert.ok(lines.includes("DTEND:20260303T235900"));
  assert.ok(lines.includes("DTEND:20260301T103000"));
  assert.ok(!lines.includes("DTEND;VALUE=DATE:20260303"));
});

test("iCalendar folding preserves UTF-8 content and 75-octet physical lines (AUD-012)", () => {
  const title = "🎉".repeat(30) + " " + "X".repeat(120), notes = "N".repeat(160);
  D.events.push({ id: "fold", title, notes, date: "2026-01-01", repeat: "None" });
  const physical = buildICSLines().join("\r\n").split("\r\n");
  for (const line of physical) {
    assert.ok(new TextEncoder().encode(line).length <= 75, `${new TextEncoder().encode(line).length}: ${line}`);
  }
  assert.ok(physical.some(line => line.startsWith(" ")));
  const unfolded = physical.join("\r\n").replace(/\r\n /g, "");
  assert.ok(unfolded.includes("SUMMARY:" + title));
  assert.ok(unfolded.includes("DESCRIPTION:" + notes));
});

test("standalone strength workouts contribute sets and personal bests (AUD-014)", () => {
  D.workouts.push(
    { id: "w1", exercise: "Squat", sets: 3, reps: 5, weight: 100, date: "2026-01-01" },
    { id: "w2", exercise: "Squat", reps: 5, weight: 80, date: "2026-01-02" },
    { id: "w3", exercise: "Squat", sets: 2.9, reps: 3, weight: 60, date: "2026-01-03" },
    { id: "w4", exercise: "Squat", sets: 2, reps: 5, weight: 0, date: "2026-01-04" },
  );
  const sets = allSets();
  assert.equal(sets.length, 6);
  assert.equal(sets.filter(s => s.d === "2026-01-03").length, 2);
  assert.deepEqual(exNames(), ["Squat"]);
  assert.equal(prsOf("Squat")[5].w, 100);
  assert.equal(lastSets("Squat").length, 2);
  assert.equal(lastSets("Squat")[0].r, 3);
  D.workouts[0].weight = 120;
  invalidateSets();
  assert.equal(prsOf("Squat")[5].w, 120);
});

test("non-finite legacy routine counts use one safe set in forms history and trends (final audit)", () => {
  for (const value of [1e309, "Infinity"]) {
    const exercise = { n: "Squat", s: value, r: 5, w: 20 };
    D.routines = [{ id: "r1", title: "Routine", ex: [exercise], log: [] }];
    invalidateSets();
    const form = buildWorkoutForm(null, D.routines[0]);
    assert.equal(form.model[0].sets.length, 1);
    assert.deepEqual(form.model[0].sets[0], { r: 5, w: 20 });

    D.routines[0].log = [{ d: "2026-01-01", ex: [exercise] }];
    invalidateSets();
    assert.equal(allSets().length, 1);
    assert.equal(allSets()[0].r, 5);
    assert.equal(allSets()[0].w, 20);
    assert.doesNotMatch(exerciseTrends("Squat"), /NaN|Infinity/);
  }
});

test("parseQuickInput extracts tags, priority, dates, and fuzzy active projects (AUD-025)", () => {
  const projects = [
    { id: "p1", title: "Home Renovation", status: "Active" },
    { id: "p2", title: "Home Admin", status: "Parking lot" },
    { id: "p3", title: "Homework", status: "Active" },
  ];
  const parsed = parseQuickInput("  Plan #Home #home #Urgent !essential @tomorrow +HomeRenovation  ", projects, "2026-01-05");
  assert.equal(parsed.title, "Plan");
  assert.deepEqual(parsed.tags, ["Home", "Urgent"]);
  assert.equal(parsed.priority, "Essential");
  assert.equal(parsed.date, "2026-01-06");
  assert.equal(parsed.project, "p1");
  assert.equal(parsed.projectTitle, "Home Renovation");
  const numeric = parseQuickInput("Task !4 @mon", projects, "2026-01-05");
  assert.equal(numeric.priority, "Misc");
  assert.equal(numeric.date, "2026-01-05");
  assert.equal(parseQuickInput("Task @sun", projects, "2026-01-05").date, "2026-01-11");
  assert.equal(parseQuickInput("Task @2024-02-29", projects, "2026-01-05").date, "2024-02-29");
});

test("parseQuickInput preserves invalid, unmatched, and disallowed tokens (AUD-025)", () => {
  const projects = [{ id: "p1", title: "Home", status: "Active" }, { id: "p2", title: "Inactive", status: "Archived" }];
  const invalid = parseQuickInput("Task !urgent @2026-02-30 +Missing +Inactive #ok", projects, "2026-01-05");
  assert.equal(invalid.title, "Task !urgent @2026-02-30 +Missing +Inactive");
  assert.deepEqual(invalid.tags, ["ok"]);
  assert.equal(invalid.priority, "");
  assert.equal(invalid.date, "");
  assert.equal(invalid.project, "");
  const event = parseQuickInput("Party !important @fri +Home #fun", projects, "2026-01-05", { tokens: ["tags", "date"] });
  assert.equal(event.title, "Party !important +Home");
  assert.equal(event.date, "2026-01-09");
  assert.deepEqual(event.tags, ["fun"]);
  assert.equal(event.priority, "");
  assert.equal(event.project, "");
  assert.equal(parseQuickInput("___ +___", projects, "2026-01-05").project, "");
});

test("parseQuickInput preserves prototype-named and unknown date tokens (final audit)", () => {
  for (const token of ["constructor", "__proto__", "toString", "hasOwnProperty", "unknown"]) {
    const value = `Task @${token}`;
    const parsed = parseQuickInput(value, [], "2026-01-05");
    assert.equal(parsed.title, value, token);
    assert.equal(parsed.date, "", token);
  }
  assert.equal(parseQuickInput("Task @mon", [], "2026-01-05").date, "2026-01-05");
});

test("parseQuickInput supports quoted projects and Event-only times (AUD-026)", () => {
  const projects = [{ id: "p1", title: "Home Renovation", status: "Active" }];
  const options = { tokens: ["tags", "date", "time"] };
  const quoted = parseQuickInput('Plan +"Home Renovation" #home', projects, "2026-01-05");
  assert.equal(quoted.title, "Plan");
  assert.equal(quoted.project, "p1");
  assert.equal(quoted.projectTitle, "Home Renovation");
  const event = parseQuickInput("Party @tomorrow 14:30 #fun", projects, "2026-01-05", options);
  assert.equal(event.title, "Party");
  assert.equal(event.date, "2026-01-06");
  assert.equal(event.time, "14:30");
  assert.deepEqual(event.tags, ["fun"]);
  const atTime = parseQuickInput("Party @09:05", projects, "2026-01-05", options);
  assert.equal(atTime.title, "Party");
  assert.equal(atTime.date, "");
  assert.equal(atTime.time, "09:05");
  const task = parseQuickInput("Task 14:30 @14:30", projects, "2026-01-05");
  assert.equal(task.title, "Task 14:30 @14:30");
  assert.equal(task.time, "");
  for (const value of ["Party 25:00", "Party 12:60", "Party 12:30:45", "Party @25:00"]) {
    const invalid = parseQuickInput(value, projects, "2026-01-05", options);
    assert.equal(invalid.title, value);
    assert.equal(invalid.time, "");
  }
  assert.equal(parseQuickInput('Plan +"Missing Project"', projects, "2026-01-05").title, 'Plan +"Missing Project"');
  assert.equal(parseQuickInput('Plan +"Home Renovation', projects, "2026-01-05").title, 'Plan +"Home Renovation');
});

test("selective exporters escape content and handle empty inputs (AUD-026)", () => {
  const csv = fitnessCSV([{ d: "2026-01-01", n: "Bench, \"Deep\"", r: 5, w: 100 }, { d: "2026-01-02", n: "Squat", r: 3, w: 50 }]);
  assert.ok(csv.startsWith("date,exercise,reps,weight_kg,volume_kg\r\n"));
  assert.ok(csv.includes("2026-01-01,\"Bench, \"\"Deep\"\"\",5,100,500\r\n"));
  assert.ok(csv.includes("2026-01-02,Squat,3,50,150\r\n"));
  assert.equal(fitnessCSV([]), "date,exercise,reps,weight_kg,volume_kg\r\n");
  const markdown = recipesMarkdown([{
    title: "Rice bowl", mealType: "Dinner", serves: 2, prepTime: 5, cookTime: 20,
    source: "https://example.test/receipe", ingr: [{ q: 0, u: "cups", t: "Rice" }], method: "Rinse\nSimmer",
  }]);
  assert.ok(markdown.startsWith("# Rice bowl\n\nDinner · Serves 2 · Prep 5 min · Cook 20 min"));
  assert.ok(markdown.includes("Source: https://example.test/receipe"));
  assert.ok(markdown.includes("- 0 cups Rice"));
  assert.ok(markdown.includes("Rinse\nSimmer"));
  assert.equal(recipesMarkdown([]), "");
  const mixedIngredients = recipesMarkdown([{ title: "Mixed", ingr: [{}, { q: " ", u: null, t: "" }, { q: 1, u: "cup", t: " Rice " }], method: "Mix" }]);
  assert.ok(mixedIngredients.includes("- 1 cup Rice"));
  assert.ok(!mixedIngredients.includes("- \n"));
  assert.ok(recipesMarkdown([{ title: "Empty", ingr: [{}, { q: "", u: "", t: "" }] }]).includes("- No ingredients listed"));
  assert.equal(tasksMarkdown([{ title: "Done   task", done: true, due: "2026-01-02" }, { title: "Open\ntask", done: false }]), "- [x] Done task (due 2026-01-02)\n- [ ] Open task\n");
  assert.equal(tasksMarkdown([{ title: "   " }, { title: null }, {}]), "- [ ] Untitled task\n- [ ] Untitled task\n- [ ] Untitled task\n");
  assert.equal(tasksMarkdown([]), "");
});

test("Fitness CSV neutralizes spreadsheet formulas without changing numeric cells (final audit)", () => {
  const csv = fitnessCSV([
    { d: "2026-01-01", n: "=1+1", r: 5, w: 100 },
    { d: "2026-01-02", n: "  +1+1", r: 3, w: 50 },
    { d: "2026-01-03", n: "@SUM(A1:A2)", r: 2, w: 25 },
    { d: "2026-01-04", n: "\t=1+1", r: 1, w: 10 },
    { d: "2026-01-05", n: "Safe", r: -5, w: -100 },
  ]);
  assert.ok(csv.includes("2026-01-01,'=1+1,5,100,500\r\n"));
  assert.ok(csv.includes("2026-01-02,'  +1+1,3,50,150\r\n"));
  assert.ok(csv.includes("2026-01-03,'@SUM(A1:A2),2,25,50\r\n"));
  assert.ok(csv.includes("2026-01-04,'\t=1+1,1,10,10\r\n"));
  assert.ok(csv.includes("2026-01-05,Safe,-5,-100,500\r\n"));
});

test("toast timing has no legacy undo===2 branch (AUD-018)", () => {
  const source = readFileSync(new URL("../js/toast.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /undo\s*===\s*2/);
  assert.match(source, /\(undo \|\| custom \|\| warn\)\s*\?\s*5000\s*:\s*2700/);
});

test("contact cleaning preserves display-independent dial, email, and map action rules", () => {
  assert.equal(cleanPhoneForDial(" +61 (400) 000-000 "), "+61400000000");
  assert.equal(cleanPhoneForDial("(02) 1234.5678"), "0212345678");
  assert.equal(cleanPhoneForDial("javascript:alert(1)"), "");
  assert.equal(cleanPhoneForDial(" java script:alert(1)"), "");
  assert.equal(cleanEmailForMailto(" person @example.com "), "person@example.com");
  assert.equal(cleanEmailForMailto("mailto:user@example.com"), "");
  assert.equal(cleanEmailForMailto("java script:alert(1)"), "");
  assert.equal(cleanAddressForMaps("  1 Main St  "), "1 Main St");
  assert.equal(cleanAddressForMaps(null), "");
});

test("people and places use contact arrays and summarize the first relevant method", () => {
  assert.equal(SCHEMA_VERSION, 4);
  assert.deepEqual(S.people.init().contacts, []);
  assert.deepEqual(S.places.init().contacts, []);
  for (const schema of [S.people, S.places]) {
    assert.equal(schema.f.filter(f => f.k === "contacts" && f.t === "contacts").length, 1);
    for (const legacy of ["phone", "email", "address"]) assert.equal(schema.f.some(f => f.k === legacy), false);
  }
  const person = {
    id: "p1", name: "Person", groups: [], company: "Acme", phone: "legacy",
    contacts: [
      { id: "c1", kind: "email", label: "Work", value: "person@example.com" },
      { id: "c0", kind: "phone", label: "Blank", value: " \n" },
      { id: "c2", kind: "phone", label: "Personal", value: "+61 400 000 000" },
      { id: "c3", kind: "phone", label: "Mobile", value: "+61 499 999 999" },
    ],
  };
  const personSummary = S.people.su(person);
  assert.ok(personSummary.includes("Acme"));
  assert.ok(personSummary.includes("+61 400 000 000"));
  assert.ok(!personSummary.includes("+61 499 999 999"));
  assert.ok(!personSummary.includes("legacy"));
  const placeSummary = S.places.su({
    category: "Work", suburb: "Canberra", address: "legacy",
    contacts: [
      { id: "c0", kind: "address", label: "Blank", value: "\t" },
      { id: "c4", kind: "address", label: "Office", value: "1 First St" },
      { id: "c5", kind: "address", label: "Warehouse", value: "2 Second St" },
    ],
  });
  assert.ok(placeSummary.includes("1 First St"));
  assert.ok(placeSummary.includes("Canberra"));
  assert.ok(!placeSummary.includes("2 Second St"));
  assert.ok(!placeSummary.includes("legacy"));
});

test("people quotes are optional schema-v4 data with an initialized empty array", () => {
  assert.equal(SCHEMA_VERSION, 4);
  assert.deepEqual(S.people.init().quotes, []);
  assert.equal(S.people.f.filter(field => field.k === "quotes" && field.t === "quotes" && field.l === "Memorable quotes").length, 1);
  assert.equal(S.places.f.some(field => field.k === "quotes"), false);
});

test("relationship names stay neutral without discarding legacy data (AUD-003)", () => {
  D.relTypes = [{
    id: "sibling", name: "Sibling", fn: "Sister", mn: "Brother",
    inverse: "sibling", mode: "Mutual", desc: "Shares both parents.",
  }];
  assert.equal(S.relTypes.f.some(field => field.k === "fn" || field.k === "mn"), false);
  for (const person of [{ sex: "Female" }, { sex: "Male" }, { sex: "" }, {}, null, undefined]) {
    assert.equal(rname("sibling", person), "Sibling");
  }
  assert.equal(rname("unknown", { sex: "Female" }), "unknown");
  assert.equal(S.people.f.some(field => field.k === "sex"), false);

  const person = { id: "p1", name: "Person", sex: "Female", groups: [], contacts: [] };
  D.people.push({ id: "me", name: "Me", me: true, groups: [] }, person);
  D.rels.push({ id: "r1", a: "p1", b: "me", type: "sibling" });
  invalidateGraph();
  const summary = S.people.su(person);
  assert.ok(summary.includes("Sibling"));
  assert.ok(!summary.includes("Sister"));
  assert.ok(!summary.includes("Brother"));
  assert.equal(person.sex, "Female");
});

test("APP_VERSION follows semantic versioning (MAJOR.MINOR.PATCH)", () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
});
