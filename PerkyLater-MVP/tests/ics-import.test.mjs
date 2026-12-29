import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { D, setD, fresh, mergeData } from "../js/core.js";
import { buildICSLines, parseICS } from "../js/ics.js";

const calendar = lines => ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR", ""].join("\r\n");
const localParts = date => ({
  date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
  time: `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
});

beforeEach(() => setD(fresh({})));

test("ICS import unfolds lines, decodes text, and converts exclusive all-day ends (AUD-028)", () => {
  const result = parseICS(calendar([
    "BEGIN:VEVENT",
    "UID:all-day@example.com",
    "DTSTAMP:20260301T120000Z",
    "BEGIN:VALARM", "DESCRIPTION:Not the event notes", "END:VALARM",
    "DTSTART;VALUE=DATE:20260302",
    "DTEND;VALUE=DATE:20260304",
    "SUMMARY:Team\\, planning\\; part \\\\ one",
    "  continued",
    "DESCRIPTION:First line\\nSecond line",
    "LOCATION:Room\\, A",
    "CATEGORIES:One\\,Two,Three",
    "URL:https://example.com/meeting?a=1&b=2",
    "END:VEVENT",
  ]));
  assert.equal(result.skipped, 0);
  assert.equal(result.events.length, 1);
  assert.equal(result.places.length, 1);
  const event = result.events[0];
  assert.equal(event.title, "Team, planning; part \\ one continued");
  assert.equal(event.date, "2026-03-02");
  assert.equal(event.edate, "2026-03-03");
  assert.equal(event.time, "");
  assert.equal(event.notes, "First line\nSecond line");
  assert.deepEqual(event.tags, ["One,Two", "Three"]);
  assert.equal(event.url, "https://example.com/meeting?a=1&b=2");
  assert.equal(event.updated_at, "2026-03-01T12:00:00.000Z");
  assert.equal(result.places[0].name, "Room, A");
  assert.equal(event.place, result.places[0].id);
  assert.match(event.id, /^ics-/);
  assert.ok(!event.id.includes("@"));
});

test("ICS import supports floating times and simple recurrence (AUD-028)", () => {
  const result = parseICS(calendar([
    "BEGIN:VEVENT",
    "UID:weekly@example.com",
    "DTSTAMP:20260301T120000Z",
    "DTSTART:20260302T093000",
    "DTEND:20260302T103000",
    "RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20260430",
    "SUMMARY:Weekly review",
    "END:VEVENT",
  ]));
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.events.map(event => ({
    date: event.date, time: event.time, edate: event.edate, etime: event.etime,
    repeat: event.repeat, until: event.until,
  })), [{
    date: "2026-03-02", time: "09:30", edate: "", etime: "10:30",
    repeat: "Weekly", until: "2026-04-30",
  }]);
});

test("ICS import converts UTC and named-timezone times to local wall time (AUD-028)", () => {
  const result = parseICS(calendar([
    "BEGIN:VEVENT",
    "UID:utc@example.com",
    "DTSTAMP:20260301T120000Z",
    "DTSTART:20260302T093000Z",
    "DTEND:20260302T103000Z",
    "SUMMARY:UTC",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:sydney@example.com",
    "DTSTAMP:20260301T120000Z",
    "DTSTART;TZID=Australia/Sydney:20260302T093000",
    "DTEND;TZID=Australia/Sydney:20260302T103000",
    "SUMMARY:Sydney",
    "END:VEVENT",
  ]));
  assert.equal(result.skipped, 0);
  assert.deepEqual(localParts(new Date(Date.UTC(2026, 2, 2, 9, 30))), {
    date: result.events[0].date, time: result.events[0].time,
  });
  assert.deepEqual(localParts(new Date(Date.UTC(2026, 2, 1, 22, 30))), {
    date: result.events[1].date, time: result.events[1].time,
  });
});

test("ICS import skips invalid, duplicate, cancelled, override, and unsupported-recurrence events (AUD-028)", () => {
  const result = parseICS(calendar([
    "BEGIN:VEVENT", "UID:valid@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260302T090000", "SUMMARY:Valid", "END:VEVENT",
    "BEGIN:VEVENT", "UID:valid@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260303T090000", "SUMMARY:Duplicate", "END:VEVENT",
    "BEGIN:VEVENT", "UID:bad-date@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260230T090000", "SUMMARY:Bad date", "END:VEVENT",
    "BEGIN:VEVENT", "UID:no-start@example.com", "DTSTAMP:20260301T120000Z", "SUMMARY:No start", "END:VEVENT",
    "BEGIN:VEVENT", "DTSTAMP:20260301T120000Z", "DTSTART:20260302T090000", "SUMMARY:No UID", "END:VEVENT",
    "BEGIN:VEVENT", "UID:cancelled@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260302T090000", "STATUS:CANCELLED", "SUMMARY:Cancelled", "END:VEVENT",
    "BEGIN:VEVENT", "UID:override@example.com", "DTSTAMP:20260301T120000Z", "RECURRENCE-ID:20260302T090000", "DTSTART:20260302T100000", "SUMMARY:Override", "END:VEVENT",
    "BEGIN:VEVENT", "UID:count@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260302T090000", "RRULE:FREQ=DAILY;COUNT=3", "SUMMARY:Count", "END:VEVENT",
    "BEGIN:VEVENT", "UID:interval@example.com", "DTSTAMP:20260301T120000Z", "DTSTART:20260302T090000", "RRULE:FREQ=DAILY;INTERVAL=2", "SUMMARY:Interval", "END:VEVENT",
    "BEGIN:VEVENT", "UID:timezone@example.com", "DTSTAMP:20260301T120000Z", "DTSTART;TZID=Not/AZone:20260302T090000", "SUMMARY:Timezone", "END:VEVENT",
  ]));
  assert.deepEqual(result.events.map(event => event.title), ["Valid"]);
  assert.equal(result.skipped, 9);
});

test("PerkyLater ICS round-trips preserve local-only fields, place identity, and modification time (Phase 5 audit)", () => {
  D.people.push({ id: "p1", name: "Person" });
  D.places.push({ id: "place1", name: "Office", contacts: [] });
  D.events.push({
    id: "e1", title: "Meeting", date: "2026-03-02", time: "09:00", kind: "Meeting",
    people: ["p1"], tags: ["work"], url: "https://example.com", place: "place1", notes: "Notes",
    created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-02T00:00:00.000Z",
  });
  const exported = buildICSLines({ eventIds: ["e1"], includeBirthdays: false }).join("\r\n") + "\r\n";
  assert.ok(exported.includes("LAST-MODIFIED:20260102T000000Z"));
  const unchanged = parseICS(exported);
  assert.equal(unchanged.events[0].updated_at, "2026-01-02T00:00:00.000Z");
  assert.equal(unchanged.events[0].place, "place1");
  assert.equal(unchanged.places.length, 0);
  const before = JSON.stringify(D);
  assert.deepEqual(mergeData(D, unchanged), { added: 0, updated: 0 });
  assert.equal(JSON.stringify(D), before);

  const changedText = exported.replace("SUMMARY:Meeting", "SUMMARY:Updated").replace("LAST-MODIFIED:20260102T000000Z", "LAST-MODIFIED:20260103T000000Z");
  const changed = parseICS(changedText);
  assert.equal(changed.events[0].kind, undefined);
  assert.equal(changed.events[0].people, undefined);
  assert.equal(changed.events[0].tags, undefined);
  assert.equal(changed.events[0].url, undefined);
  assert.equal(changed.events[0].created_at, undefined);
  assert.deepEqual(mergeData(D, changed), { added: 0, updated: 1 });
  assert.equal(D.events[0].title, "Updated");
  assert.equal(D.events[0].kind, "Meeting");
  assert.deepEqual(D.events[0].people, ["p1"]);
  assert.deepEqual(D.events[0].tags, ["work"]);
  assert.equal(D.events[0].url, "https://example.com");
  assert.equal(D.events[0].created_at, "2026-01-01T00:00:00.000Z");
  assert.equal(D.events[0].place, "place1");
  assert.equal(D.places.length, 1);
});

test("ICS import skips missing and invalid modification timestamps but accepts each supported alternative (PL-007)", () => {
  const result = parseICS(calendar([
    "BEGIN:VEVENT", "UID:missing@example.com", "DTSTART:20260302T090000", "SUMMARY:Missing", "END:VEVENT",
    "BEGIN:VEVENT", "UID:invalid@example.com", "DTSTAMP:not-a-time", "DTSTART:20260302T090000", "SUMMARY:Invalid", "END:VEVENT",
    "BEGIN:VEVENT", "UID:created@example.com", "CREATED:20260301T120000Z", "DTSTART:20260302T090000", "SUMMARY:Created", "END:VEVENT",
    "BEGIN:VEVENT", "UID:modified@example.com", "LAST-MODIFIED:20260302T120000Z", "DTSTART:20260302T090000", "SUMMARY:Modified", "END:VEVENT",
    "BEGIN:VEVENT", "UID:stamp@example.com", "DTSTAMP:20260303T120000Z", "DTSTART:20260302T090000", "SUMMARY:Stamp", "END:VEVENT",
  ]));
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.events.map(event => [event.title, event.updated_at]), [
    ["Created", "2026-03-01T12:00:00.000Z"],
    ["Modified", "2026-03-02T12:00:00.000Z"],
    ["Stamp", "2026-03-03T12:00:00.000Z"],
  ]);
});

test("timestamp-less same-UID changes are explicitly skipped while timestamped updates still merge (PL-007)", () => {
  D.events.push({ id: "e1", title: "Original", date: "2026-03-02", time: "09:00", updated_at: "2026-01-01T00:00:00.000Z" });
  const changed = parseICS(calendar([
    "BEGIN:VEVENT", "UID:e1@perkylater", "DTSTART:20260302T090000", "SUMMARY:Changed without a timestamp", "END:VEVENT",
  ]));
  assert.equal(changed.skipped, 1);
  assert.equal(changed.events.length, 0);
  assert.deepEqual(mergeData(D, changed), { added: 0, updated: 0 });
  assert.equal(D.events[0].title, "Original");
  const valid = parseICS(calendar([
    "BEGIN:VEVENT", "UID:e1@perkylater", "LAST-MODIFIED:20260103T000000Z", "DTSTART:20260302T090000", "SUMMARY:Updated", "END:VEVENT",
  ]));
  assert.equal(valid.skipped, 0);
  assert.deepEqual(mergeData(D, valid), { added: 0, updated: 1 });
  assert.equal(D.events[0].title, "Updated");
});

test("ICS import rejects malformed calendars and preserves existing PerkyLater export IDs", () => {
  assert.throws(() => parseICS("not a calendar"), /calendar/i);
  assert.throws(() => parseICS("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nEND:VCALENDAR"), /calendar/i);
  assert.throws(() => parseICS("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART;VALUE=DATE:20260302\r\nEND:VEVENT"), /calendar/i);
  assert.throws(() => parseICS("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:outside\r\nDTSTART;VALUE=DATE:20260302\r\nEND:VEVENT"), /calendar/i);
  assert.throws(() => parseICS("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART;VALUE=DATE:20260302\r\nEND:VCALENDAR\r\nEND:VEVENT"), /calendar/i);
  assert.throws(() => parseICS("BEGIN:VCALENDAR\r\nBEGIN:VTIMEZONE\r\nBEGIN:VEVENT\r\nUID:nested\r\nDTSTART;VALUE=DATE:20260302\r\nEND:VEVENT\r\nEND:VTIMEZONE\r\nEND:VCALENDAR"), /calendar/i);
  D.events.push({ id: "local-<id>", title: "Existing" });
  const own = parseICS(calendar([
    "BEGIN:VEVENT", "UID:local-<id>@perkylater", "DTSTAMP:20260301T120000Z", "DTSTART;VALUE=DATE:20260302", "SUMMARY:Existing", "END:VEVENT",
  ]));
  assert.equal(own.events[0].id, "local-<id>");
  const external = parseICS(calendar([
    "BEGIN:VEVENT", "UID:\"><img src=x onerror=alert(1)>", "DTSTAMP:20260301T120000Z", "DTSTART;VALUE=DATE:20260302", "SUMMARY:Safe", "END:VEVENT",
  ]));
  assert.match(external.events[0].id, /^ics-[A-Za-z0-9%._~!$&'()*+,;=:-]+$/);
  assert.ok(!external.events[0].id.includes("<"));
  assert.ok(!external.events[0].id.includes('"'));
});
