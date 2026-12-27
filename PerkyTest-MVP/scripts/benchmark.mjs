import { performance } from "node:perf_hooks";
import { setD } from "../js/data-state.js";
import { fresh } from "../js/model.js";
import { today, add } from "../js/dates.js";
import { allSets } from "../js/fitness.js";
import { eventsForDates } from "../js/events.js";
import { occurs } from "../js/recurrence.js";
import { A, goTab } from "../js/views.js";

const count = 1200;
const now = new Date().toISOString();
const projects = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, title: `Project ${i}`, status: "Active", color: "#5b4bdb" }));
const events = Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, title: `Event ${i}`, kind: "Event", date: today(), people: [] }));
const people = Array.from({ length: 50 }, (_, i) => ({ id: `person${i}`, name: `Person ${i}`, groups: [] }));
const places = Array.from({ length: 20 }, (_, i) => ({ id: `place${i}`, name: `Place ${i}` }));
const tasks = Array.from({ length: count }, (_, i) => ({
  id: `t${i}`, title: `Task ${i}`, done: false, parked: false, dropped: false,
  priority: "Important", project: `p${i % projects.length}`, event: `e${i % events.length}`,
  people: [`person${i % people.length}`], places: [`place${i % places.length}`],
  tags: [], checklist: [], parentTask: i > 0 && i % 5 === 0 ? `t${i - 1}` : "", due: i % 10 === 0 ? today() : "", created_at: now, updated_at: now,
}));
const childTasks = tasks.filter(task => task.parentTask).length;
const workouts = Array.from({ length: count }, (_, i) => ({
  id: `w${i}`, exercise: `Exercise ${i % 40}`, kind: "Strength", date: today(), sets: 2,
  session: [{ n: `Exercise ${i % 40}`, sets: [{ r: 5, w: 50 + i % 20 }, { r: 3, w: 60 + i % 20 }] }],
  created_at: now, updated_at: now,
}));
setD(fresh({ projects, events, people, places, tasks, workouts }));

const main = { scrollTop: 0, dataset: {}, children: [], innerHTML: "", contains: () => false, querySelectorAll: () => [] };
const nav = { innerHTML: "", querySelectorAll: () => [] };
Object.defineProperty(globalThis, "document", {
  configurable: true,
  value: {
    activeElement: null,
    title: "",
    querySelector: selector => selector === "#main" ? main : selector === "#nav" ? nav : null,
  },
});
Object.defineProperty(globalThis, "screen", { configurable: true, value: { width: 375, height: 812 } });
Object.defineProperty(globalThis, "innerWidth", { configurable: true, value: 375 });
Object.defineProperty(globalThis, "innerHeight", { configurable: true, value: 812 });

const measure = run => {
  const start = performance.now();
  run();
  return performance.now() - start;
};
const rounded = value => Math.round(value * 1000) / 1000;

goTab("tasks");
const setsMs = measure(() => allSets());
const sets = allSets();
const tasksMs = measure(() => goTab("tasks"));
const tasksBytes = main.innerHTML.length;
goTab("more");
const fitnessMs = measure(() => A.sub({ k: "workouts" }));
const fitnessBytes = main.innerHTML.length;
const backupMs = measure(() => A.sub({ k: "data" }));
const backupBytes = main.innerHTML.length;
const backupEmpty = /<textarea id="bk"[^>]*><\/textarea>/.test(main.innerHTML);

const eventCount = 4000, eventDates = Array.from({ length: 31 }, (_, index) => add(today(), index));
const largeEvents = Array.from({ length: eventCount }, (_, index) => {
  const date = add(today(), index % 800 - 400);
  return {
    id: `large-${index}`,
    title: `Large event ${index}`,
    date,
    edate: index % 7 === 0 ? add(date, 3) : "",
    repeat: ["None", "Daily", "Weekly", "Monthly", "Yearly"][index % 5],
    until: index % 11 === 0 ? add(date, 60) : "",
    parked: index % 13 === 0,
    time: index % 2 ? "09:00" : "",
    people: [],
  };
});
setD(fresh({ events: largeEvents }));
let referenceEvents;
const referenceMs = measure(() => {
  referenceEvents = Object.fromEntries(eventDates.map(date => [date, []]));
  largeEvents.filter(event => !event.parked).forEach(event => eventDates.forEach(date => {
    if (occurs(event, date)) referenceEvents[date].push(event);
  }));
  eventDates.forEach(date => referenceEvents[date].sort((a, b) => (a.time || "").localeCompare(b.time || "")));
});
let coldEvents, warmEvents;
const coldMs = measure(() => { coldEvents = eventsForDates(eventDates); });
const warmMs = measure(() => { warmEvents = eventsForDates(eventDates); });
const eventSignature = result => JSON.stringify(eventDates.map(date => result[date].map(event => event.id).sort()));
const eventScanMatches = eventSignature(referenceEvents) === eventSignature(coldEvents);
const eventCacheReused = warmEvents === coldEvents;

const results = {
  records: { tasks: count, childTasks, workouts: count, sets: sets.length, events: eventCount, eventDates: eventDates.length },
  milliseconds: {
    sets: rounded(setsMs), tasks: rounded(tasksMs), fitness: rounded(fitnessMs), backup: rounded(backupMs),
    eventReference: rounded(referenceMs), eventCold: rounded(coldMs), eventWarm: rounded(warmMs),
  },
  htmlBytes: { tasks: tasksBytes, fitness: fitnessBytes, backup: backupBytes },
  eventScan: { matches: eventScanMatches, cacheReused: eventCacheReused, coldSpeedup: rounded(referenceMs / Math.max(.001, coldMs)) },
  backupEmpty,
  limitsMs: { sets: 2000, tasks: 2000, fitness: 2000, backup: 100, eventCold: 2000, eventWarm: 50 },
};
console.log(JSON.stringify(results, null, 2));
if (sets.length !== count * 2 || childTasks !== Math.floor((count - 1) / 5) || !backupEmpty || !eventScanMatches || !eventCacheReused || setsMs > 2000 || tasksMs > 2000 || fitnessMs > 2000 || backupMs > 100 || coldMs > 2000 || warmMs > 50) {
  console.error("Benchmark failed its correctness or timing gate.");
  process.exitCode = 1;
} else {
  console.log("Benchmark passed.");
}
