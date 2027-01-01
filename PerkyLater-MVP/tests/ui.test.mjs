import { test } from "node:test";
import assert from "node:assert/strict";
import { ask, markSheetDirty, checkProjectWip, markSheetEdited, isSheetDirty, tryClose, setBeforeSheetClose, addIng, WAKE, wakeOn, wakeSet, wakeStop, wakeSupported, field, ingRow, contactRow, quoteRow, wireFormHelpers, msRow, setLogo, clearLogo, attachDialogTrap, stackDialog, sheet, updateFab, burstEl } from "../js/ui.js";
import { D, setD, fresh, WIP, S } from "../js/core.js";
import { storageMock } from "./storage-mock.mjs";

function withDocument(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

function withGlobal(name, value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

async function withGlobalAsync(name, value, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  try { return await run(); } finally {
    if (original) Object.defineProperty(globalThis, name, original);
    else delete globalThis[name];
  }
}

async function withDocumentAsync(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return await run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

test("custom sheet mutations mark an open sheet dirty and tolerate no sheet (AUD-006)", () => {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const sheet = { dataset: {} };
  try {
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { querySelector: selector => selector === ".sheet" ? sheet : null },
    });
    markSheetDirty();
    assert.equal(sheet.dataset.dirty, "1");
    let inserted = "";
    const button = {
      previousElementSibling: { insertAdjacentHTML: (position, html) => { inserted = position + html; } },
      parentNode: { querySelector: () => "" },
    };
    addIng(button);
    assert.ok(inserted.startsWith("beforeend"));
    assert.ok(inserted.includes("Ingredient"));
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: { querySelector: () => null },
    });
    assert.doesNotThrow(() => markSheetDirty());
  } finally {
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
  }
});

test("search events and read-only sheets never create dirty-close state (AUD-005)", () => {
  const editable = { dataset: { tag: "edit" } };
  for (const eventType of ["input", "change"]) {
    markSheetEdited(editable, { type: eventType, target: { type: "search" } });
    assert.equal(editable.dataset.dirty, undefined);
    markSheetEdited(editable, { type: eventType, target: { type: "text" } });
    assert.equal(editable.dataset.dirty, "1");
    assert.equal(isSheetDirty(editable), true);
    delete editable.dataset.dirty;
  }
  for (const tag of ["search", "detail", "hist", "merge-preview"]) {
    const readOnly = { dataset: { tag, dirty: "1" } };
    markSheetEdited(readOnly, { target: { type: "text" } });
    markSheetDirty(readOnly);
    assert.equal(isSheetDirty(readOnly), false, tag);
  }
  assert.equal(isSheetDirty(null), false);
  assert.equal(isSheetDirty({ dataset: { tag: "edit" } }), false);
});

test("read-only sheets close without requesting discard confirmation (AUD-005)", async () => {
  for (const tag of ["search", "detail", "hist", "merge-preview"]) {
    const current = { dataset: { tag, dirty: "1" }, remove() { this.removed = true; } };
    const fab = { setAttribute() {}, removeAttribute() {} };
    const doc = {
      querySelector: selector => selector === ".sheet" ? current : selector === "#fab" ? fab : null,
      body: { classList: { contains: () => false, remove() {} } },
      createElement() { throw new Error("Unexpected confirmation dialog"); },
    };
    await withDocument(doc, () => tryClose());
    assert.equal(current.removed, true, tag);
  }
});

test("pre-close hooks delay closing and veto on failure (PL-005)", async () => {
  const current = { dataset: { tag: "edit" }, remove() { this.removed = true; } };
  const fab = { innerHTML: "", setAttribute() {}, removeAttribute() {} };
  const doc = {
    querySelector: selector => selector === ".sheet" ? current : selector === "#fab" ? fab : null,
    body: { classList: { contains: () => false, add() {}, remove() {} } },
    contains: () => false,
  };
  try {
    await withDocumentAsync(doc, async () => {
      let release;
      setBeforeSheetClose(() => new Promise(resolve => { release = resolve; }));
      const closing = tryClose();
      await Promise.resolve();
      assert.equal(current.removed, undefined);
      release(false);
      assert.equal(await closing, false);
      assert.equal(current.removed, undefined);
    });
    await withDocumentAsync(doc, async () => {
      setBeforeSheetClose(async () => { await Promise.resolve(); return true; });
      assert.equal(await tryClose(), true);
      assert.equal(current.removed, true);
    });
  } finally { setBeforeSheetClose(null); }
});

