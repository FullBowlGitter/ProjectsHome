import assert from "node:assert/strict";
import { test, beforeEach } from "node:test";
import { D, setD, fresh, clearUndo, pushUndo, SCHEMA_VERSION, K } from "../js/core.js";
import { A, goTab, importCalendar } from "../js/views.js";
import { saveBeforeImport, getBeforeImport } from "../js/state.js";
import { undoDepth } from "../js/undo.js";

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
    this.children = [];
    this.parentNode = null;
    this.isConnected = false;
    this.disabled = false;
    this.hidden = false;
    this.tabIndex = 0;
    this.value = "";
    this.scrollTop = 0;
    this._innerHTML = "";
    this._textContent = "";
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
        if (this === doc.documentElement && name === "dk") doc.operations.push("theme");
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
    if (this.id === "main") this.ownerDocument.operations.push("render");
    if (!this.parseHTML) return;
    this.children = [];
    const wrapped = this._innerHTML.startsWith("<div>") && this._innerHTML.endsWith("</div>");
    const target = wrapped ? new FakeElement(this.ownerDocument, "div") : this;
    if (wrapped) {
      target._innerHTML = this._innerHTML.slice(5, -6);
      this.append(target);
    }
    if (/<h2(?:\s[^>]*)?>/.test(target._innerHTML)) target.append(new FakeElement(this.ownerDocument, "h2"));
    for (const match of target._innerHTML.matchAll(/<(button|input|textarea|select)\b[^>]*\bid="([^"]+)"[^>]*>/g)) {
      const element = new FakeElement(this.ownerDocument, match[1]);
      element.id = match[2];
      target.append(element);
    }
  }
  get textContent() { return this._textContent; }
  set textContent(value) {
    this._textContent = String(value);
    if (this.id === "toast") this.ownerDocument.operations.push("toast");
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentNode = this;
      node.isConnected = true;
      this.children.push(node);
    }
  }
  remove() {
    if (this.classList.contains("sheet")) this.ownerDocument.operations.push("sheet-close");
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(child => child !== this);
    this.parentNode = null;
    this.isConnected = false;
  }
  contains(element) {
    return element === this || this.children.some(child => child.contains(element));
  }
  querySelector(selector) {
    const match = element => selector.startsWith("#") ? element.id === selector.slice(1) : selector === "h2" ? element.tagName === "H2" : selector === ".sheet" ? element.classList.contains("sheet") : false;
    for (const child of this.children) {
      if (match(child)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  querySelectorAll() { return []; }
  addEventListener() {}
  removeEventListener() {}
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "id") this.id = String(value);
  }
  removeAttribute(name) { delete this.attributes[name]; }
  focus() { this.ownerDocument.activeElement = this; }
  click() {
    if (this.disabled) return undefined;
    return this.onclick?.({ target: this });
  }
  closest() { return null; }
}

function makeHarness() {
  const operations = [], values = new Map(), writes = [];
  const doc = {
    operations,
    activeElement: null,
    title: "",
    createElement(tag) { return new FakeElement(this, tag, true); },
    addEventListener() {},
    removeEventListener() {},
  };
  doc.documentElement = new FakeElement(doc, "html");
  doc.documentElement.isConnected = true;
  doc.body = new FakeElement(doc, "body");
  doc.body.isConnected = true;
  const all = root => [root, ...root.children.flatMap(all)];
  doc.querySelector = selector => all(doc.body).find(element => element !== doc.body && (selector.startsWith("#") ? element.id === selector.slice(1) : selector === ".sheet" ? element.classList.contains("sheet") : false)) || null;
  doc.querySelectorAll = selector => selector === "#askov,#rec,.sheet" ? all(doc.body).filter(element => element.id === "askov" || element.id === "rec" || element.classList.contains("sheet")) : [];
  doc.contains = element => doc.body.contains(element) || doc.documentElement.contains(element);
  const main = new FakeElement(doc, "main"), nav = new FakeElement(doc, "nav"), fab = new FakeElement(doc, "button"), toast = new FakeElement(doc, "div"), box = new FakeElement(doc, "textarea");
  main.id = "main"; nav.id = "nav"; fab.id = "fab"; toast.id = "toast"; box.id = "bk";
  doc.body.append(main, nav, fab, toast, box);
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) {
      values.set(key, String(value));
      writes.push(key);
      operations.push(key === K + "-before-import" ? "safety-copy" : key === K ? "save" : "storage");
    },
    removeItem(key) { values.delete(key); },
  };
  return { doc, main, nav, fab, toast, box, storage, operations, writes, values };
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
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    setTimeout: () => 1,
    clearTimeout: () => {},
  }, async () => {
    goTab("more");
    harness.operations.length = 0;
    harness.writes.length = 0;
    return run(harness);
  });
}

