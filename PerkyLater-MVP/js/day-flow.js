import { D, esc, normPrio, onHome } from "./core.js";
import { editButton, sec } from "./card-utils.js";

const GROUP_TIMES = { Morning: "08:00", Afternoon: "14:00", Evening: "19:00", Anytime: "12:00" };
const groupTime = group => Object.hasOwn(GROUP_TIMES, group) ? GROUP_TIMES[group] : GROUP_TIMES.Anytime;

const dayFlowCard = (item, date) => {
  const body = `<span class="tx"><b>${esc(item.time)} · ${esc(item.label)}</b><small>${esc(item.kind)}</small></span>`, open = editButton(item.type, item.id, body);
  if (item.type === "events" || item.type === "people") return `<div class="it day-flow-item">${open}</div>`;
  const done = item.type === "habits" ? (item.record.log || []).includes(date) : !!item.record.done, action = item.type === "habits" ? "hab" : "tog";
  return `<div class="it day-flow-item ${done ? "done" : ""}"><button type="button" class="ck ${done ? "on" : ""}" data-a="${action}" data-id="${esc(item.id)}"${item.priority ? ` data-p="${esc(item.priority)}"` : ""} aria-label="Mark ${esc(item.label)} ${done ? "not done" : "done"}"></button>${open}</div>`;
};

export const dayFlow = (date, events, open) => {
  const rows = [
    ...events.filter(event => !event.time).map(event => ({ id: event.id, type: event._t || "events", time: "All day", label: event.title, kind: event.kind || "Event", order: 0, record: event })),
    ...open.filter(task => task.due === date).map(task => ({ id: task.id, type: "tasks", time: "Due today", label: task.title, kind: "Task", order: 1, record: task, priority: normPrio(task.priority) })),
    ...events.filter(event => event.time).map(event => ({ id: event.id, type: event._t || "events", time: event.time, label: event.title, kind: event.kind || "Event", order: 2, record: event })),
    ...D.habits.filter(habit => onHome(habit, date)).map(habit => ({ id: habit.id, type: "habits", time: groupTime(habit.group), label: habit.title, kind: "Habit", order: 2, record: habit })),
  ].sort((a, b) => a.order - b.order || a.time.localeCompare(b.time) || a.label.localeCompare(b.label));
  return sec("Day Flow", rows.map(item => dayFlowCard(item, date)).join("") || '<p class="mute">No events, tasks, or habits for today.</p>');
};
