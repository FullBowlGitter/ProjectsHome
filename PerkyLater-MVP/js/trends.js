import { esc } from "./core.js";
import { D } from "./model.js";
import { add, pd, today, weekStart } from "./dates.js";
import { isDaily, habitScheduledOn } from "./habits.js";
import { allSets } from "./fitness.js";

const trendWeeks = end => {
  const current = weekStart(end);
  return Array.from({ length: 4 }, (_, index) => add(current, -21 + index * 7));
};
const trendLabel = start => pd(start).toLocaleDateString("en-AU", { day: "numeric", month: "short" });

export const reviewTrendData = (tasks, habits, weeks) => weeks.map(start => {
  const end = add(start, 6), days = Array.from({ length: 7 }, (_, index) => add(start, index));
  const rates = days.map(day => {
    const due = habits.filter(habit => {
      if ((habit.rest || []).includes(day)) return false;
      if (isDaily(habit) || habitScheduledOn(habit, day)) return true;
      const unscheduled = !(habit.days || []).length && !String(habit.mdays || "").split(/\D+/).map(Number).filter(Boolean).length;
      return unscheduled;
    });
    return due.length ? due.filter(habit => (habit.log || []).includes(day)).length / due.length : null;
  }).filter(rate => rate !== null);
  return {
    start,
    label: trendLabel(start),
    tasks: tasks.filter(task => task.doneOn && task.doneOn >= start && task.doneOn <= end).length,
    habits: rates.length ? Math.round(rates.reduce((sum, rate) => sum + rate, 0) / rates.length * 100) : 0,
  };
});

export const exerciseTrendData = (sets, name, weeks) => weeks.map(start => {
  const end = add(start, 6), entries = (sets || []).filter(set => set.n === name && set.d >= start && set.d <= end);
  const volume = entries.reduce((sum, set) => sum + (+set.r || 0) * (+set.w || 0), 0);
  const e1rm = entries.reduce((best, set) => Math.max(best, (+set.w || 0) * (1 + (+set.r || 0) / 30)), 0);
  return { start, label: trendLabel(start), volume: Math.round(volume * 100) / 100, e1rm: Math.round(e1rm * 10) / 10 };
});

const trendSVG = (label, rows, key, format) => {
  const maximum = Math.max(1, ...rows.map(row => +row[key] || 0));
  const bars = rows.map((row, index) => {
    const value = +row[key] || 0, height = value ? Math.max(2, Math.round(value / maximum * 40)) : 0;
    const x = 8 + index * 68, y = 60 - height;
    return `<rect class="trend-bar" x="${x}" y="${y}" width="44" height="${height}" rx="3"><title>${esc(row.label)}: ${esc(format(value))}</title></rect><text class="trend-value" x="${x + 22}" y="${Math.max(9, y - 4)}" text-anchor="middle">${esc(format(value))}</text><text class="trend-label" x="${x + 22}" y="76" text-anchor="middle">${esc(row.label)}</text>`;
  }).join("");
  return `<figure class="trend"><figcaption>${esc(label)}</figcaption><svg viewBox="0 0 280 82" role="img" aria-label="${esc(label)}"><line class="trend-base" x1="4" y1="61" x2="276" y2="61"/>${bars}</svg></figure>`;
};

export const reviewTrends = date => {
  const rows = reviewTrendData(D.tasks, D.habits, trendWeeks(date));
  return `<div class="trend-grid">${trendSVG("Tasks completed", rows, "tasks", String)}${trendSVG("Average daily habit completion", rows, "habits", value => value + "%")}</div>`;
};

export const exerciseTrends = name => {
  const rows = exerciseTrendData(allSets(), name, trendWeeks(today()));
  return `<div class="trend-grid">${trendSVG("Volume", rows, "volume", value => value + " kg")}${trendSVG("Estimated 1RM", rows, "e1rm", value => value + " kg")}</div>`;
};
