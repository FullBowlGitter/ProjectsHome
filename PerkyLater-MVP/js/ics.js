import { D } from "./model.js";
import { add } from "./dates.js";
import { normRepeat } from "./recurrence.js";

const icsEscape = value => String(value || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

export const validExportDate = value => {
  if (typeof value !== "string" || !/^(\d{4})-(\d{2})-(\d{2})$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number), date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const validExportTime = value => value === undefined || value === null || value === "" || (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));

const foldICSLine = line => {
  const encoder = new TextEncoder();
  let output = "", current = "", octets = 0, limit = 75;
  for (const character of String(line)) {
    const size = encoder.encode(character).length;
    if (octets + size > limit) {
      output += current + "\r\n ";
      current = "";
      octets = 0;
      limit = 74;
    }
    current += character;
    octets += size;
  }
  return output + current;
};

const icsStamp = value => {
  if (value === undefined || value === null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
};

export function buildICSLines(filter = {}) {
  const options = filter && typeof filter === "object" ? filter : {};
  const eventIds = Array.isArray(options.eventIds) && options.eventIds.length ? options.eventIds : null;
  const kinds = Array.isArray(options.kinds) && options.kinds.length ? options.kinds : null;
  const dateFrom = options.dateFrom ?? "", dateTo = options.dateTo ?? "";
  const validDates = (dateFrom === "" || validExportDate(dateFrom)) && (dateTo === "" || validExportDate(dateTo));
  const stamp = icsStamp(new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PerkyLater//Personal Calendar//EN", "CALSCALE:GREGORIAN"];
  const addEvent = (uid, title, start, extra = [], startTime = "", end = "", endTime = "") => {
    if (!String(uid ?? "") || !validExportDate(start) || !validExportTime(startTime) || (end && !validExportDate(end)) || !validExportTime(endTime)) return;
    const dateTime = (date, time) => date.replace(/-/g, "") + (time ? "T" + time.replace(/:/g, "") + "00" : "");
    const startLine = startTime ? "DTSTART:" + dateTime(start, startTime) : "DTSTART;VALUE=DATE:" + dateTime(start, "");
    const endLine = end ? (startTime ? "DTEND:" + dateTime(end, endTime || "23:59") : "DTEND;VALUE=DATE:" + dateTime(end, "")) : "";
    lines.push("BEGIN:VEVENT", "UID:" + icsEscape(uid) + "@perkylater", "DTSTAMP:" + stamp, startLine, ...(endLine ? [endLine] : []), "SUMMARY:" + icsEscape(title), ...extra, "END:VEVENT");
  };
  D.events.filter(event => {
    if (!validDates || event.parked) return false;
    if (eventIds && !eventIds.includes(event.id)) return false;
    if (dateFrom && event.date < dateFrom) return false;
    if (dateTo && event.date > dateTo) return false;
    if (kinds && !kinds.includes(event.kind || "Event")) return false;
    return true;
  }).forEach(event => {
    if (!validExportDate(event.date) || !validExportTime(event.time) || (event.edate && !validExportDate(event.edate)) || !validExportTime(event.etime) || (event.until && !validExportDate(event.until))) return;
    const extra = [], repeat = normRepeat(event.repeat), modified = icsStamp(event.updated_at);
    if (modified) extra.push("LAST-MODIFIED:" + modified);
    if (repeat !== "none") {
      const frequencies = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" }, frequency = Object.hasOwn(frequencies, repeat) ? frequencies[repeat] : null;
      if (frequency) {
        const until = event.until ? (event.time ? event.until.replace(/-/g, "") + "T235959" : event.until.replace(/-/g, "")) : "";
        extra.push("RRULE:FREQ=" + frequency + (until ? ";UNTIL=" + until : ""));
      }
    }
    if (event.notes) extra.push("DESCRIPTION:" + icsEscape(event.notes));
    if (event.place) {
      const place = D.places.find(candidate => candidate.id === event.place);
      if (place?.name) extra.push("LOCATION:" + icsEscape(place.name));
    }
    const end = event.time ? (event.edate || (event.etime ? event.date : "")) : add(event.edate || event.date, 1);
    addEvent(event.id, event.title, event.date, extra, event.time || "", end, event.etime || "");
  });
  if (validDates && options.includeBirthdays !== false && !eventIds) {
    D.people.filter(person => person.birthday).forEach(person => addEvent("birthday-" + person.id, (person.nickname || person.name) + " birthday", person.birthday, ["RRULE:FREQ=YEARLY"]));
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldICSLine);
}

export function buildSingleEventICS(eventId) {
  return buildICSLines({ eventIds: [eventId], includeBirthdays: false });
}

const splitICS = (value, separator) => {
  const parts = [];
  let start = 0, quoted = false;
  for (let index = 0; index < value.length; index++) {
    if (value[index] === '"') quoted = !quoted;
    if (value[index] === separator && !quoted) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
};

const contentLine = line => {
  const sides = splitICS(line, ":");
  if (sides.length < 2) return null;
  const left = sides.shift();
  const value = sides.join(":");
  const segments = splitICS(left, ";"), name = segments.shift().split(".").pop().toUpperCase();
  const params = {};
  segments.forEach(segment => {
    const equals = segment.indexOf("=");
    if (equals < 1) return;
    const key = segment.slice(0, equals).toUpperCase();
    let parameter = segment.slice(equals + 1);
    if (parameter.startsWith('"') && parameter.endsWith('"')) parameter = parameter.slice(1, -1);
    params[key] = parameter;
  });
  return { name, params, value };
};

const unescapeICS = value => {
  let output = "";
  for (let index = 0; index < value.length; index++) {
    if (value[index] !== "\\" || index === value.length - 1) {
      output += value[index];
      continue;
    }
    const next = value[++index];
    output += next === "n" || next === "N" ? "\n" : next;
  }
  return output;
};

const categoryValues = value => {
  const values = [];
  let current = "", escaped = false;
  for (const character of value) {
    if (escaped) { current += "\\" + character; escaped = false; }
    else if (character === "\\") escaped = true;
    else if (character === ",") { values.push(current); current = ""; }
    else current += character;
  }
  if (escaped) current += "\\";
  values.push(current);
  return values;
};

const utcInstant = parts => {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
  return date;
};

const validDate = (year, month, day) => {
  const date = utcInstant({ year, month, day, hour: 0, minute: 0, second: 0 });
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const zonedInstant = (parts, timeZone) => {
  const target = utcInstant(parts).getTime();
  const formatter = new Intl.DateTimeFormat("en-AU", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const represented = timestamp => {
    const values = {};
    formatter.formatToParts(new Date(timestamp)).forEach(part => {
      if (part.type !== "literal") values[part.type] = Number(part.value);
    });
    return utcInstant(values).getTime();
  };
  let timestamp = target;
  for (let attempt = 0; attempt < 4 && represented(timestamp) !== target; attempt++) timestamp += target - represented(timestamp);
  if (represented(timestamp) !== target) throw new Error("Invalid zoned date-time");
  return new Date(timestamp);
};

const temporal = line => {
  if (!line) return null;
  const valueType = (line.params.VALUE || "").toUpperCase();
  if (valueType && valueType !== "DATE" && valueType !== "DATE-TIME") return null;
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(line.value);
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(line.value);
  if (valueType === "DATE" ? !dateOnly : valueType === "DATE-TIME" ? !dateTime : !dateOnly && !dateTime) return null;
  const match = dateOnly || dateTime;
  const parts = {
    year: Number(match[1]), month: Number(match[2]), day: Number(match[3]),
    hour: Number(match[4] || 0), minute: Number(match[5] || 0), second: Number(match[6] || 0),
  };
  if (!validDate(parts.year, parts.month, parts.day) || parts.hour > 23 || parts.minute > 59 || parts.second > 59) return null;
  const allDay = Boolean(dateOnly);
  if (allDay || !match[7] && !line.params.TZID) return {
    allDay,
    date: `${match[1]}-${match[2]}-${match[3]}`,
    time: allDay ? "" : `${match[4]}:${match[5]}`,
  };
  let instant;
  if (match[7]) instant = utcInstant(parts);
  else instant = zonedInstant(parts, line.params.TZID);
  return {
    allDay: false,
    date: `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, "0")}-${String(instant.getDate()).padStart(2, "0")}`,
    time: `${String(instant.getHours()).padStart(2, "0")}:${String(instant.getMinutes()).padStart(2, "0")}`,
  };
};

const instant = value => {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?Z$/i.exec(value || "");
  if (!match) return "";
  const values = match.slice(1).map(Number);
  if (!validDate(values[0], values[1], values[2]) || values[3] > 23 || values[4] > 59 || (values[5] || 0) > 59) return "";
  return utcInstant({ year: values[0], month: values[1], day: values[2], hour: values[3], minute: values[4], second: values[5] || 0 }).toISOString();
};

const importedId = uid => {
  const own = uid.endsWith("@perkylater") ? uid.slice(0, -"@perkylater".length) : "";
  if (own && D.events.some(event => event.id === own)) return own;
  return "ics-" + encodeURIComponent(uid);
};

const recurrence = line => {
  if (!line) return { repeat: "None", until: "" };
  const values = {};
  for (const part of line.value.split(";")) {
    const equals = part.indexOf("=");
    if (equals < 1) return null;
    values[part.slice(0, equals).toUpperCase()] = part.slice(equals + 1).toUpperCase();
  }
  if (Object.keys(values).some(key => !["FREQ", "UNTIL", "INTERVAL"].includes(key))) return null;
  if (values.INTERVAL && Number(values.INTERVAL) !== 1) return null;
  const repeat = ({ DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly", YEARLY: "Yearly" })[values.FREQ];
  if (!repeat) return null;
  let until = "";
  if (values.UNTIL) {
    const end = temporal(contentLine("UNTIL:" + values.UNTIL));
    if (!end) return null;
    until = end.date;
  }
  return { repeat, until };
};

const importEvent = properties => {
  const first = name => properties.find(property => property.name === name);
  const uid = unescapeICS(first("UID")?.value || "").trim() || "";
  if (!uid || first("RECURRENCE-ID") || first("STATUS")?.value.toUpperCase() === "CANCELLED") return null;
  const start = temporal(first("DTSTART"));
  if (!start) return null;
  const rule = recurrence(first("RRULE"));
  if (!rule) return null;
  let id;
  try { id = importedId(uid); }
  catch { return null; }
  const existing = D.events.find(event => event.id === id) || null;
  const created = instant(first("CREATED")?.value), updated = instant(first("LAST-MODIFIED")?.value) || instant(first("DTSTAMP")?.value) || created;
  if (!updated) return null;
  const event = {
    id, title: unescapeICS(first("SUMMARY")?.value || "").trim() || "Untitled event",
    date: start.date, time: start.time, edate: "", etime: "",
    kind: "Event", repeat: rule.repeat, until: rule.until,
    notes: unescapeICS(first("DESCRIPTION")?.value || ""),
    url: first("URL")?.value.trim() || "", people: [],
    tags: properties.filter(property => property.name === "CATEGORIES").flatMap(property => categoryValues(property.value)).map(tag => unescapeICS(tag).trim()).filter(Boolean),
    created_at: created, updated_at: updated,
  };
  if (existing) {
    delete event.kind;
    delete event.people;
    if (!first("URL")) delete event.url;
    if (!properties.some(property => property.name === "CATEGORIES")) delete event.tags;
    if (!created) delete event.created_at;
  }
  const endLine = first("DTEND");
  if (endLine) {
    const end = temporal(endLine);
    if (!end || end.allDay !== start.allDay) return null;
    if (start.allDay) {
      const inclusive = add(end.date, -1);
      if (inclusive < start.date) return null;
      if (inclusive > start.date) event.edate = inclusive;
    } else {
      if (end.date < start.date || end.date === start.date && end.time < start.time) return null;
      if (end.date > start.date) event.edate = end.date;
      event.etime = end.time;
    }
  }
  const location = unescapeICS(first("LOCATION")?.value || "").trim();
  let place = null;
  if (location) {
    const currentPlace = existing?.place ? D.places.find(candidate => candidate.id === existing.place) : null;
    if (currentPlace?.name === location) event.place = currentPlace.id;
    else {
      const placeId = "ics-place-" + encodeURIComponent(uid);
      event.place = placeId;
      place = { id: placeId, name: location, contacts: [], created_at: created, updated_at: updated };
    }
  }
  return { event, place };
};

export function parseICS(text) {
  if (typeof text !== "string") throw new Error("Invalid calendar");
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events = [], places = [], seen = new Set(), components = [], nested = [];
  let properties = null, skipped = 0, calendar = false, calendarSeen = false;
  const finish = () => {
    let imported = null;
    try { imported = importEvent(properties); }
    catch { imported = null; }
    if (!imported || seen.has(imported.event.id)) skipped++;
    else {
      seen.add(imported.event.id);
      events.push(imported.event);
      if (imported.place) places.push(imported.place);
    }
    properties = null;
  };
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper.startsWith("BEGIN:")) {
      const name = upper.slice(6);
      if (name === "VCALENDAR") {
        if (calendar || properties || components.length) throw new Error("Invalid calendar");
        calendar = true; calendarSeen = true;
      } else {
        if (!calendar) throw new Error("Invalid calendar");
        if (properties) nested.push(name);
        else if (name === "VEVENT") {
          if (components.length) throw new Error("Invalid calendar");
          properties = [];
        } else components.push(name);
      }
      continue;
    }
    if (upper.startsWith("END:")) {
      const name = upper.slice(4);
      if (name === "VCALENDAR") {
        if (!calendar || properties || components.length) throw new Error("Invalid calendar");
        calendar = false;
      } else {
        if (!calendar) throw new Error("Invalid calendar");
        if (properties) {
          if (name === "VEVENT") {
            if (nested.length) throw new Error("Invalid calendar");
            finish();
          } else {
            if (nested.pop() !== name) throw new Error("Invalid calendar");
          }
        } else if (components.pop() !== name) throw new Error("Invalid calendar");
      }
      continue;
    }
    if (!properties || nested.length) continue;
    const parsed = contentLine(line);
    if (parsed) properties.push(parsed);
  }
  if (!calendarSeen || calendar || properties || components.length || nested.length) throw new Error("Invalid calendar");
  return { events, places, skipped };
}
