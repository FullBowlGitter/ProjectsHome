import { D, esc, sortTasks, eventsOn, onHome, today } from "./core.js";
import { live } from "./view-indexes.js";

export const MORNING_ENERGY_LEVELS = ["Any", "Quick win", "Low energy", "Deep focus"];
export const MORNING_OVERDUE_ACTIONS = ["trtoday", "snooze", "tstale", "tog"];

const overdueTasks = date => sortTasks(D.tasks.filter(task => live(task) && task.due && task.due < date), "Priority");
const candidateTasks = (date, energy) => sortTasks(D.tasks.filter(task => live(task) && (task.next || (task.due && task.due <= date) || (task.showFromStart && task.start && task.start <= date)) && (task.next || energy === "Any" || task.energy === energy)), "Priority");
const selectedCount = () => D.tasks.filter(task => live(task) && task.next).length;
const taskTitle = task => esc(task.title);
const taskMeta = task => [task.due ? "Due " + task.due : "", task.energy || "Not set"].filter(Boolean).join(" · ");

const overdueMarkup = tasks => tasks.length ? tasks.map((task, index) => `<div class="it triage-row"><span class="tx"><b>${taskTitle(task)}</b><small>${esc(taskMeta(task))}</small></span><div class="row triage-actions">${[["Today", "Move to today"], ["+1w", "Snooze one week"], ["Park", "Park task"], ["Done", "Mark done"]].map(([label, action], actionIndex) => `<button type="button" class="sm" id="triage-action-${index}-${actionIndex}" aria-label="${action}: ${taskTitle(task)}">${label}</button>`).join("")}</div></div>`).join("") : '<p class="mute">No overdue tasks. You are clear.</p>';

const candidateMarkup = tasks => tasks.length ? tasks.map((task, index) => `<div class="it triage-row"><span class="tx"><b>${taskTitle(task)}</b><small>${esc(taskMeta(task))}</small></span><button type="button" class="sm ${task.next ? "pri" : ""}" id="triage-next-${index}" aria-pressed="${!!task.next}" aria-label="${task.next ? "Remove" : "Add"} ${taskTitle(task)} ${task.next ? "from" : "to"} Do next">${task.next ? "Remove" : "Do next"}</button></div>`).join("") : '<p class="mute">No tasks match this energy. Choose another energy or go back.</p>';

const agendaMarkup = date => {
  const events = eventsOn(date).filter(event => event.home !== "No");
  const habits = D.habits.filter(habit => onHome(habit, date));
  return `<section class="grp triage-agenda"><h3>Today's events</h3>${events.length ? events.map(event => `<div class="it"><span class="tx"><b>${esc(event.time || "All day")} · ${esc(event.title)}</b><small>${esc(event.kind || "Event")}</small></span></div>`).join("") : '<p class="mute">No events scheduled.</p>'}</section><section class="grp triage-agenda"><h3>Today's habits</h3>${habits.length ? habits.map(habit => `<div class="it"><span class="tx"><b>${esc(habit.title)}</b><small>${(habit.log || []).includes(date) ? "Done" : esc(habit.group || "Anytime")}</small></span></div>`).join("") : '<p class="mute">No habits scheduled.</p>'}</section>`;
};

export function morningStepModel(step, date = today()) {
  const energy = D.settings.energy || "Any", selected = selectedCount();
  const headings = ["", "Overdue tasks", "Energy and Do next", "Today's agenda"];
  const header = `<h2>☕ Morning Brew</h2><p id="triage-progress" class="mute triage-status" aria-live="polite">Step ${step} of 3 · ${headings[step] || headings[1]}</p>`;
  if (step === 2) {
    const tasks = candidateTasks(date, energy), excess = Math.max(0, selected - 3);
    const countMessage = excess ? `${selected} of 3 Do next selected. Remove ${excess} to continue.` : `${selected} of 3 Do next selected`;
    return { tasks, selected, html: header + `<p class="mute">Pick your energy and up to 3 Do next priorities.</p><div class="row triage-energy" role="group" aria-label="Energy level">${MORNING_ENERGY_LEVELS.map((value, index) => `<button type="button" class="sm ${value === energy ? "pri" : ""}" id="triage-energy-${index}" aria-pressed="${value === energy}">${value}</button>`).join("")}</div><p class="mute" id="triage-pick-count" aria-live="polite">${countMessage}</p>${candidateMarkup(tasks)}<div class="row"><button type="button" id="triage-back">Back</button><button type="button" class="pri" id="triage-next" ${excess ? "disabled" : ""}>Review my day</button><button type="button" id="triage-dismiss">Not now</button></div>` };
  }
  if (step === 3) return { tasks: [], html: header + `<p class="mute">Energy: ${esc(energy)} · ${selected} Do next ${selected === 1 ? "priority" : "priorities"}</p>${agendaMarkup(date)}<p class="mute">Your day is ready when you are.</p><div class="row"><button type="button" id="triage-back">Back</button><button type="button" class="pri" id="triage-finish">Start my day</button><button type="button" id="triage-dismiss">Not now</button></div>` };
  const tasks = overdueTasks(date);
  return { tasks, html: header + `<p class="mute">Reschedule or clear overdue tasks.</p>${overdueMarkup(tasks)}<div class="row"><button type="button" class="pri" id="triage-next">Choose energy</button><button type="button" id="triage-dismiss">Not now</button></div>` };
}