test("project WIP decisions share capacity, parking, explicit override, and cancellation (AUD-006)", async () => {
  const original = D;
  try {
    setD(fresh({}));
    for (let i = 0; i < WIP; i++) D.projects.push({ id: "p" + i, status: "Active" });
    let prompts = 0;
    const confirm = async () => { prompts++; return true; };
    assert.equal(await checkProjectWip("Parking lot", "new", confirm), "Parking lot");
    assert.equal(await checkProjectWip("Active", "p0", confirm), "Active");
    assert.equal(prompts, 0);
    assert.equal(await checkProjectWip("Active", "new", confirm), "Parking lot");
    assert.equal(await checkProjectWip("Active", "new", async () => "alt"), "Active");
    assert.equal(await checkProjectWip("Active", "new", async () => false), null);
    assert.equal(prompts, 1);
    D.projects.pop();
    assert.equal(await checkProjectWip("Active", "new", confirm), "Active");
    assert.equal(prompts, 1);
  } finally {
    setD(original);
  }
});

test("inline project creation enforces WIP, selects the record, closes its dropdown, and marks dirty (AUD-006)", async () => {
  const original = D;
  const button = { dataset: { qadd: "projects", for: "f_project" } };
  const details = { open: true, querySelectorAll: () => [], querySelector: () => ({ append() {} }) };
  const events = [], options = [];
  const select = {
    tagName: "SELECT",
    closest: () => details,
    append(option) { options.push(option); },
    dispatchEvent(event) { events.push(event); },
  };
  const sheetEl = { dataset: { tag: "edit" } };
  const toastEl = { style: {}, classList: { add() {}, remove() {} } };
  const doc = {
    querySelectorAll: () => [],
    querySelector: selector => selector === "#f_project" ? select : selector === ".sheet" ? sheetEl : selector === "#toast" ? toastEl : null,
    createElement: () => ({ dataset: {}, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }),
  };
  const container = {
    querySelectorAll: selector => selector === "[data-qadd]" ? [button] : [],
    querySelector: () => null,
    addEventListener() {},
  };
  const storage = storageMock();
  try {
    setD(fresh({}));
    for (let i = 0; i < WIP; i++) D.projects.push({ id: "p" + i, status: "Active" });
    await withDocumentAsync(doc, () => withGlobalAsync("localStorage", storage, async () => {
      wireFormHelpers(container, async () => "  New project  ", async () => true);
      const setItem = storage.setItem;
      storage.setItem = () => { throw new Error("Quota exceeded"); };
      await button.onclick();
      assert.equal(D.projects.length, WIP + 1);
      assert.equal(options.length, 0);
      assert.equal(sheetEl.dataset.dirty, undefined);
      assert.notEqual(toastEl.textContent, "Project created in Parking lot");
      assert.equal(button.disabled, false);
      storage.setItem = setItem;
      await button.onclick();
    }));
    assert.equal(D.projects.length, WIP + 1);
    assert.equal(D.projects.at(-1).title, "New project");
    assert.equal(D.projects.at(-1).status, "Parking lot");
    assert.equal(options.length, 1);
    assert.equal(options[0].selected, true);
    assert.equal(details.open, false);
    assert.equal(events.length, 1);
    assert.equal(sheetEl.dataset.dirty, "1");
    assert.equal(toastEl.textContent, "Project created in Parking lot");
  } finally {
    setD(original);
  }
});

test("inline multi-select creation removes its empty placeholder and marks dirty (AUD-006)", async () => {
  const original = D;
  const button = { dataset: { qadd: "groups", for: "f_groups" } };
  const placeholder = { remove() { this.removed = true; } };
  const events = [];
  let inserted;
  const box = {
    tagName: "DIV",
    querySelectorAll: selector => selector === ".mute" ? [placeholder] : [],
    insertBefore(chip, before) { inserted = { chip, before }; },
    dispatchEvent(event) { events.push(event); },
  };
  const sheetEl = { dataset: { tag: "edit" } };
  const toastEl = { style: {}, classList: { add() {}, remove() {} } };
  const doc = {
    querySelectorAll: () => [],
    querySelector: selector => selector === "#f_groups" ? box : selector === ".sheet" ? sheetEl : selector === "#toast" ? toastEl : null,
    createElement: () => ({ dataset: {}, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } }),
  };
  const container = {
    querySelectorAll: selector => selector === "[data-qadd]" ? [button] : [],
    querySelector: () => null,
    addEventListener() {},
  };
  try {
    setD(fresh({}));
    await withDocumentAsync(doc, () => withGlobalAsync("localStorage", storageMock(), async () => {
      wireFormHelpers(container, async () => "First group");
      await button.onclick();
    }));
    assert.equal(D.groups.length, 1);
    assert.equal(placeholder.removed, true);
    assert.equal(inserted.before, button);
    assert.equal(inserted.chip.dataset.mid, D.groups[0].id);
    assert.equal(inserted.chip.attributes["aria-pressed"], "true");
    assert.equal(events.length, 1);
    assert.equal(sheetEl.dataset.dirty, "1");
  } finally {
    setD(original);
  }
});

