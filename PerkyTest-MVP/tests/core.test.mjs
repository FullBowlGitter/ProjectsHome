import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  D, setD, fresh, today, add, diffDays, ymd, pd, weekStart,
  starts, occurs, eventsOn, eventsForDates, nextDue, taskProjectsOn, habFreq, habStreak, habDue, habitScheduledOn, isDaily, onHome,
  pubHol, dayType, graph, invalidateGraph, mergeData, buildICSLines, parseQuickCapture, allTags, S, APP_VERSION,
  normStore, pickStoreEntry, deleteEntity, cnt, normPrio,
  UNDO_STACK, pushUndo, popUndo, clearUndo,
  allSets, invalidateSets, sessionVolume, scaleQuantity, recipeChecklist,
} from "../js/core.js";

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  invalidateGraph();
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
  const yearly = { date: "2020-06-15", repeat: "Yearly" };
  assert.equal(starts(yearly, "2026-06-15"), true);
  assert.equal(starts(yearly, "2026-06-16"), false);
});

test("nextDue returns first occurrence after today", () => {
  const t = today();
  assert.equal(nextDue(t, "Daily"), add(t, 1));
  assert.equal(nextDue(add(t, -3), "Weekly"), add(t, 4));
  const next = nextDue(add(t, -40), "Monthly");
  assert.ok(next > t);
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

test("buildICSLines exports events and birthdays", () => {
  D.events.push({ id: "e1", title: "Meet", date: "2026-03-01", time: "10:00", repeat: "None" });
  D.people.push({ id: "p1", name: "Sam", birthday: "1990-05-20" });
  const lines = buildICSLines();
  assert.ok(lines.includes("BEGIN:VCALENDAR"));
  assert.ok(lines.includes("END:VCALENDAR"));
  assert.ok(lines.some(l => l.startsWith("DTSTART:20260301T100000")));
  assert.ok(lines.some(l => l.includes("UID:birthday-p1@perkylate")));
  assert.ok(lines.some(l => l.includes("RRULE:FREQ=YEARLY")));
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

test("deleteEntity relTypes cascades to rels, rules and inverses", () => {
  D.relTypes.push({ id: "rt1", name: "Type", inverse: "rt2" }, { id: "rt2", name: "Other", inverse: "rt1" });
  D.rels.push({ id: "r1", a: "me", b: "p1", type: "rt1" }, { id: "r2", a: "me", b: "p2", type: "rt2" });
  D.relRules.push({ id: "rule1", a: "rt1", b: "rt2", c: "rt1" });
  deleteEntity("relTypes", "rt1");
  assert.equal(D.rels.length, 1);
  assert.equal(D.rels[0].type, "rt2");
  assert.equal(D.relRules.length, 0);
  assert.equal(D.relTypes.find(t => t.id === "rt2").inverse, "");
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

test("undo restores structured snapshots and keeps ten entries (AUD-025)", () => {
  D.tasks.push({ id: "t1", title: "Before" });
  pushUndo();
  D.tasks[0].title = "After";
  assert.equal(popUndo(), true);
  assert.equal(D.tasks[0].title, "Before");
  for (let i = 0; i < 12; i++) pushUndo();
  assert.equal(UNDO_STACK.length, 10);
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

test("Quick Capture strips tags without creating empty Task or Event titles (AUD-008)", () => {
  assert.deepEqual(parseQuickCapture("Buy milk #groceries #weekend"), { title: "Buy milk", tags: ["groceries", "weekend"] });
  assert.deepEqual(parseQuickCapture("Buy #milk now"), { title: "Buy now", tags: ["milk"] });
  assert.deepEqual(parseQuickCapture("Préparer #café_2"), { title: "Préparer", tags: ["café_2"] });
  assert.deepEqual(parseQuickCapture("#groceries"), { title: "", tags: ["groceries"] });
  assert.deepEqual(parseQuickCapture("#one #two"), { title: "", tags: ["one", "two"] });
  assert.deepEqual(parseQuickCapture("Task#tag"), { title: "Task#tag", tags: [] });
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
  assert.ok(lines.includes("UID:active@perkylate"));
  assert.ok(!lines.includes("UID:parked@perkylate"));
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

test("APP_VERSION and the service-worker cache stay in lockstep", () => {
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert.equal(APP_VERSION, "v27");
  assert.ok(sw.includes(`const V = "perkylate-${APP_VERSION}"`));
});
