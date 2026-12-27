import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { D, setD, fresh, today, add } from "../js/core.js";
import { MORNING_ENERGY_LEVELS, MORNING_OVERDUE_ACTIONS, morningStepModel } from "../js/morning-brew.js";

beforeEach(() => setD(fresh({})));

test("Morning Brew models only live overdue tasks and active or started energy candidates (AUD-031)", () => {
  const date = today();
  D.projects.push({ id: "inactive", title: "Inactive", status: "Parking lot" });
  D.tasks.push(
    { id: "overdue", title: "Overdue", done: false, due: add(date, -1), priority: "Important" },
    { id: "done", title: "Done", done: true, due: add(date, -2), priority: "Important" },
    { id: "parked", title: "Parked", done: false, parked: true, due: add(date, -3), priority: "Important" },
    { id: "inactive", title: "Inactive project", done: false, project: "inactive", due: add(date, -4), priority: "Important" },
    { id: "due", title: "Due", done: false, due: date, energy: "Quick win", priority: "Important" },
    { id: "started", title: "Started", done: false, showFromStart: true, start: add(date, -1), energy: "Deep focus", priority: "Important" },
    { id: "future", title: "Future", done: false, due: add(date, 2), energy: "Quick win", priority: "Important" },
    { id: "next", title: "Next", done: false, next: true, due: add(date, 3), energy: "Low energy", priority: "Important" },
  );
  assert.deepEqual(morningStepModel(1, date).tasks.map(task => task.id), ["overdue"]);
  assert.deepEqual(morningStepModel(2, date).tasks.map(task => task.id), ["overdue", "due", "next", "started"]);
  D.settings.energy = "Quick win";
  assert.deepEqual(morningStepModel(2, date).tasks.map(task => task.id), ["due", "next"]);
  assert.deepEqual(MORNING_ENERGY_LEVELS, ["Any", "Quick win", "Low energy", "Deep focus"]);
  assert.deepEqual(MORNING_OVERDUE_ACTIONS, ["trtoday", "snooze", "tstale", "tog"]);
});

test("Morning Brew markup escapes records and exposes live status and toggle semantics (AUD-031)", () => {
  const date = today(), title = '<img src=x onerror="alert(1)">';
  D.tasks.push({ id: "task", title, done: false, due: add(date, -1), priority: "Important" });
  const overdue = morningStepModel(1, date).html;
  assert.ok(!overdue.includes("<img src=x"));
  assert.ok(overdue.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
  assert.ok(overdue.includes('id="triage-progress"'));
  assert.ok(overdue.includes('aria-live="polite"'));
  assert.ok(overdue.includes('id="triage-action-0-0"'));
  assert.ok(overdue.includes("Move to today:"));
  assert.ok(!/<button(?![^>]*type="button")/.test(overdue));

  D.tasks[0].due = date;
  const candidates = morningStepModel(2, date).html;
  assert.ok(candidates.includes('role="group" aria-label="Energy level"'));
  assert.ok(candidates.includes('id="triage-energy-0"'));
  assert.ok(candidates.includes('aria-pressed="true"'));
  assert.ok(candidates.includes('id="triage-next-0"'));
  assert.ok(candidates.includes("0 of 3 Do next selected"));

  D.events.push({ id: "event", title: "Event <One>", date, time: "09:00", kind: "Meeting" });
  D.habits.push({ id: "habit", title: "Read <Daily>", freq: "Daily", group: "Morning", log: [date], rest: [] });
  const agenda = morningStepModel(3, date).html;
  assert.ok(agenda.includes("09:00 · Event &lt;One&gt;"));
  assert.ok(agenda.includes("Read &lt;Daily&gt;"));
  assert.ok(agenda.includes("Done"));
  assert.ok(agenda.includes('id="triage-finish"'));
  assert.ok(agenda.includes("Start my day"));
  assert.ok(!agenda.includes("Event <One>"));
  assert.ok(!agenda.includes("Read <Daily>"));
});

test("Morning Brew explains and blocks existing over-selection until recovery (Phase 6 audit)", () => {
  const date = today();
  for (let index = 0; index < 4; index++) D.tasks.push({ id: "t" + index, title: "Task " + index, done: false, due: date, next: true, priority: "Important" });
  const model = morningStepModel(2, date);
  assert.equal(model.selected, 4);
  assert.ok(model.html.includes("4 of 3 Do next selected. Remove 1 to continue."));
  assert.match(model.html, /id="triage-next" disabled/);
  assert.ok(model.html.includes('id="triage-back"'));
  assert.ok(model.html.includes('id="triage-dismiss"'));
});

test("Morning Brew evaluates habits on the captured agenda date (Phase 6 audit)", () => {
  const date = add(today(), -1);
  D.habits.push({ id: "rest", title: "Resting habit", freq: "Daily", log: [], rest: [date] });
  const html = morningStepModel(3, date).html;
  assert.ok(!html.includes("Resting habit"));
  assert.ok(html.includes("No habits scheduled."));
  D.habits[0].log = [date];
  assert.ok(morningStepModel(3, date).html.includes("Resting habit"));
});

test("Morning Brew agenda and candidate empty states remain usable (AUD-031)", () => {
  const date = today();
  assert.ok(morningStepModel(1, date).html.includes("No overdue tasks. You are clear."));
  assert.ok(morningStepModel(2, date).html.includes("No tasks match this energy."));
  const agenda = morningStepModel(3, date).html;
  assert.ok(agenda.includes("No events scheduled."));
  assert.ok(agenda.includes("No habits scheduled."));
  assert.ok(agenda.includes("0 Do next priorities"));
});