async function openMergePreview(harness, incoming) {
  harness.box.value = JSON.stringify({ schema_version: SCHEMA_VERSION, data: incoming });
  const restoring = A.restore();
  const confirmation = harness.doc.querySelector("#askov");
  assert.ok(confirmation);
  confirmation.querySelector("#ay").click();
  await restoring;
  const preview = harness.doc.querySelector(".sheet");
  assert.ok(preview);
  assert.equal(preview.dataset.tag, "merge-preview");
  return preview;
}

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
});

test("merge preview renders escaped actual changes, caps each section, and states unchanged and deletion behavior (AUD-008)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "update", title: "Before", done: false, updated_at: "2026-01-01" });
    D.habits.push({ id: "habit", title: "Habit", log: ["b"], rest: [], updated_at: "2026-02-01" });
    const tasks = Array.from({ length: 25 }, (_, index) => ({ id: `added-${index}`, title: index === 0 ? "<img src=x onerror=alert(1)>" : `Task ${index}`, updated_at: "2026-01-01" }));
    tasks.push({ id: "update", title: "<After>", done: true, updated_at: "2026-02-01" });
    const incoming = fresh({
      tasks,
      habits: [{ id: "habit", title: "Incoming habit", log: ["a"], rest: ["x"], updated_at: "2026-01-01" }],
    });
    const before = JSON.stringify(D);
    const preview = await openMergePreview(harness, incoming), html = preview.innerHTML;
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
    assert.ok(html.includes("Added (25)"));
    assert.ok(html.includes("Updated (1)"));
    assert.ok(html.includes("Log Merged (1)"));
    assert.ok(html.includes("0 unchanged. Merge does not delete records."));
    assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("title:"));
    assert.ok(html.includes("&quot;Before&quot;"));
    assert.ok(html.includes("&quot;&lt;After&gt;&quot;"));
    assert.ok(html.includes("log:"));
    assert.ok(html.includes("[&quot;a&quot;,&quot;b&quot;]"));
    const added = html.split("<h3>Added (25)</h3>")[1].split("<h3>Updated (1)</h3>")[0];
    assert.equal((added.match(/<li>/g) || []).length, 20);
    assert.ok(added.includes("…and 5 more"));
    assert.ok(!added.includes("Task 20"));
    harness.doc.querySelector("#cn").click();
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
  });
});

test("merge confirmation takes one safety copy, prevents duplicate submission, and commits in order (AUD-008)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false, updated_at: "2026-01-01" });
    const incoming = fresh({ tasks: [{ id: "incoming", title: "Incoming", done: false, updated_at: "2026-01-01" }] });
    const before = JSON.stringify(D);
    await openMergePreview(harness, incoming);
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
    const confirm = harness.doc.querySelector("#sv"), cancel = harness.doc.querySelector("#cn");
    const first = confirm.onclick(), second = confirm.onclick();
    assert.equal(confirm.disabled, true);
    assert.equal(cancel.disabled, true);
    assert.equal(JSON.stringify(D), before);
    assert.deepEqual(harness.writes, [K + "-before-import"]);
    await Promise.all([first, second]);
    assert.deepEqual(harness.writes, [K + "-before-import", K]);
    assert.deepEqual(harness.operations, ["safety-copy", "save", "theme", "sheet-close", "render", "toast"]);
    assert.deepEqual(D.tasks.map(task => task.id), ["local", "incoming"]);
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(JSON.parse(harness.values.get(K + "-before-import")).data.tasks.length, 1);
    assert.deepEqual(JSON.parse(harness.values.get(K)).data.tasks.map(task => task.id), ["local", "incoming"]);
    assert.match(harness.toast.textContent, /Merged: 1 added, 0 updated/);
  });
});

