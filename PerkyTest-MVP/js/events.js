import { D } from "./model.js";
import { today } from "./dates.js";
import { occurs } from "./recurrence.js";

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

const birthdayMaps = new Map();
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

export const invalidateEvents = () => { birthdayMaps.clear(); };

export const eventsOn = date => [
  ...D.events.filter(event => !event.parked && occurs(event, date)),
  ...(birthdayMap(+date.slice(0, 4))[date.slice(5)] || []).map(person => birthdayEvent(person, date)),
].sort((a, b) => (a.time || "").localeCompare(b.time || ""));

export const eventsForDates = dates => {
  const output = Object.fromEntries(dates.map(date => [date, []]));
  const years = [...new Set(dates.map(date => +date.slice(0, 4)))];
  const birthdays = Object.fromEntries(years.map(year => [year, birthdayMap(year)]));
  D.events.filter(event => !event.parked).forEach(event => dates.forEach(date => {
    if (occurs(event, date)) output[date].push(event);
  }));
  dates.forEach(date => {
    (birthdays[+date.slice(0, 4)][date.slice(5)] || []).forEach(person => output[date].push(birthdayEvent(person, date)));
    output[date].sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  });
  return output;
};
