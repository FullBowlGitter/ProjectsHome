import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, beforeEach } from "node:test";
import { D, setD, fresh, clearUndo } from "../js/core.js";
import { A, openEntity } from "../js/views.js";
import { closeSheet } from "../js/ui.js";
import { buildICSLines, parseICS } from "../js/ics.js";
import { storageMock } from "./storage-mock.mjs";

const decode = value => String(value ?? "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

class FakeElement {
  constructor(doc, tagName, parseHTML = false) {
    this.ownerDocument = doc;
    this.tagName = tagName.toUpperCase();
    this.parseHTML = parseHTML;
    this.id = "";
    this.className = "";
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this.children = [];
    this.parentNode = null;
    this.isConnected = false;
    this.disabled = false;
    this.checked = false;
    this.value = "";
    this.tabIndex = 0;
    this._innerHTML = "";
    this.textContent = "";
    this.classList = {
      add: (...names) => {
        const values = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach(name => values.add(name));
        this.className = [...values].join(" ");
      },
      remove: (...names) => {
        this.className = this.className.split(/\s+/).filter(name => name && !names.includes(name)).join(" ");
      },
      contains: name => this.className.split(/\s+/).includes(name),
      toggle: (name, force) => {
        const enabled = force === undefined ? !this.classList.contains(name) : force;
        if (enabled) this.classList.add(name); else this.classList.remove(name);
        return enabled;
      },
    };
  }
  get firstElementChild() { return this.children[0] || null; }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(value) {
    this._innerHTML = String(value);
    if (!this.parseHTML) return;
    this.children = [];
    const wrapped = this._innerHTML.startsWith("<div>") && this._innerHTML.endsWith("</div>");
    const target = wrapped ? new FakeElement(this.ownerDocument, "div") : this;
    if (wrapped) {
      target._innerHTML = this._innerHTML.slice(5, -6);
      this.append(target);
    }
    if (/<h2(?:\s[^>]*)?>/.test(target._innerHTML)) target.append(new FakeElement(this.ownerDocument, "h2"));
    for (const match of target._innerHTML.matchAll(/<(input|button|summary|select|textarea|div)\b([^>]*)>/g)) {
      const element = new FakeElement(this.ownerDocument, match[1]), attributes = match[2];
      const attribute = name => attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
      element.id = decode(attribute("id") || "");
      element.className = decode(attribute("class") || "");
      if (attribute("value") !== undefined) element.value = decode(attribute("value"));
      if (attribute("data-ics-kind") !== undefined) element.dataset.icsKind = decode(attribute("data-ics-kind"));
      if (attribute("data-workout-id") !== undefined) element.dataset.workoutId = decode(attribute("data-workout-id"));
      if (attribute("data-routine-id") !== undefined) element.dataset.routineId = decode(attribute("data-routine-id"));
      if (attribute("aria-pressed") !== undefined) element.setAttribute("aria-pressed", attribute("aria-pressed"));
      if (element.tagName === "INPUT" && /type="checkbox"/.test(attributes)) element.checked = /(?:^|\s)checked(?:\s|=|$)/.test(attributes);
      if (element.tagName === "SUMMARY") {
        const content = target._innerHTML.match(new RegExp(`<summary\\b[^>]*\\bid="${element.id}"[^>]*>([\\s\\S]*?)</summary>`));
        element.textContent = decode(content?.[1].replace(/<[^>]*>/g, "") || "");
      }
      target.append(element);
    }
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      node.isConnected = true;
      this.children.push(node);
    }
  }
  remove() {
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null;
    this.isConnected = false;
  }
  contains(element) { return element === this || this.children.some(child => child.contains(element)); }
  descendants() { return this.children.flatMap(child => [child, ...child.descendants()]); }
  querySelector(selector) {
    return this.descendants().find(element => selector.startsWith("#") ? element.id === selector.slice(1) : selector === "h2" ? element.tagName === "H2" : selector === ".sheet" ? element.classList.contains("sheet") : false) || null;
  }
  querySelectorAll(selector) {
    if (selector === "[data-ics-kind]") return this.descendants().filter(element => element.dataset.icsKind !== undefined);
    if (selector === "[data-workout-id]") return this.descendants().filter(element => element.dataset.workoutId !== undefined);
    if (selector === "input,button") return this.descendants().filter(element => ["INPUT", "BUTTON"].includes(element.tagName));
    return [];
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  addEventListener(type, handler) { (this.listeners[type] || (this.listeners[type] = [])).push(handler); }
  removeEventListener(type, handler) { this.listeners[type] = (this.listeners[type] || []).filter(candidate => candidate !== handler); }
  dispatch(type) {
    const event = { target: this }, pending = [];
    let current = this;
    while (current) {
      const property = current[`on${type}`];
      if (typeof property === "function") pending.push(property.call(current, event));
      for (const handler of current.listeners[type] || []) pending.push(handler.call(current, event));
      current = current.parentNode;
    }
    return Promise.all(pending);
  }
  focus() { this.ownerDocument.activeElement = this; }
  click() { if (!this.disabled) return this.onclick?.({ target: this }); }
}

function makeHarness() {
  const blobs = [], downloads = [];
  const doc = {
    activeElement: null,
    createElement(tag) {
      if (tag === "a") return { click() { downloads.push({ filename: this.download, blob: blobs[Number(this.href.slice(5)) - 1] }); } };
      return new FakeElement(this, tag, true);
    },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.body = new FakeElement(doc, "body");
  doc.body.isConnected = true;
  const fab = new FakeElement(doc, "button"), toast = new FakeElement(doc, "div");
  fab.id = "fab"; toast.id = "toast";
  doc.body.append(fab, toast);
  const all = root => [root, ...root.children.flatMap(all)];
  doc.querySelector = selector => all(doc.body).find(element => element !== doc.body && (selector.startsWith("#") ? element.id === selector.slice(1) : selector === ".sheet" ? element.classList.contains("sheet") : false)) || null;
  doc.querySelectorAll = selector => selector === "#askov,#rec,.sheet" ? all(doc.body).filter(element => element.id === "askov" || element.id === "rec" || element.classList.contains("sheet")) : [];
  doc.contains = element => doc.body.contains(element);
  const storage = storageMock();
  class BlobMock { constructor(parts, options) { this.parts = parts; this.options = options; } }
  const url = {
    createObjectURL(blob) { blobs.push(blob); return `blob:${blobs.length}`; },
    revokeObjectURL() {},
  };
  return { doc, blobs, downloads, storage, BlobMock, url, toast };
}

async function withGlobals(values, run) {
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  try { return await run(); } finally {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    }
  }
}

async function withHarness(run) {
  const harness = makeHarness();
  return withGlobals({
    document: harness.doc,
    localStorage: harness.storage,
    navigator: {},
    Blob: harness.BlobMock,
    URL: harness.url,
    setTimeout: () => 1,
    clearTimeout: () => {},
  }, async () => {
    try { return await run(harness); } finally { closeSheet(); }
  });
}

const kindButton = (doc, kind) => doc.querySelector(".sheet").querySelectorAll("[data-ics-kind]").find(button => button.dataset.icsKind === kind);
const downloadedText = download => download.blob.parts.join("");

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
});

