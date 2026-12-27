import { D } from "./model.js";
import { add, pd, today, ymd } from "./dates.js";
import { eventSpan, normRepeat, occurs } from "./recurrence.js";

const ageOn = (person, date) => {
  if (!person.birthday || person.byk === "Unknown") return "";
  const age = +date.slice(0, 4) - +person.birthday.slice(0, 4);
  return age > 0 ? String(age) : "";
};

const birthdayKeyForYear = (birthday, year) => {
  const key = String(birthday || "").slice(5);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return key === "02-29" && !leap ? "02-28" : key;
};

export const ageNow = person => {
  if (!person.birthday || person.byk === "Unknown") return "";
  const current = today(), year = +current.slice(0, 4);
  let age = year - +person.birthday.slice(0, 4);
  if (current.slice(5) < birthdayKeyForYear(person.birthday, year)) age--;
  return age >= 0 ? String(age) : "";
};

const birthdayEvent = (person, date) => ({
  id: person.id,
  _t: "people",
  title: person.me ? "My birthday" : (person.nickname || person.name) + "’s birthday",
  kind: "Birthday",
  date,
  sub: ageOn(person, date) ? "Turns " + ageOn(person, date) : "",
});

const birthdayMaps = new Map(), rangeCache = new Map();
const repeating = new Set(["daily", "weekly", "monthly", "yearly"]);
let eventsVersion = 0;

const calendarDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = pd(value);
  return !Number.isNaN(date.getTime()) && ymd(date) === value;
};

const birthdayMap = year => {
  if (birthdayMaps.has(year)) return birthdayMaps.get(year);
  const map = {};
  D.people.filter(person => person.birthday).forEach(person => {
    const key = birthdayKeyForYear(person.birthday, year);
    (map[key] || (map[key] = [])).push(person);
  });
  birthdayMaps.set(year, map);
  return map;
};

export const invalidateEvents = () => {
  eventsVersion++;
  birthdayMaps.clear();
  rangeCache.clear();
};

export const eventsForDates = dates => {
  const output = Object.fromEntries(dates.map(date => [date, []]));
  if (!dates.length) return output;
  const key = `${eventsVersion}:${JSON.stringify(dates)}`;
  if (rangeCache.has(key)) return rangeCache.get(key);
  const validRange = dates.every(calendarDate);
  const minDate = dates.reduce((minimum, date) => date < minimum ? date : minimum, dates[0]);
  const maxDate = dates.reduce((maximum, date) => date > maximum ? date : maximum, dates[0]);
  const years = [...new Set(dates.map(date => +date.slice(0, 4)))];
  const birthdays = Object.fromEntries(years.map(year => [year, birthdayMap(year)]));
  D.events.forEach(event => {
    if (event.parked) return;
    const repeat = normRepeat(event.repeat);
    const validEvent = calendarDate(event.date) && (!event.edate || calendarDate(event.edate)) && (!event.until || calendarDate(event.until));
    if (!validRange || !validEvent) {
      dates.forEach(date => {
        if (occurs(event, date)) output[date].push(event);
      });
      return;
    }
    if (repeat === "none") {
      const end = event.edate && event.edate > event.date ? event.edate : event.date;
      if (end < minDate || event.date > maxDate) return;
      dates.forEach(date => {
        if (date >= event.date && date <= end) output[date].push(event);
      });
      return;
    }
    if (!repeating.has(repeat)) return;
    const span = eventSpan(event);
    if (!Number.isFinite(span) || span < 0 || event.date > maxDate) return;
    if (event.until && event.until < add(minDate, -span)) return;
    dates.forEach(date => {
      if (occurs(event, date, span)) output[date].push(event);
    });
  });
  dates.forEach(date => {
    (birthdays[+date.slice(0, 4)][date.slice(5)] || []).forEach(person => output[date].push(birthdayEvent(person, date)));
    output[date].sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  });
  if (validRange) {
    if (rangeCache.size >= 32) rangeCache.delete(rangeCache.keys().next().value);
    rangeCache.set(key, output);
  }
  return output;
};

export const eventsOn = date => eventsForDates([date])[date];