test("custom form controls and repeaters have explicit accessible labels (AUD-003)", () => {
  const single = field({ k: "project", l: "Project", t: "ref", o: "projects" }, "");
  const singlePlus = field({ k: "area", l: "Area", t: "ref+", o: "areas" }, "");
  const multi = field({ k: "people", l: "Linked people", t: "mref", o: "people" }, []);
  for (const [html, id] of [[single, "f_project"], [singlePlus, "f_area"], [multi, "f_people"]]) {
    assert.ok(html.includes(`id="${id}_lbl"`));
    assert.ok(html.includes(`<summary aria-labelledby="${id}_lbl">`));
    assert.doesNotMatch(html, /<summary[^>]*tabindex/);
  }
  const days = field({ k: "days", l: "Repeat on", t: "days" }, [1]);
  assert.match(days, /^<fieldset class="lab"><legend>Repeat on<\/legend>/);
  const ingredient = ingRow({ t: "Rice", q: 2, u: "cups" }, "");
  for (const label of ["Ingredient name", "Quantity", "Unit"]) assert.ok(ingredient.includes(`aria-label="${label}"`));
  const checklist = msRow({ done: false, t: "Rinse" });
  assert.ok(checklist.includes('aria-label="Checklist item completed"'));
  assert.ok(checklist.includes('aria-label="Checklist item text"'));

  for (const [html, id] of [
    [field({ k: "ingr", l: "Ingredients", t: "ingr" }, []), "f_ingr"],
    [field({ k: "checklist", l: "Checklist", t: "checks" }, []), "f_checklist"],
  ]) {
    assert.ok(html.includes(`id="${id}_lbl"`));
    assert.ok(html.includes(`role="group" aria-labelledby="${id}_lbl"`));
  }
  const logo = field({ k: "img", l: "Logo image", t: "img" }, "");
  assert.ok(logo.includes('<label for="f_img_file">Logo image</label>'));
  assert.ok(logo.includes('type="file" id="f_img_file"'));
});

test("every required schema field exposes persistent instructions and required semantics (PL-008)", () => {
  const requiredFields = Object.entries(S).flatMap(([type, schema]) => schema.req.map(key => ({ type, key, field: schema.f.find(f => f.k === key) })));
  assert.equal(requiredFields.length, 16);
  for (const { type, key, field: definition } of requiredFields) {
    assert.ok(definition, `${type}.${key} has a field definition`);
    const id = `f_${key}`;
    const html = field(definition, undefined, true);
    assert.ok(html.includes(`<small class="req field-requirement" id="${id}_req">Required</small>`), `${type}.${key} has visible required text`);
    if (definition.t === "ref" || definition.t === "ref+") {
      const summary = html.match(/<summary\b[^>]*>/)?.[0] || "";
      assert.match(summary, /role="combobox"/, `${type}.${key} exposes a custom combobox`);
      assert.match(summary, /aria-required="true"/, `${type}.${key} exposes aria-required`);
      assert.match(summary, new RegExp(`aria-describedby="${id}_req"`), `${type}.${key} connects its instructions`);
    } else {
      const control = html.match(new RegExp(`<(?:input|select|textarea)\\b[^>]*id="${id}"[^>]*>`))?.[0] || "";
      assert.match(control, /\brequired\b/, `${type}.${key} has native required semantics`);
      assert.match(control, new RegExp(`aria-describedby="${id}_req"`), `${type}.${key} connects its instructions`);
    }
  }
  const optional = field({ k: "title", l: "Title", t: "text" }, "", false);
  assert.doesNotMatch(optional, /field-requirement|aria-required|\brequired\b/);
});

test("pixel bursts honor reduced motion and the effects setting before canvas access (AUD-031)", () => {
  const original = D;
  try {
    for (const [fx, reduced] of [["Off", false], ["Full", true]]) {
      setD(fresh({ settings: { fx } }));
      let canvasReads = 0;
      const doc = { querySelector: () => { canvasReads++; return null; } };
      withDocument(doc, () => withGlobal("matchMedia", () => ({ matches: reduced }), () => {
        burstEl({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 44, height: 44 }) }, ["#ffffff"], 18);
      }));
      assert.equal(canvasReads, 0);
    }
  } finally { setD(original); }
});