test("bulk ICS sheet persists filters, preserves chip focus, and downloads only matching events (AUD-009)", async () => {
  await withHarness(async harness => {
    D.events.push(
      { id: "e1", title: "Meeting", date: "2026-03-01", kind: "Meeting" },
      { id: "e2", title: "Other", date: "2026-03-05", kind: "Event" },
      { id: "e3", title: "Travel", date: "2026-03-10", kind: "Travel" },
    );
    D.people.push({ id: "p1", name: "Sam", birthday: "1990-05-20" });
    A.ics();
    const sheet = harness.doc.querySelector(".sheet");
    assert.equal(sheet.dataset.tag, "ics-export");
    assert.equal(D.settings.icsExport, undefined);
    assert.ok(sheet.innerHTML.includes("filtered by their start date"));
    const from = harness.doc.querySelector("#ics-from"), to = harness.doc.querySelector("#ics-to");
    from.value = "2026-03-01"; await from.dispatch("change");
    assert.equal(sheet.dataset.dirty, undefined);
    to.value = "2026-03-05"; await to.dispatch("change");
    assert.equal(sheet.dataset.dirty, undefined);
    const meeting = kindButton(harness.doc, "Meeting");
    harness.doc.activeElement = meeting;
    await meeting.click();
    assert.equal(harness.doc.activeElement, meeting);
    assert.equal(meeting.getAttribute("aria-pressed"), "true");
    assert.equal(harness.doc.querySelector("#ics-kinds-summary").textContent, "Meeting");
    const birthdays = harness.doc.querySelector("#ics-birthdays");
    birthdays.checked = false; await birthdays.dispatch("change");
    assert.equal(sheet.dataset.dirty, undefined);
    assert.deepEqual(D.settings.icsExport, { dateFrom: "2026-03-01", dateTo: "2026-03-05", kinds: ["Meeting"], includeBirthdays: false });
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 1);
    assert.equal(harness.downloads[0].filename, "perkylater-calendar.ics");
    const text = downloadedText(harness.downloads[0]);
    assert.ok(text.includes("UID:e1@perkylater"));
    assert.ok(!text.includes("UID:e2@perkylater"));
    assert.ok(!text.includes("UID:e3@perkylater"));
    assert.ok(!text.includes("UID:birthday-p1@perkylater"));
    assert.ok(text.endsWith("\r\n"));
    assert.equal(harness.doc.querySelector(".sheet"), null);
    A.ics();
    assert.equal(harness.doc.querySelector("#ics-from").value, "2026-03-01");
    assert.equal(harness.doc.querySelector("#ics-to").value, "2026-03-05");
    assert.equal(harness.doc.querySelector("#ics-birthdays").checked, false);
    assert.equal(harness.doc.querySelector("#ics-kinds-summary").textContent, "Meeting");
    assert.equal(kindButton(harness.doc, "Meeting").getAttribute("aria-pressed"), "true");
    await kindButton(harness.doc, "").click();
    assert.deepEqual(D.settings.icsExport.kinds, []);
    assert.equal(harness.doc.querySelector("#ics-kinds-summary").textContent, "All");
  });
});

