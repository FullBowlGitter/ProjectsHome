import { test } from "node:test";
import assert from "node:assert/strict";
import { markSheetDirty, addIng } from "../js/ui.js";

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
