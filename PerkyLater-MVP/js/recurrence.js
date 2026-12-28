import { add, diffDays, pd, today, ymd } from "./dates.js";

export const normRepeat = value => String(value || "None").trim().toLowerCase();

export function starts(event, date) {
  if (!event.date || date < event.date || (event.until && date > event.until)) return false;
  const repeat = normRepeat(event.repeat);
  if (repeat === "none") return date === event.date;
  const start = pd(event.date), target = pd(date);
  if (repeat === "daily") return true;
  if (repeat === "weekly") return Math.round((target - start) / 864e5) % 7 === 0;
  if (repeat === "monthly") {
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    return target.getDate() === Math.min(start.getDate(), last);
  }
  if (repeat === "yearly") {
    return target.getMonth() === start.getMonth() && target.getDate() === Math.min(start.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate());
  }
  return false;
}

export const eventSpan = event => event.edate && event.edate > event.date
  ? Math.round((pd(event.edate) - pd(event.date)) / 864e5)
  : 0;

export function occurs(event, date, span = eventSpan(event)) {
  for (let offset = 0; offset <= span; offset++) {
    if (starts(event, add(date, -offset))) return true;
  }
  return false;
}

export function nextDue(date, repeat) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const start = pd(date);
  if (Number.isNaN(start.getTime()) || ymd(start) !== date) return "";
  const normalized = normRepeat(repeat);
  if (!["daily", "weekly", "monthly", "yearly"].includes(normalized)) return "";
  const current = today();
  if (normalized === "daily" || normalized === "weekly") {
    const step = normalized === "daily" ? 1 : 7;
    const intervals = Math.max(1, Math.floor(diffDays(date, current) / step) + 1);
    return add(date, intervals * step);
  }
  const step = normalized === "monthly" ? 1 : 12;
  const monthDelta = (+current.slice(0, 4) - start.getFullYear()) * 12 + (+current.slice(5, 7) - 1 - start.getMonth());
  const atInterval = amount => {
    const month = new Date(start.getFullYear(), start.getMonth() + amount * step, 1);
    month.setDate(Math.min(start.getDate(), new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()));
    return ymd(month);
  };
  const amount = Math.max(1, Math.floor(monthDelta / step));
  let result = atInterval(amount);
  if (result <= current) result = atInterval(amount + 1);
  return result;
}

export const taskProjectsOn = (task, date) => {
  const repeat = normRepeat(task.repeat);
  return !!(task.due && repeat !== "none" && starts({ ...task, date: task.due, until: task.until, repeat }, date));
};
