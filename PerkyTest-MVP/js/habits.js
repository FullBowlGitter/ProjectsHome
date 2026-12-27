import { add, diffDays, fmt, pd, prevMo, today, weekStart, ymd } from "./dates.js";

export const habFreq = habit => habit.freq || (Number(habit.target) === 7 || !habit.target ? "Daily" : "Weekly");

export function habStat(habit) {
  const current = today(), date = pd(current), log = habit.log || [], frequency = habFreq(habit);
  const target = frequency === "Daily" ? 7 : Math.max(1, Number(habit.target) || 1), monthly = frequency === "Monthly";
  const from = monthly ? current.slice(0, 8) + "01" : weekStart(current);
  const length = monthly ? new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() : 7;
  const elapsed = Math.round((date - pd(from)) / 864e5), done = log.filter(day => day >= from && day <= current).length;
  const expected = Math.floor(target * elapsed / length);
  const status = done === 0 ? "not started" : done >= expected ? "on track" : "behind";
  return {
    c: done === 0 ? "var(--grey)" : done >= expected ? "var(--g)" : "var(--am)",
    n: status,
    txt: frequency === "Daily" ? done + " of 7 days this week" : done + " of " + target + (monthly ? " this month" : " this week"),
  };
}

export function habStreak(habit) {
  const log = [...new Set(habit.log || [])].sort(), rest = [...new Set(habit.rest || [])];
  const frequency = habFreq(habit), target = frequency === "Daily" ? 1 : Math.max(1, Number(habit.target) || 1);
  if (!log.length) return { cur: 0, best: 0, unit: frequency === "Daily" ? "d" : frequency === "Weekly" ? "w" : "m", total: 0 };
  const current = today();
  if (frequency === "Daily") {
    const logged = new Set(log), set = new Set([...log, ...rest]);
    let streak = 0, date = set.has(current) ? current : set.has(add(current, -1)) ? add(current, -1) : null;
    while (date && set.has(date)) { if (logged.has(date)) streak++; date = add(date, -1); }
    const timeline = [...new Set([...log, ...rest])].sort();
    let best = 0, run = 0, previous = null;
    timeline.forEach(day => {
      if (!previous || diffDays(previous, day) !== 1) run = 0;
      if (logged.has(day)) { run++; if (run > best) best = run; }
      previous = day;
    });
    return { cur: streak, best, unit: "d", total: log.length };
  }
  const weekly = frequency === "Weekly", keyFor = date => weekly ? weekStart(date) : date.slice(0, 7);
  const previous = key => weekly ? add(key, -7) : prevMo(key), periods = new Map();
  const period = key => {
    if (!periods.has(key)) periods.set(key, { done: new Set(), days: new Set() });
    return periods.get(key);
  };
  log.forEach(day => { const entry = period(keyFor(day)); entry.done.add(day); entry.days.add(day); });
  rest.forEach(day => { period(keyFor(day)).days.add(day); });
  const qualified = entry => !!entry && entry.days.size >= target, currentKey = keyFor(current);
  let streak = 0, key = qualified(periods.get(currentKey)) ? currentKey : previous(currentKey);
  const visited = new Set();
  while (qualified(periods.get(key)) && !visited.has(key)) {
    visited.add(key);
    if (periods.get(key).done.size > 0) streak++;
    key = previous(key);
  }
  let best = 0, run = 0, previousKey = null;
  [...periods.keys()].sort().forEach(key => {
    const entry = periods.get(key);
    if (previousKey && previous(key) !== previousKey) run = 0;
    if (!qualified(entry)) run = 0;
    else if (entry.done.size > 0) { run++; if (run > best) best = run; }
    previousKey = key;
  });
  return { cur: streak, best, unit: weekly ? "w" : "m", total: log.length };
}

export function px7Bar(habit) {
  const current = today(), set = new Set(habit.log || []);
  let output = '<div class="px7" aria-label="Last 7 days">';
  for (let offset = 6; offset >= 0; offset--) {
    const date = add(current, -offset);
    output += `<i class="${set.has(date) ? "on" : ""} ${offset === 0 ? "td" : ""}" title="${fmt(date)}"></i>`;
  }
  return output + "</div>";
}

export const isDaily = habit => habFreq(habit) === "Daily";

export function habDue(habit, current = today()) {
  if (isDaily(habit)) return { show: true };
  const monthly = habit.freq === "Monthly", gap = Number(habit.gap) || 0, log = [...new Set(habit.log || [])].sort();
  const last = log.filter(date => date < current).pop(), ready = last ? add(last, gap + 1) : "";
  const days = monthly ? String(habit.mdays || "").split(/\D+/).map(Number).filter(Boolean) : (habit.days || []);
  let due;
  if (days.length) {
    const made = habit.created_at ? ymd(new Date(habit.created_at)) : current;
    let date = add(current, -62), owed = [], early = false;
    if (made > date) date = made;
    for (; date <= current; date = add(date, 1)) {
      if (days.includes(monthly ? pd(date).getDate() : pd(date).getDay())) {
        if (early) early = false;
        else owed = [...owed, date].slice(-days.length);
      }
      if (date < current && (log.includes(date) || (habit.rest || []).includes(date))) {
        if (owed.length) owed.shift();
        else early = true;
      }
    }
    if (!owed.length) return { show: false };
    due = owed[0] > ready ? owed[0] : ready;
  } else {
    const every = Math.max(gap + 1, Math.floor((monthly ? 30 : 7) / (Number(habit.target) || 1)));
    due = last ? add(last, every) : current;
  }
  return { show: due <= current, late: due < current };
}

export const habitScheduledOn = (habit, date) => {
  if ((habit.rest || []).includes(date)) return false;
  const day = pd(date), frequency = habFreq(habit);
  if (frequency === "Weekly") return (habit.days || []).map(Number).includes(day.getDay());
  if (frequency === "Monthly") return String(habit.mdays || "").split(/\D+/).map(Number).filter(Boolean).includes(day.getDate());
  return false;
};

export const onHome = (habit, date = today()) => (habit.log || []).includes(date) || (!(habit.rest || []).includes(date) && habDue(habit, date).show);
