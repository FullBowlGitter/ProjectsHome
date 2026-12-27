import { D } from "./model.js";
import { pd, ymd } from "./dates.js";
import { occurs } from "./recurrence.js";

const holidayCache = {};

const gregorianEaster = year => {
  const golden = year % 19;
  const century = Math.floor(year / 100);
  const yearInCentury = year % 100;
  const leapCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * golden + century - Math.floor(century / 4) - leapCorrection + 15) % 30;
  const weekCorrection = (32 + 2 * (century % 4) + 2 * Math.floor(yearInCentury / 4) - epact - yearInCentury % 4) % 7;
  const monthCorrection = Math.floor((golden + 11 * epact + 22 * weekCorrection) / 451);
  const dayNumber = epact + weekCorrection - 7 * monthCorrection + 114;
  return new Date(year, Math.floor(dayNumber / 31) - 1, dayNumber % 31 + 1);
};

export function pubHol(year) {
  const region = D.settings.holidayRegion || "NSW", cacheKey = region + ":" + year;
  if (holidayCache[cacheKey]) return holidayCache[cacheKey];
  const holidays = holidayCache[cacheKey] = {}, at = (month, day) => new Date(year, month, day);
  const relative = (date, amount) => { date = new Date(date); date.setDate(date.getDate() + amount); return date; };
  const monday = (date, offset) => { date = new Date(date); while (date.getDay() !== 1) date.setDate(date.getDate() + 1); return relative(date, offset || 0); };
  const put = (date, name) => { holidays[ymd(date)] = name; };
  const fixed = (date, name, substitute) => { put(date, name); if (date.getDay() % 6 === 0) put(substitute, name + " (additional day)"); };
  fixed(at(0, 1), "New Year’s Day", monday(at(0, 1)));
  fixed(at(0, 26), "Australia Day", monday(at(0, 26)));
  put(at(3, 25), "Anzac Day");
  fixed(at(11, 25), "Christmas Day", at(11, 27));
  fixed(at(11, 26), region === "SA" ? "Proclamation Day" : "Boxing Day", at(11, 28));
  const lastMonday = month => { const date = new Date(year, month + 1, 0); while (date.getDay() !== 1) date.setDate(date.getDate() - 1); return date; };
  const kings = region === "QLD" ? monday(at(9, 1)) : region === "WA" ? lastMonday(8) : monday(at(5, 1), 7);
  const labourDays = { NSW: monday(at(9, 1)), VIC: monday(at(2, 1), 7), QLD: monday(at(4, 1)), WA: monday(at(2, 1)), SA: monday(at(9, 1)), TAS: monday(at(2, 1), 7), ACT: monday(at(9, 1)), NT: monday(at(4, 1)) }, labour = Object.hasOwn(labourDays, region) ? labourDays[region] : monday(at(9, 1));
  put(kings, "King’s Birthday");
  put(labour, region === "TAS" ? "Eight Hours Day" : region === "NT" ? "May Day" : "Labour Day");
  if (region === "VIC") { const cup = at(10, 1); while (cup.getDay() !== 2) cup.setDate(cup.getDate() + 1); put(cup, "Melbourne Cup Day"); }
  if (region === "WA") put(monday(at(5, 1)), "Western Australia Day");
  if (region === "NT") put(monday(at(7, 1)), "Picnic Day");
  if (region === "TAS") put(monday(at(10, 1)), "Recreation Day (northern Tasmania)");
  if (region === "ACT") { put(monday(at(2, 1), 7), "Canberra Day"); put(monday(at(4, 27), 0), "Reconciliation Day"); }
  const easter = gregorianEaster(year);
  put(relative(easter, -2), "Good Friday");
  put(relative(easter, -1), "Easter Saturday");
  put(easter, "Easter Sunday");
  put(relative(easter, 1), "Easter Monday");
  return holidays;
}

export function dayType(date, events = null) {
  if (D.days[date]) return { t: D.days[date], why: "set by you" };
  const holiday = pubHol(+date.slice(0, 4))[date];
  if (holiday) return { t: "Holiday", why: holiday };
  const applicable = (events || D.events.filter(event => occurs(event, date))).filter(event => !event.parked);
  const holidayEvent = applicable.find(event => event.kind === "Holiday");
  if (holidayEvent) return { t: "Holiday", why: holidayEvent.title };
  const weekday = pd(date).getDay();
  if (weekday === 0 || weekday === 6) return { t: "Weekend", why: "" };
  const off = applicable.find(event => event.kind === "Vacation" || event.kind === "Day off");
  return off ? { t: "Day off", why: off.title } : { t: "Work day", why: "" };
}