test("bulk ICS sheet rejects reversed and empty exports without downloading or closing (AUD-009)", async () => {
  await withHarness(async harness => {
    D.events.push({ id: "e1", title: "Meeting", date: "2026-03-01", kind: "Meeting" });
    A.ics();
    const from = harness.doc.querySelector("#ics-from"), to = harness.doc.querySelector("#ics-to");
    from.value = "2026-03-10"; to.value = "2026-03-01";
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 0);
    assert.equal(harness.toast.textContent, "From date must be on or before to date");
    assert.ok(harness.doc.querySelector(".sheet"));
    from.value = "2027-01-01"; to.value = "2027-12-31";
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 0);
    assert.equal(harness.toast.textContent, "No events match these filters");
    assert.ok(harness.doc.querySelector(".sheet"));
    assert.equal(D.events.length, 1);
  });
});

test("bulk ICS sheet does not clear an invalid saved date into an unfiltered export (FULL-001)", async () => {
  await withHarness(async harness => {
    D.events.push(
      { id: "inside", title: "Inside", date: "2026-03-01", kind: "Event" },
      { id: "outside", title: "Outside", date: "2027-01-01", kind: "Event" },
    );
    D.settings.icsExport = { dateFrom: "not-a-date", dateTo: "2026-12-31", kinds: [], includeBirthdays: false };
    A.ics();
    const from = harness.doc.querySelector("#ics-from");
    from.value = "";
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 0);
    assert.equal(D.settings.icsExport.dateFrom, "not-a-date");
    assert.equal(harness.toast.textContent, "Re-enter or clear the calendar export dates");
    assert.ok(harness.doc.querySelector(".sheet"));
    from.value = "2026-03-01";
    await from.dispatch("change");
    assert.equal(D.settings.icsExport.dateFrom, "2026-03-01");
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 1);
    const text = downloadedText(harness.downloads[0]);
    assert.ok(text.includes("UID:inside@perkylater"));
    assert.ok(!text.includes("UID:outside@perkylater"));
    D.settings.icsExport = { dateFrom: 42, dateTo: "", kinds: [], includeBirthdays: false };
    A.ics();
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 1);
    assert.equal(D.settings.icsExport.dateFrom, 42);
    assert.equal(harness.toast.textContent, "Re-enter or clear the calendar export dates");
  });
});