test("merge confirmation holds success and avoids duplicate work when the main save fails (PL-005)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false, updated_at: "2026-01-01" });
    const incoming = fresh({ tasks: [{ id: "incoming", title: "Incoming", done: false, updated_at: "2026-01-01" }] });
    await openMergePreview(harness, incoming);
    const confirm = harness.doc.querySelector("#sv"), cancel = harness.doc.querySelector("#cn"), preview = harness.doc.querySelector(".sheet");
    const original = rejectMainSave(harness);
    assert.equal(await confirm.onclick(), false);
    assert.deepEqual(D.tasks.map(task => task.id), ["local", "incoming"]);
    assert.equal(harness.values.has(K), false);
    assert.equal(harness.values.has(K + "-before-import"), true);
    assert.equal(harness.doc.querySelector(".sheet"), preview);
    assert.equal(preview.dataset.saving, undefined);
    assert.equal(confirm.disabled, false);
    assert.equal(cancel.disabled, false);
    assert.ok(harness.doc.querySelector("#unsaved"));
    assert.equal(harness.toast.textContent.startsWith("Merged:"), false);
    assert.deepEqual(harness.writes, [K + "-before-import"]);
    harness.storage.setItem = original;
    assert.equal(await confirm.onclick(), true);
    assert.deepEqual(harness.writes, [K + "-before-import", K]);
    assert.deepEqual(D.tasks.map(task => task.id), ["local", "incoming"]);
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.doc.querySelector("#unsaved"), null);
    assert.match(harness.toast.textContent, /Merged: 1 added, 0 updated/);
  });
});

test("cancelling merge preview closes without a safety copy or data mutation (AUD-008)", async () => {
  await withHarness(async harness => {
    const incoming = fresh({ tasks: [{ id: "incoming", title: "Incoming" }] }), before = JSON.stringify(D);
    await openMergePreview(harness, incoming);
    harness.doc.querySelector("#cn").click();
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
    assert.deepEqual(harness.operations, ["sheet-close"]);
  });
});

test("calendar import previews events and places before one confirmed safety-copy merge (AUD-028)", async () => {
  await withHarness(async harness => {
    const before = JSON.stringify(D);
    const text = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      "UID:calendar@example.com", "DTSTAMP:20260301T120000Z",
      "DTSTART:20260302T093000", "DTEND:20260302T103000",
      "SUMMARY:<img src=x onerror=alert(1)>", "LOCATION:Room\\, A",
      "END:VEVENT", "BEGIN:VEVENT", "UID:unsupported@example.com", "DTSTAMP:20260301T120000Z",
      "DTSTART:20260302T090000", "RRULE:FREQ=DAILY;COUNT=2", "SUMMARY:Skip",
      "END:VEVENT", "BEGIN:VEVENT", "UID:timestamp-less@example.com",
      "DTSTART:20260302T090000", "SUMMARY:No modification timestamp",
      "END:VEVENT", "END:VCALENDAR", "",
    ].join("\r\n");
    assert.equal(importCalendar(text), true);
    const preview = harness.doc.querySelector(".sheet");
    assert.equal(preview.dataset.tag, "merge-preview");
    assert.ok(preview.innerHTML.includes("Added (2)"));
    assert.ok(preview.innerHTML.includes("&lt;img src=x onerror=alert(1)&gt;"));
    assert.ok(!preview.innerHTML.includes("<img src=x"));
    assert.equal(harness.toast.textContent, "2 invalid or unsupported calendar events were skipped");
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
    await harness.doc.querySelector("#sv").onclick();
    assert.equal(D.events.length, 1);
    assert.equal(D.events[0].title, "<img src=x onerror=alert(1)>");
    assert.equal(D.events[0].time, "09:30");
    assert.equal(D.places.length, 1);
    assert.equal(D.places[0].name, "Room, A");
    assert.equal(D.events[0].place, D.places[0].id);
    assert.deepEqual(harness.writes, [K + "-before-import", K]);
    assert.equal(JSON.parse(harness.values.get(K + "-before-import")).data.events.length, 0);
    assert.match(harness.toast.textContent, /Merged: 2 added, 0 updated/);
  });
});