test("FAB ARIA state tracks menu existence and modal visibility", () => {
  let modal = false, menu = null;
  const attributes = new Map();
  const fab = {
    innerHTML: "", tabIndex: 0,
    setAttribute(name, value) { attributes.set(name, String(value)); },
    removeAttribute(name) { attributes.delete(name); },
  };
  const doc = {
    body: { classList: { contains: name => name === "sh" && modal } },
    querySelector: selector => selector === "#fab" ? fab : selector === "#fabmenu" ? menu : null,
  };
  withDocument(doc, () => {
    updateFab();
    assert.equal(attributes.get("aria-hidden"), "false");
    assert.equal(attributes.has("aria-controls"), false);
    assert.equal(attributes.has("aria-expanded"), false);
    assert.equal(fab.tabIndex, 0);

    menu = {};
    updateFab();
    assert.equal(attributes.get("aria-controls"), "fabmenu");
    assert.equal(attributes.get("aria-expanded"), "true");

    modal = true; menu = null;
    updateFab();
    assert.equal(attributes.get("aria-hidden"), "true");
    assert.equal(attributes.has("aria-controls"), false);
    assert.equal(attributes.has("aria-expanded"), false);
    assert.equal(attributes.has("aria-haspopup"), false);
    assert.equal(fab.tabIndex, -1);
  });
});

test("modal focus returns to the FAB when its menu item is removed", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const body = { append() {} }, menu = {}, menuItem = { isConnected: true, closest: () => menu };
  const fab = { isConnected: true, focus() { doc.activeElement = this; } };
  const ay = { focus() { doc.activeElement = this; } }, an = {};
  const dialog = {
    style: {},
    setAttribute() {},
    querySelector: selector => selector === "#ay" ? ay : selector === "#an" ? an : null,
    remove() { this.removed = true; },
  };
  const doc = {
    activeElement: menuItem,
    body,
    createElement: () => dialog,
    querySelector: selector => selector === "#fab" ? fab : null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    dispatchEvent() { menuItem.isConnected = false; doc.activeElement = body; },
  };
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: doc });
  try {
    const pending = ask("Continue");
    ay.onclick();
    assert.equal(await pending, true);
    assert.equal(dialog.removed, true);
    assert.equal(doc.activeElement, fab);
  } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
});

test("contact fields render labelled rows, suggestions, IDs, and kind-appropriate inputs", () => {
  const existing = { id: "c\"<", kind: "email", label: "Work \"Main\"", value: "person @example.com" };
  const row = contactRow(existing);
  assert.ok(row.includes('class="row contact-row"'));
  assert.ok(row.includes('data-cid="c&quot;&lt;"'));
  assert.ok(row.includes('data-c="kind"'));
  assert.ok(row.includes('<option value="email" selected>Email</option>'));
  assert.ok(row.includes('data-c="label" list="contact-label-options"'));
  assert.ok(row.includes('value="Work &quot;Main&quot;"'));
  assert.ok(row.includes('data-c="value" type="email"'));
  assert.ok(row.includes('value="person @example.com"'));
  assert.ok(row.includes('aria-label="Reorder contact method"'));
  assert.ok(row.includes('aria-label="Remove contact method"'));
  assert.ok(row.includes('data-act="remove-row"'));
  for (const [kind, type] of [["phone", "tel"], ["email", "email"], ["address", "text"]]) {
    assert.ok(contactRow({ kind }).includes(`data-c="value" type="${type}"`));
  }
  const markup = field({ k: "contacts", l: "Contact methods", t: "contacts" }, [existing]);
  assert.ok(markup.includes('id="f_contacts" role="group" aria-labelledby="f_contacts_lbl"'));
  assert.ok(markup.includes('data-act="add-contact"'));
  for (const label of ["Personal", "Work", "Home", "Mobile", "City Office", "Other"]) {
    assert.ok(markup.includes(`<option value="${label}"></option>`));
  }
  assert.ok(markup.includes('</div><button type="button" class="sm" data-act="add-contact">'));
  assert.equal(field({ k: "contacts", l: "Contact methods", t: "contacts" }, {}).includes("contact-row"), false);
  assert.doesNotThrow(() => contactRow(null));
  assert.ok(field({ k: "contacts", l: "Contact methods", t: "contacts" }, [null]).includes("contact-row"));
});