test("bulk ICS storage failure blocks download and Retry commits preferences first (PL-005)", async () => {
  await withHarness(async harness => {
    D.events.push({ id: "e1", title: "Meeting", date: "2026-03-01", kind: "Meeting" });
    A.ics();
    const sheet = harness.doc.querySelector(".sheet");
    harness.doc.querySelector("#ics-from").value = "2026-03-01";
    const setItem = harness.storage.setItem;
    harness.storage.setItem = () => { throw new Error("Quota exceeded"); };
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 0);
    assert.equal(harness.doc.querySelector(".sheet"), sheet);
    assert.equal(sheet.dataset.dirty, "1");
    assert.equal(sheet.dataset.saving, undefined);
    assert.equal(harness.storage.values.size, 0);
    assert.ok(harness.doc.querySelector("#unsaved"));
    assert.notEqual(harness.toast.textContent, "Calendar export downloaded");
    harness.storage.setItem = setItem;
    const panel = harness.doc.querySelector("#unsaved");
    await panel.children[1].children[0].onclick();
    assert.equal(harness.doc.querySelector("#unsaved"), null);
    assert.equal(sheet.dataset.dirty, undefined);
    assert.equal(harness.downloads.length, 0);
    assert.deepEqual(D.settings.icsExport, { dateFrom: "2026-03-01", dateTo: "", kinds: [], includeBirthdays: true });
    await harness.doc.querySelector("#ics-download").click();
    assert.equal(harness.downloads.length, 1);
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.toast.textContent, "Calendar export downloaded");
  });
});

test("event detail exports one stable UID and refuses an empty parked export (AUD-009)", async () => {
  await withHarness(async harness => {
    D.events.push(
      { id: "e1", title: "Meeting", date: "2026-03-01", kind: "Meeting", people: [] },
      { id: "e2", title: "Other", date: "2026-03-02", kind: "Event", people: [] },
    );
    D.people.push({ id: "p1", name: "Sam", birthday: "1990-05-20" });
    openEntity("events", "e1");
    assert.ok(harness.doc.querySelector(".sheet").innerHTML.includes("Export .ics"));
    harness.doc.querySelector("#icsone").click();
    assert.equal(harness.downloads.length, 1);
    assert.equal(harness.downloads[0].filename, "perkylater-event.ics");
    const text = downloadedText(harness.downloads[0]);
    assert.ok(text.includes("UID:e1@perkylater"));
    assert.ok(!text.includes("UID:e2@perkylater"));
    assert.ok(!text.includes("UID:birthday-p1@perkylater"));
    closeSheet();
    D.events[0].parked = true;
    openEntity("events", "e1");
    harness.doc.querySelector("#icsone").click();
    assert.equal(harness.downloads.length, 1);
    assert.equal(harness.toast.textContent, "No exportable event was found");
  });
});

test("ICS export escapes own UIDs and preserves their exact IDs on reimport (final audit)", () => {
  const id = "local\\,one\nX-INJECTED:yes";
  D.events.push({ id, title: "Safe", date: "2026-03-01" });
  const exported = buildICSLines({ eventIds: [id], includeBirthdays: false }).join("\r\n") + "\r\n";
  assert.equal(exported.includes("\r\nX-INJECTED:yes"), false);
  const parsed = parseICS(exported);
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].id, id);
});