test("calendar import rejects malformed and empty files without opening a merge (AUD-028)", async () => {
  await withHarness(async harness => {
    const before = JSON.stringify(D);
    importCalendar("not a calendar");
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.toast.textContent, "That file is not a valid iCalendar calendar");
    importCalendar("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.toast.textContent, "No valid events were found in that calendar");
    importCalendar(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:boundary@example.com", "DTSTAMP:20260301T120000Z", "DTSTART;VALUE=DATE:01000101", "SUMMARY:Boundary", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"));
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.toast.textContent, "That calendar contains unsupported event data");
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
  });
});

test("calendar import reports the skipped count when every event lacks a modification timestamp (PL-007)", async () => {
  await withHarness(async harness => {
    const before = JSON.stringify(D);
    importCalendar(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:timestamp-less@example.com", "DTSTART:20260302T090000", "SUMMARY:No timestamp", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"));
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.equal(harness.toast.textContent, "1 invalid or unsupported calendar event was skipped");
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.writes.length, 0);
  });
});

const recoveryCopyError = "Could not create a recovery copy. Nothing was changed.";

function rejectSafetyCopy(harness) {
  const original = harness.storage.setItem;
  harness.storage.setItem = function (key, value) {
    if (key === K + "-before-import") throw new Error("Quota exceeded");
    return original.call(this, key, value);
  };
  return original;
}

function rejectMainSave(harness) {
  const original = harness.storage.setItem;
  harness.storage.setItem = function (key, value) {
    if (key === K) throw new Error("Quota exceeded");
    return original.call(this, key, value);
  };
  return original;
}

async function confirmReplace(harness, incoming) {
  harness.box.value = JSON.stringify({ schema_version: SCHEMA_VERSION, data: incoming });
  const restoring = A.restore();
  let confirmation = harness.doc.querySelector("#askov");
  assert.ok(confirmation);
  confirmation.querySelector("#aa").click();
  await Promise.resolve();
  confirmation = harness.doc.querySelector("#askov");
  assert.ok(confirmation);
  confirmation.querySelector("#ay").click();
  await Promise.resolve();
  confirmation = harness.doc.querySelector("#askov");
  assert.ok(confirmation);
  confirmation.querySelector("#aq").value = "REPLACE";
  confirmation.querySelector("#ay").click();
  return restoring;
}

test("merge confirmation aborts without a durable safety copy and can be retried (PL-004)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false, updated_at: "2026-01-01" });
    const incoming = fresh({ tasks: [{ id: "incoming", title: "Incoming", done: false, updated_at: "2026-01-01" }] });
    await openMergePreview(harness, incoming);
    const before = JSON.stringify(D), preview = harness.doc.querySelector(".sheet");
    const original = rejectSafetyCopy(harness), confirm = harness.doc.querySelector("#sv"), cancel = harness.doc.querySelector("#cn");
    await confirm.onclick();
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.values.has(K), false);
    assert.equal(harness.doc.querySelector(".sheet"), preview);
    assert.equal(confirm.disabled, false);
    assert.equal(cancel.disabled, false);
    assert.equal(harness.toast.textContent, recoveryCopyError);

    harness.storage.setItem = original;
    await confirm.onclick();
    assert.deepEqual(D.tasks.map(task => task.id), ["local", "incoming"]);
    assert.equal(harness.doc.querySelector(".sheet"), null);
    assert.match(harness.toast.textContent, /Merged: 1 added, 0 updated/);
  });
});

test("replace restore aborts before mutation when its safety copy fails (PL-004)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false });
    const before = JSON.stringify(D);
    rejectSafetyCopy(harness);
    await confirmReplace(harness, fresh({ tasks: [{ id: "incoming", title: "Incoming", done: false }] }));
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.values.has(K), false);
    assert.equal(harness.values.has(K + "-before-import"), false);
    assert.equal(harness.toast.textContent, recoveryCopyError);
  });
});