test("quote fields render escaped identifiable rows and an adjacent Add button", () => {
  const existing = { id: "q\"<", text: "\"Hello\" <world>", context: "A & B" };
  const row = quoteRow(existing);
  assert.ok(row.includes('class="row quote-row"'));
  assert.ok(row.includes('data-qid="q&quot;&lt;"'));
  assert.ok(row.includes('data-q="text"'));
  assert.ok(row.includes('data-q="context"'));
  assert.ok(row.includes('value="&quot;Hello&quot; &lt;world&gt;"'));
  assert.ok(row.includes('value="A &amp; B"'));
  assert.ok(row.includes('class="grip" role="button" tabindex="0" aria-label="Reorder quote">⠿</span>'));
  assert.ok(row.includes('aria-label="Quote text"'));
  assert.ok(row.includes('aria-label="Quote context"'));
  assert.ok(row.includes('aria-label="Remove quote" data-act="remove-row"'));
  const markup = field({ k: "quotes", l: "Memorable quotes", t: "quotes" }, [existing]);
  assert.ok(markup.includes('id="f_quotes" role="group" aria-labelledby="f_quotes_lbl"'));
  assert.ok(markup.includes('</div><button type="button" class="sm" data-act="add-quote">Add quote</button>'));
  assert.equal(field({ k: "quotes", l: "Memorable quotes", t: "quotes" }, {}).includes("quote-row"), false);
  assert.ok(field({ k: "quotes", l: "Memorable quotes", t: "quotes" }, [null]).includes("quote-row"));
  assert.doesNotThrow(() => quoteRow(null));
});

test("wireFormHelpers keeps quote input events separate from contact synchronization", () => {
  const handlers = {}, kind = { value: "phone" }, value = { type: "tel" };
  const contact = {
    querySelector(selector) {
      if (selector === '[data-c="kind"]') return kind;
      if (selector === '[data-c="value"]') return value;
      return null;
    },
  };
  const container = {
    querySelectorAll: selector => selector === ".contact-row" ? [contact] : [],
    querySelector: () => null,
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
  withDocument({ querySelectorAll: () => [] }, () => wireFormHelpers(container));
  const quoteInput = { closest: () => null, matches: () => false };
  assert.doesNotThrow(() => handlers.change({ target: quoteInput }));
  assert.equal(value.type, "tel");
  const contactKind = {
    closest: selector => selector === ".contact-row" ? contact : null,
    matches: selector => selector === '[data-c="kind"]',
  };
  kind.value = "email";
  handlers.change({ target: contactKind });
  assert.equal(value.type, "email");
});

test("contact kind changes update current and newly added row value types", () => {
  const handlers = {}, kind = { value: "phone" }, value = { type: "tel" };
  const row = {
    querySelector(selector) {
      if (selector === '[data-c="kind"]') return kind;
      if (selector === '[data-c="value"]') return value;
      return null;
    },
  };
  const target = {
    closest: selector => selector === ".contact-row" ? row : null,
    matches: selector => selector === '[data-c="kind"]',
  };
  const container = {
    querySelectorAll: selector => selector === ".contact-row" ? [row] : [],
    querySelector: () => null,
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
  withDocument({ querySelectorAll: () => [] }, () => wireFormHelpers(container));
  assert.equal(value.type, "tel");
  kind.value = "email";
  handlers.change({ target });
  assert.equal(value.type, "email");
  kind.value = "address";
  handlers.change({ target });
  assert.equal(value.type, "text");
});

const makeLogoBox = () => {
  const hidden = { value: "" }, img = { src: "", hidden: true, removeAttribute() { this.src = ""; } }, file = { value: "" }, clear = { hidden: true };
  const box = {
    querySelector(selector) {
      if (selector === "[type=hidden]") return hidden;
      if (selector === "img") return img;
      if (selector === "[type=file]") return file;
      if (selector === "[data-act='clear-logo']") return clear;
      return null;
    },
  };
  clear.closest = () => box;
  return { box, hidden, img, file, clear };
};

test("logo fields include clear controls and uploads use WebP with PNG fallback (AUD-022)", () => {
  const markup = field({ k: "img", l: "Logo", t: "img" }, "data:image/png;base64,old");
  assert.ok(markup.includes("Clear image"));
  assert.ok(markup.includes('value="data:image/png;base64,old"'));
  assert.ok(field({ k: "img", l: "Logo", t: "img" }, "").includes("hidden>Clear image"));
  const remote = field({ k: "img", l: "Logo", t: "img" }, "https://example.test/tracker.png");
  assert.equal(remote.includes("https://example.test"), false);
  assert.ok(remote.includes('value=""'));
  assert.ok(remote.includes("hidden>Clear image"));
  for (const supported of [true, false]) {
    const { box, hidden, img, clear } = makeLogoBox(), images = [], revoked = [], formats = [], sheet = { dataset: {} };
    class ImageMock { constructor() { this.width = 200; this.height = 100; images.push(this); } }
    const canvas = {
      width: 0, height: 0,
      getContext: () => ({ drawImage() {} }),
      toDataURL(type, quality) {
        formats.push([type, quality]);
        if (type === "image/webp" && supported) return "data:image/webp;base64,new";
        return "data:image/png;base64,fallback";
      },
    };
    const doc = { querySelector: selector => selector === ".sheet" ? sheet : null, createElement: () => canvas };
    const url = { createObjectURL: () => "blob:logo", revokeObjectURL: value => revoked.push(value) };
    withGlobal("Image", ImageMock, () => withGlobal("URL", url, () => withGlobal("document", doc, () => {
      setLogo({ files: [{}], closest: () => box });
      images[0].onload();
    })));
    assert.equal(hidden.value, supported ? "data:image/webp;base64,new" : "data:image/png;base64,fallback");
    assert.equal(img.src, hidden.value);
    assert.equal(img.hidden, false);
    assert.equal(clear.hidden, false);
    assert.equal(sheet.dataset.dirty, "1");
    assert.deepEqual(revoked, ["blob:logo"]);
    assert.equal(formats[0][0], "image/webp");
    assert.equal(formats[0][1], 0.82);
    assert.equal(formats.length, supported ? 1 : 2);
  }
});

test("logo errors revoke object URLs and Clear image resets the control (AUD-022)", () => {
  const { box, hidden, img, file, clear } = makeLogoBox(), images = [], revoked = [], sheet = { dataset: {} };
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class ImageMock { constructor() { images.push(this); } }
  const doc = { querySelector: selector => selector === ".sheet" ? sheet : selector === "#toast" ? toastEl : null };
  const url = { createObjectURL: () => "blob:bad", revokeObjectURL: value => revoked.push(value) };
  withGlobal("Image", ImageMock, () => withGlobal("URL", url, () => withGlobal("document", doc, () => withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => {
    setLogo({ files: [{}], closest: () => box });
    images[0].onerror();
  })))));
  assert.deepEqual(revoked, ["blob:bad"]);
  assert.equal(toastEl.textContent, "Could not load that image");
  hidden.value = "old"; img.src = "old"; img.hidden = false; file.value = "chosen"; clear.hidden = false;
  withGlobal("document", doc, () => clearLogo(clear));
  assert.equal(hidden.value, "");
  assert.equal(img.src, "");
  assert.equal(img.hidden, true);
  assert.equal(file.value, "");
  assert.equal(clear.hidden, true);
  assert.equal(sheet.dataset.dirty, "1");
});