test("ICS export omits malformed temporal fields instead of emitting injected lines (final audit)", () => {
  D.events.push(
    { id: "good", title: "Good", date: "2026-03-01" },
    { id: "bad-date", title: "Bad", date: "2026-02-30" },
    { id: "bad-time", title: "Bad", date: "2026-03-01", time: "09:00\r\nX-INJECTED:yes" },
    { id: "bad-until", title: "Bad", date: "2026-03-01", repeat: "Daily", until: "2026-03-02\r\nX-INJECTED:yes" },
    { id: "bad-end", title: "Bad", date: "2026-03-01", edate: "2026-03-02\r\nX-INJECTED:yes" },
  );
  D.people.push({ id: "bad-birthday", name: "Bad", birthday: "2026-02-30" });
  const lines = buildICSLines({ includeBirthdays: true });
  assert.deepEqual(lines.filter(line => line.startsWith("UID:")), ["UID:good@perkylater"]);
  assert.equal(lines.some(line => line.includes("X-INJECTED")), false);
});

test("ICS generation fails closed for invalid filter dates including birthdays (FULL-001)", () => {
  D.events.push({ id: "event", title: "Event", date: "2026-03-01" });
  D.people.push({ id: "person", name: "Sam", birthday: "1990-05-20" });
  for (const filter of [
    { dateFrom: "not-a-date" },
    { dateFrom: "2026-02-30" },
    { dateTo: "2026-13-01" },
    { dateFrom: 42 },
    { dateTo: {} },
  ]) {
    const lines = buildICSLines({ ...filter, includeBirthdays: true });
    assert.equal(lines.includes("BEGIN:VEVENT"), false, JSON.stringify(filter));
    assert.equal(lines.includes("BEGIN:VCALENDAR"), true);
    assert.equal(lines.includes("END:VCALENDAR"), true);
  }
  const empty = buildICSLines({ dateFrom: "", dateTo: null, includeBirthdays: true });
  assert.equal(empty.includes("UID:event@perkylater"), true);
  assert.equal(empty.includes("UID:birthday-person@perkylater"), true);
});

test("event edit and ICS filter controls retain accessible wiring and target sizes (AUD-009)", () => {
  const source = readFileSync(new URL("../js/views.js", import.meta.url), "utf8"), css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.equal((source.match(/if\(\$\("#icsone"\)\)\$\("#icsone"\)\.onclick=\(\)=>exportSingleEventICS\(id\);/g) || []).length, 2);
  assert.ok(source.includes('extra+=`<div class="row"><button type="button" class="sm" id="icsone">Export .ics</button></div>`'));
  assert.ok(source.includes("ics:exportCalendarSheet"));
  assert.ok(source.includes('aria-labelledby="ics-kinds-label"'));
  const chips = css.match(/\.ics-kinds \.mchip\{([^}]*)\}/);
  assert.ok(chips);
  assert.match(chips[1], /min-width:44px/);
  assert.match(chips[1], /min-height:44px/);
});

test("exercise history opens the selected workout with rest controls (AUD-027)", async () => {
  await withHarness(async harness => {
    D.routines.push({ id: "r1", title: "Strength", ex: [{ n: "Squat", note: "Brace", s: 3, r: 5, w: 80 }] });
    D.workouts.push({ id: "w1", routine: "r1", exercise: "Strength", date: "2026-01-01", session: [{ n: "Squat", note: "Felt strong", sets: [{ r: 5, w: 100 }] }] });
    A.exh({ n: "Squat" });
    const row = harness.doc.querySelector(".sheet").querySelectorAll("[data-workout-id]")[0];
    assert.ok(row);
    assert.equal(row.dataset.workoutId, "w1");
    assert.equal(row.dataset.routineId, "r1");
    row.click();
    const sheet = harness.doc.querySelector(".sheet");
    assert.ok(sheet.innerHTML.includes("Edit Strength"));
    assert.ok(sheet.innerHTML.includes('id="rest-add"'));
    assert.ok(sheet.innerHTML.includes('id="rest-stop"'));
    assert.equal(typeof harness.doc.querySelector("#rest-add").onclick, "function");
    assert.equal(typeof harness.doc.querySelector("#rest-stop").onclick, "function");
  });
});
