import { D } from "./model.js";
import { add } from "./dates.js";
import { normRepeat } from "./recurrence.js";

const icsEscape = value => String(value || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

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

export function buildICSLines(filter = {}) {
  const options = filter && typeof filter === "object" ? filter : {};
  const eventIds = Array.isArray(options.eventIds) && options.eventIds.length ? options.eventIds : null;
  const kinds = Array.isArray(options.kinds) && options.kinds.length ? options.kinds : null;
  const dateFrom = typeof options.dateFrom === "string" ? options.dateFrom : "";
  const dateTo = typeof options.dateTo === "string" ? options.dateTo : "";
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Perkylate//Personal Calendar//EN", "CALSCALE:GREGORIAN"];
  const addEvent = (uid, title, start, extra = [], startTime = "", end = "", endTime = "") => {
    if (!start) return;
    const dateTime = (date, time) => date.replace(/-/g, "") + (time ? "T" + time.replace(/:/g, "") + "00" : "");
    const startLine = startTime ? "DTSTART:" + dateTime(start, startTime) : "DTSTART;VALUE=DATE:" + dateTime(start, "");
    const endLine = end ? (startTime ? "DTEND:" + dateTime(end, endTime || "23:59") : "DTEND;VALUE=DATE:" + dateTime(end, "")) : "";
    lines.push("BEGIN:VEVENT", "UID:" + uid + "@perkylate", "DTSTAMP:" + stamp, startLine, ...(endLine ? [endLine] : []), "SUMMARY:" + icsEscape(title), ...extra, "END:VEVENT");
  };
  D.events.filter(event => {
    if (event.parked) return false;
    if (eventIds && !eventIds.includes(event.id)) return false;
    if (dateFrom && event.date < dateFrom) return false;
    if (dateTo && event.date > dateTo) return false;
    if (kinds && !kinds.includes(event.kind || "Event")) return false;
    return true;
  }).forEach(event => {
    const extra = [], repeat = normRepeat(event.repeat);
    if (repeat !== "none") {
      const frequency = ({ daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" })[repeat];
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
  if (options.includeBirthdays !== false && !eventIds) {
    D.people.filter(person => person.birthday).forEach(person => addEvent("birthday-" + person.id, (person.nickname || person.name) + " birthday", person.birthday, ["RRULE:FREQ=YEARLY"]));
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldICSLine);
}

export function buildSingleEventICS(eventId) {
  return buildICSLines({ eventIds: [eventId], includeBirthdays: false });
}
