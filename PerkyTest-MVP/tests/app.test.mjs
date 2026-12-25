import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { handleGlobalUndo, modalSurfaceOpen } from "../js/app.js";
import { D, setD, fresh, pushUndo, clearUndo, setUndoRestore, UNDO_STACK } from "../js/core.js";

beforeEach(() => {
  setD(fresh({}));
  clearUndo();
  setUndoRestore(() => {});
});

function withDocument(mock, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, writable: true, value: mock });
  try { return run(); } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else delete globalThis.document;
  }
}

const keyboardEvent = (target, overrides = {}) => ({
  key: "z", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false,
  target, defaultPrevented: false,
  preventDefault() { this.defaultPrevented = true; },
  ...overrides,
});

test("modal surface detection blocks sheets, Confirmation, and Recovery (AUD-002/AUD-023)", () => {
  for (const item of [
    { selector: null, sheet: null, expected: false },
    { selector: null, sheet: {}, expected: true },
    { selector: "#askov", sheet: null, expected: true },
    { selector: "#rec", sheet: null, expected: true },
  ]) {
    const doc = { querySelector: selector => selector === item.selector ? {} : null };
    withDocument(doc, () => assert.equal(modalSurfaceOpen(item.sheet), item.expected));
  }
});

test("Cmd/Ctrl+Z restores the latest snapshot outside editors and modal surfaces (AUD-023)", () => {
  for (const modifier of [{ ctrlKey: true }, { ctrlKey: false, metaKey: true }]) {
    const body = { tagName: "BODY", isContentEditable: false };
    const doc = { activeElement: body, querySelector: () => null };
    withDocument(doc, () => {
      D.tasks.push({ id: "t1", title: "Before" });
      pushUndo(structuredClone(D));
      D.tasks[0].title = "After";
      const event = keyboardEvent(body, modifier);
      assert.equal(handleGlobalUndo(event, null), true);
      assert.equal(event.defaultPrevented, true);
      assert.equal(D.tasks[0].title, "Before");
      assert.equal(UNDO_STACK.length, 0);
      assert.equal(handleGlobalUndo(keyboardEvent(body, modifier), null), true);
    });
  }
});

test("global undo leaves native editor, sheet, dialog, and redo shortcuts alone (AUD-023)", () => {
  const cases = [
    { target: { tagName: "INPUT" }, active: true },
    { target: { tagName: "TEXTAREA" }, active: true },
    { target: { tagName: "DIV", isContentEditable: true }, active: true },
    { target: { tagName: "BODY" }, sheet: {} },
    { target: { tagName: "BODY" }, dialog: "#askov" },
    { target: { tagName: "BODY" }, dialog: "#rec" },
    { target: { tagName: "BODY" }, event: { shiftKey: true } },
    { target: { tagName: "BODY" }, event: { altKey: true } },
  ];
  for (const item of cases) {
    const doc = {
      activeElement: item.active ? item.target : { tagName: "BODY" },
      querySelector: selector => selector === item.dialog ? {} : null,
    };
    withDocument(doc, () => {
      D.tasks.push({ id: "t1", title: "Before" });
      pushUndo(structuredClone(D));
      D.tasks[0].title = "After";
      const event = keyboardEvent(item.target, item.event);
      assert.equal(handleGlobalUndo(event, item.sheet || null), false);
      assert.equal(event.defaultPrevented, false);
      assert.equal(D.tasks[0].title, "After");
      assert.equal(UNDO_STACK.length, 1);
      clearUndo();
      setD(fresh({}));
    });
  }
});
