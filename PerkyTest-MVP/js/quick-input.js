import { D } from "./model.js";
import { PRIO_LIST } from "./constants.js";
import { add, pd, today, ymd } from "./dates.js";

const validTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export const parseQuickInput = (value, projects = D.projects, base = today(), options = {}) => {
  const tags = [];
  let priority = "", date = "", time = "", project = "", projectTitle = "";
  const allowed = token => !options.tokens || options.tokens.includes(token);
  const timeAllowed = Array.isArray(options.tokens) && options.tokens.includes("time");
  const normalized = input => String(input ?? "").toLowerCase().replace(/[\p{P}\p{S}\s]/gu, "");
  const quickDate = token => {
    const key = token.toLowerCase();
    if (key === "today") return base;
    if (key === "tomorrow") return add(base, 1);
    const days = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    if (Object.hasOwn(days, key)) return add(base, (days[key] - pd(base).getDay() + 7) % 7);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return "";
    return ymd(pd(key)) === key ? key : "";
  };
  const standaloneTime = timeAllowed ? String.raw`|(?:[01]\d|2[0-3]):[0-5]\d(?![\d:])` : "";
  const tokenPattern = new RegExp(String.raw`(^|\s)(#[\p{L}\p{N}_-]+|![\p{L}\p{N}_-]+|@[\p{L}\p{N}_:-]+|\+"(?:[^"\\\r\n]|\\.)*"|\+[\p{L}\p{N}_-]+${standaloneTime})`, "gu");
  const title = String(value ?? "").replace(tokenPattern, (match, prefix, token) => {
    const type = timeAllowed && validTime(token) ? "time" : { "#": "tags", "!": "priority", "@": "date", "+": "project" }[token[0]];
    if (!allowed(type)) return match;
    let consumed = true;
    if (type === "time") time = token;
    else if (token[0] === "#") {
      const tag = token.slice(1);
      if (!tags.some(existing => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    } else if (token[0] === "!") {
      const key = token.slice(1).toLowerCase();
      const aliases = { essential: 0, important: 1, optional: 2, misc: 3, "1": 0, "2": 1, "3": 2, "4": 3 };
      if (Object.hasOwn(aliases, key)) priority = PRIO_LIST[aliases[key]];
      else consumed = false;
    } else if (token[0] === "@") {
      const value = token.slice(1);
      if (timeAllowed && validTime(value)) time = value;
      else {
        const parsed = quickDate(value);
        if (parsed) date = parsed;
        else consumed = false;
      }
    } else {
      const query = normalized(token.startsWith('+"') ? token.slice(2, -1) : token.slice(1));
      const active = (projects || []).filter(item => item && item.status === "Active");
      const match = query && (active.find(item => normalized(item.title) === query) || active.find(item => normalized(item.title).startsWith(query)) || active.find(item => normalized(item.title).includes(query)));
      if (match) { project = match.id; projectTitle = match.title; }
      else consumed = false;
    }
    return consumed ? prefix : match;
  }).trim().replace(/\s+/g, " ");
  return { title, tags, priority, date, time, project, projectTitle };
};