test("replace holds success and recovery cleanup until the main save commits (PL-005)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false });
    pushUndo();
    harness.values.set(K + "-corrupt", "raw corrupt data");
    const original = rejectMainSave(harness);
    assert.equal(await confirmReplace(harness, fresh({ tasks: [{ id: "incoming", title: "Incoming", done: false }] })), false);
    assert.deepEqual(D.tasks.map(task => task.id), ["incoming"]);
    assert.equal(harness.values.has(K), false);
    assert.equal(JSON.parse(harness.values.get(K + "-before-import")).data.tasks[0].id, "local");
    assert.equal(harness.values.get(K + "-corrupt"), "raw corrupt data");
    assert.equal(undoDepth(), 1);
    assert.ok(harness.doc.querySelector("#unsaved"));
    assert.equal(harness.toast.textContent.startsWith("Backup restored."), false);
    harness.storage.setItem = original;
    await harness.doc.querySelector("#unsaved").children[1].children[0].onclick();
    assert.deepEqual(JSON.parse(harness.values.get(K)).data.tasks.map(task => task.id), ["incoming"]);
    assert.equal(JSON.parse(harness.values.get(K + "-before-import")).data.tasks[0].id, "local");
    assert.equal(harness.values.has(K + "-corrupt"), false);
    assert.equal(undoDepth(), 0);
    assert.equal(harness.doc.querySelector("#unsaved"), null);
    assert.equal(harness.toast.textContent, "Backup restored. Your previous data was kept as a safety copy.");
  });
});

test("previous restore aborts and retains the earlier safety copy when a new copy fails (PL-004)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "previous", title: "Previous", done: false });
    await saveBeforeImport();
    D.tasks.push({ id: "current", title: "Current", done: false });
    const before = JSON.stringify(D);
    rejectSafetyCopy(harness);
    const restoring = A.prev();
    await Promise.resolve();
    const confirmation = harness.doc.querySelector("#askov");
    assert.ok(confirmation);
    confirmation.querySelector("#ay").click();
    await restoring;
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.values.has(K), false);
    assert.equal(harness.toast.textContent, recoveryCopyError);
    assert.equal((await getBeforeImport()).tasks[0].id, "previous");
  });
});

test("previous restore holds success and Undo cleanup until the main save commits (PL-005)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "previous", title: "Previous", done: false });
    await saveBeforeImport();
    D.tasks.push({ id: "current", title: "Current", done: false });
    pushUndo();
    const original = rejectMainSave(harness), restoring = A.prev();
    await Promise.resolve();
    const confirmation = harness.doc.querySelector("#askov");
    confirmation.querySelector("#ay").click();
    assert.equal(await restoring, false);
    assert.deepEqual(D.tasks.map(task => task.id), ["previous"]);
    assert.equal(harness.values.has(K), false);
    assert.deepEqual(JSON.parse(harness.values.get(K + "-before-import")).data.tasks.map(task => task.id), ["previous", "current"]);
    assert.equal(undoDepth(), 1);
    assert.notEqual(harness.toast.textContent, "Previous data restored");
    harness.storage.setItem = original;
    await harness.doc.querySelector("#unsaved").children[1].children[0].onclick();
    assert.deepEqual(JSON.parse(harness.values.get(K)).data.tasks.map(task => task.id), ["previous"]);
    assert.equal(undoDepth(), 0);
    assert.equal(harness.toast.textContent, "Previous data restored");
  });
});