test("logo processing errors preserve the old value, revoke the URL, and show a toast (AUD-022)", () => {
  const { box, hidden, img, clear } = makeLogoBox(), images = [], revoked = [], sheet = { dataset: {} };
  hidden.value = "old"; img.src = "old"; img.hidden = false; clear.hidden = false;
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  class ImageMock { constructor() { this.width = 200; this.height = 100; images.push(this); } }
  const canvas = { getContext() { throw new Error("Canvas unavailable"); } };
  const doc = {
    querySelector: selector => selector === ".sheet" ? sheet : selector === "#toast" ? toastEl : null,
    createElement: () => canvas,
  };
  const url = { createObjectURL: () => "blob:processing", revokeObjectURL: value => revoked.push(value) };
  withGlobal("Image", ImageMock, () => withGlobal("URL", url, () => withGlobal("document", doc, () => withGlobal("setTimeout", () => 1, () => withGlobal("clearTimeout", () => {}, () => {
    setLogo({ files: [{}], closest: () => box });
    images[0].onload();
  })))));
  assert.equal(toastEl.textContent, "Could not process that image");
  assert.deepEqual(revoked, ["blob:processing"]);
  assert.equal(hidden.value, "old");
  assert.equal(img.src, "old");
  assert.equal(img.hidden, false);
  assert.equal(clear.hidden, false);
  assert.equal(sheet.dataset.dirty, undefined);
});