test("wipe preserves recovery evidence and Undo until the main save commits (PL-005)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false });
    await saveBeforeImport();
    pushUndo();
    harness.values.set(K + "-corrupt", "raw corrupt data");
    const original = rejectMainSave(harness), wiping = A.wipe();
    await Promise.resolve();
    const confirmation = harness.doc.querySelector("#askov");
    confirmation.querySelector("#ay").click();
    assert.equal(await wiping, false);
    assert.equal(D.tasks.length, 0);
    assert.equal(harness.values.has(K), false);
    assert.equal(JSON.parse(harness.values.get(K + "-before-import")).data.tasks[0].id, "local");
    assert.equal(harness.values.get(K + "-corrupt"), "raw corrupt data");
    assert.equal(undoDepth(), 1);
    assert.ok(harness.doc.querySelector("#unsaved"));
    assert.notEqual(harness.toast.textContent, "All data deleted");
    harness.storage.setItem = original;
    await harness.doc.querySelector("#unsaved").children[1].children[0].onclick();
    assert.deepEqual(JSON.parse(harness.values.get(K)).data.tasks, []);
    assert.equal(harness.values.has(K + "-before-import"), false);
    assert.equal(harness.values.has(K + "-corrupt"), false);
    assert.equal(undoDepth(), 0);
    assert.equal(harness.doc.querySelector("#unsaved"), null);
    assert.equal(harness.toast.textContent, "All data deleted");
  });
});

test("wipe warns about incomplete recovery cleanup and renders current recovery actions after Retry (P2-AUD-003/P2-AUD-005)", async () => {
  await withHarness(async harness => {
    D.tasks.push({ id: "local", title: "Local", done: false });
    await saveBeforeImport();
    pushUndo();
    harness.values.set(K + "-corrupt", "raw corrupt data");
    harness.values.set(K + "-sync-conflict", "private conflict");
    const removeItem = harness.storage.removeItem;
    let denyCleanup = true;
    harness.storage.removeItem = function (key) {
      harness.doc.operations.push("cleanup:" + key);
      if (denyCleanup && key === K + "-corrupt") throw new Error("Denied");
      return removeItem.call(this, key);
    };
    try {
      const wiping = A.wipe();
      await Promise.resolve();
      harness.doc.querySelector("#askov").querySelector("#ay").click();
      assert.equal(await wiping, false);
      assert.deepEqual(JSON.parse(harness.values.get(K)).data.tasks, []);
      assert.equal(harness.values.has(K + "-before-import"), false);
      assert.equal(harness.values.get(K + "-corrupt"), "raw corrupt data");
      assert.equal(harness.values.has(K + "-sync-conflict"), false);
      assert.equal(undoDepth(), 0);
      assert.notEqual(harness.toast.textContent, "All data deleted");
      const panel = harness.doc.querySelector("#unsaved");
      assert.ok(panel);
      assert.match(panel.children[0].textContent, /recovery copies.*could not be deleted/i);
      assert.ok(harness.doc.operations.lastIndexOf("render") > harness.doc.operations.lastIndexOf("cleanup:" + K + "-sync-conflict"));
      const writes = harness.storage.writes;
      denyCleanup = false;
      await panel.children[1].children[0].onclick();
      assert.equal(harness.storage.writes, writes);
      assert.equal(harness.values.has(K + "-corrupt"), false);
      assert.equal(harness.doc.querySelector("#unsaved"), null);
      assert.equal(harness.toast.textContent, "All data deleted");
      assert.ok(harness.doc.operations.lastIndexOf("render") > harness.doc.operations.lastIndexOf("cleanup:" + K + "-corrupt"));
    } finally { harness.storage.removeItem = removeItem; }
  });
});

test("calendar import aborts its confirmed merge when the safety copy fails (PL-004)", async () => {
  await withHarness(async harness => {
    const before = JSON.stringify(D);
    const text = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      "UID:calendar@example.com", "DTSTAMP:20260301T120000Z",
      "DTSTART:20260302T093000", "DTEND:20260302T103000", "SUMMARY:Calendar",
      "END:VEVENT", "END:VCALENDAR", "",
    ].join("\r\n");
    assert.equal(importCalendar(text), true);
    const preview = harness.doc.querySelector(".sheet");
    rejectSafetyCopy(harness);
    await harness.doc.querySelector("#sv").onclick();
    assert.equal(JSON.stringify(D), before);
    assert.equal(harness.doc.querySelector(".sheet"), preview);
    assert.equal(harness.values.has(K), false);
    assert.equal(harness.toast.textContent, recoveryCopyError);
  });
});