test("dialog traps wrap focus, handle Escape only on top, and clean up listeners (AUD-002)", () => {
  const listeners = new Set(), dialogs = [];
  const doc = {
    activeElement: null,
    querySelectorAll: selector => selector === "#askov,#rec,.sheet" ? dialogs : [],
    addEventListener: (type, handler) => { if (type === "keydown") listeners.add(handler); },
    removeEventListener: (type, handler) => { if (type === "keydown") listeners.delete(handler); },
  };
  const control = (name, hidden = false, offsetParent = {}) => ({
    name, hidden, offsetParent,
    focus() { doc.activeElement = this; },
  });
  const dialog = controls => ({
    querySelectorAll: () => controls,
    focus() { doc.activeElement = this; },
  });
  withDocument(doc, () => {
    const s1 = control("s1"), s2 = control("s2");
    const a1 = control("a1"), a2 = control("a2");
    const sheetEl = dialog([s1, s2]);
    const askEl = dialog([control("hidden", true), control("collapsed", false, null), a1, a2]);
    const outside = control("outside");
    dialogs.push(sheetEl, askEl);
    let sheetEscapes = 0, askEscapes = 0;
    const detachSheet = attachDialogTrap(sheetEl, () => { sheetEscapes++; });
    const detachAsk = attachDialogTrap(askEl, () => { askEscapes++; });
    const dispatch = (key, shiftKey = false) => {
      const event = {
        key, shiftKey, defaultPrevented: false, propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
      };
      for (const handler of [...listeners]) handler(event);
      return event;
    };
    doc.activeElement = a2;
    assert.equal(dispatch("Tab").defaultPrevented, true);
    assert.equal(doc.activeElement, a1);
    dispatch("Tab", true);
    assert.equal(doc.activeElement, a2);
    doc.activeElement = outside;
    dispatch("Tab");
    assert.equal(doc.activeElement, a1);
    doc.activeElement = outside;
    dispatch("Tab", true);
    assert.equal(doc.activeElement, a2);
    const escape = dispatch("Escape");
    assert.equal(askEscapes, 1);
    assert.equal(sheetEscapes, 0);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(escape.propagationStopped, true);
    dialogs.pop();
    detachAsk();
    doc.activeElement = s2;
    dispatch("Escape");
    assert.equal(sheetEscapes, 1);
    detachSheet();
    assert.equal(listeners.size, 0);
    const empty = dialog([]);
    dialogs.push(empty);
    const detachEmpty = attachDialogTrap(empty);
    doc.activeElement = outside;
    dispatch("Tab");
    assert.equal(doc.activeElement, empty);
    detachEmpty();
    assert.equal(listeners.size, 0);
    dialogs.length = 0;
    const front = dialog([a1]), lower = dialog([s1]);
    front.style = { zIndex: "100" }; front.classList = { contains: () => false };
    lower.style = { zIndex: "5" }; lower.classList = { contains: () => true };
    dialogs.push(front, lower);
    let frontEscapes = 0, lowerEscapes = 0;
    const detachFront = attachDialogTrap(front, () => { frontEscapes++; });
    const detachLower = attachDialogTrap(lower, () => { lowerEscapes++; });
    dispatch("Escape");
    assert.equal(frontEscapes, 1);
    assert.equal(lowerEscapes, 0);
    detachFront(); detachLower();
    assert.equal(listeners.size, 0);
  });
});

test("new dialogs stack above existing sheets, Recovery, and Confirmation (AUD-002)", () => {
  const dialogs = [];
  const doc = { querySelectorAll: selector => selector === "#askov,#rec,.sheet" ? dialogs : [] };
  const make = (z, isSheet = false) => ({
    style: { zIndex: String(z) },
    classList: { contains: selector => isSheet && selector === "sheet" },
  });
  withDocument(doc, () => {
    const sheetEl = make(5, true); dialogs.push(sheetEl); stackDialog(sheetEl, 5);
    assert.equal(sheetEl.style.zIndex, "5");
    const askEl = make(100); dialogs.push(askEl); stackDialog(askEl, 100);
    assert.equal(askEl.style.zIndex, "100");
    const recoveryEl = make(99); dialogs.push(recoveryEl); stackDialog(recoveryEl, 99);
    assert.equal(recoveryEl.style.zIndex, "101");
    const confirmEl = make(100); dialogs.push(confirmEl); stackDialog(confirmEl, 100);
    assert.equal(confirmEl.style.zIndex, "102");
  });
});

test("in-place sheets refresh their title and intentionally replace removed focus (AUD-002)", () => {
  for (const [oldId, newId] of [["hprev", "hprev"], ["removed", "replacement"]]) {
    const doc = { activeElement: null, querySelector: selector => selector === ".sheet" ? cur : null };
    const oldControl = { id: oldId, isConnected: true };
    const newControl = { id: newId, hidden: false, offsetParent: {}, focus() { doc.activeElement = this; } };
    const title = { id: "" }, attributes = { "aria-labelledby": "stale-title" };
    const content = {
      html: "",
      set innerHTML(value) { this.html = value; oldControl.isConnected = false; },
    };
    const cur = {
      dataset: { tag: "hist" }, firstElementChild: content,
      contains(el) {
        if (el === this || el === newControl) return true;
        return el === oldControl && oldControl.isConnected;
      },
      querySelector: selector => selector === "h2" ? title : null,
      querySelectorAll: selector => selector === "[id]" ? [title, newControl] : selector.startsWith("input") ? [newControl] : [],
      setAttribute(key, value) { attributes[key] = value; },
      removeAttribute(key) { delete attributes[key]; },
    };
    doc.activeElement = oldControl;
    withDocument(doc, () => sheet("<h2>Updated history</h2>", "hist", true));
    assert.equal(content.html, "<h2>Updated history</h2>");
    assert.equal(title.id, "sheet-title");
    assert.equal(attributes["aria-labelledby"], "sheet-title");
    assert.equal(doc.activeElement, newControl);
  }
});

const makeWakeLock = () => {
  const listeners = {};
  return {
    released: 0,
    addEventListener(type, handler) { listeners[type] = handler; },
    async release() {
      this.released++;
      if (listeners.release) listeners.release();
    },
  };
};

async function withWakeHarness(run) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  wakeStop();
  WAKE.pending = false;
  const documentMock = { hidden: false }, pending = [];
  let requests = 0;
  const navigatorMock = {
    wakeLock: {
      request: () => {
        requests++;
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      },
    },
  };
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: documentMock });
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: navigatorMock });
  WAKE.min = 3;
  WAKE.until = Date.now() + 60000;
  try {
    await run({ document: documentMock, pending, get requests() { return requests; } });
  } finally {
    wakeStop();
    WAKE.pending = false;
    WAKE.until = 0;
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
}

test("wakeOn deduplicates rapid requests and wakeStop releases the sentinel (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const first = wakeOn(), second = wakeOn();
    assert.equal(harness.requests, 1);
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await Promise.all([first, second]);
    assert.equal(WAKE.lock, lock);
    assert.equal(WAKE.pending, false);
    assert.equal(lock.released, 0);
    wakeStop();
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
  });
});

test("wakeOn releases a sentinel that resolves after wakeStop (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const request = wakeOn();
    assert.equal(harness.requests, 1);
    wakeStop();
    assert.equal(WAKE.min, 0);
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await request;
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
    assert.equal(WAKE.pending, false);
  });
});

test("wakeOn releases a sentinel that resolves while the document is hidden (AUD-014)", async () => {
  await withWakeHarness(async harness => {
    const request = wakeOn();
    harness.document.hidden = true;
    const lock = makeWakeLock();
    harness.pending.shift().resolve(lock);
    await request;
    assert.equal(lock.released, 1);
    assert.equal(WAKE.lock, null);
    assert.equal(WAKE.pending, false);
  });
});

async function withWakeSupport(supported, run) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  wakeStop();
  WAKE.pending = false;
  const lock = makeWakeLock();
  const navigatorMock = supported ? { wakeLock: { request: async () => lock } } : {};
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: { hidden: false, querySelector: () => null } });
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: navigatorMock });
  try {
    await run({ lock });
  } finally {
    wakeStop();
    WAKE.pending = false;
    WAKE.until = 0;
    if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
    else delete globalThis.document;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
}

test("wakeSet refuses to arm the wake lock on unsupported browsers (PL-003)", async () => {
  await withWakeSupport(false, async () => {
    assert.equal(wakeSupported(), false);
    wakeSet(3);
    assert.equal(WAKE.min, 0, "unsupported browsers must not retain a nonzero wake minimum");
    assert.equal(WAKE.lock, null);
    await wakeOn();
    assert.equal(WAKE.min, 0, "direct wakeOn calls must not throw or re-arm on unsupported browsers");
  });
});

test("wakeSet arms and disarms the wake lock when supported (PL-003)", async () => {
  await withWakeSupport(true, async ({ lock }) => {
    assert.equal(wakeSupported(), true);
    wakeSet(3);
    assert.equal(WAKE.min, 3);
    assert.ok(WAKE.until > Date.now());
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(WAKE.lock, lock);
    wakeSet(0);
    assert.equal(WAKE.min, 0);
    assert.equal(WAKE.lock, null);
    assert.equal(lock.released, 1);
  });
});
