import { test } from "node:test";
import assert from "node:assert/strict";
import { readBackupFile } from "../js/backup.js";

function withGlobals(values, run) {
  const originals = new Map();
  for (const [name, value] of Object.entries(values)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  try { return run(); } finally {
    for (const [name, original] of originals) {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    }
  }
}

test("backup file reads reset the input before restore and allow the same file again (AUD-025)", () => {
  const readers = [], restored = [];
  class Reader {
    constructor() { readers.push(this); }
    readAsText(file) { this.file = file; }
  }
  const file = { name: "backup.json" }, input = { files: [file], value: "selected" };
  assert.equal(readBackupFile(input, result => restored.push(result), Reader), true);
  assert.equal(readers[0].file, file);
  assert.equal(input.value, "selected");
  readers[0].result = "{\"one\":1}";
  readers[0].onload();
  assert.equal(input.value, "");
  assert.deepEqual(restored, ["{\"one\":1}"]);

  input.value = "selected";
  assert.equal(readBackupFile(input, result => restored.push(result), Reader), true);
  readers[1].result = "{\"two\":2}";
  readers[1].onload();
  assert.equal(input.value, "");
  assert.deepEqual(restored, ["{\"one\":1}", "{\"two\":2}"]);
  assert.equal(readBackupFile({ files: [], value: "" }, () => {}, Reader), false);
});

test("backup read errors reset the input and show feedback (AUD-025)", () => {
  const toastEl = { textContent: "", style: {}, classList: { add() {}, remove() {} } };
  const document = { querySelector: selector => selector === "#toast" ? toastEl : null };
  withGlobals({ document, setTimeout: () => 1, clearTimeout: () => {} }, () => {
    let reader;
    class Reader {
      constructor() { reader = this; }
      readAsText() {}
    }
    const input = { files: [{}], value: "selected" };
    assert.equal(readBackupFile(input, () => {}, Reader), true);
    reader.onerror();
    assert.equal(input.value, "");
    assert.equal(toastEl.textContent, "Could not read that backup file");

    class ThrowingReader {
      readAsText() { throw new Error("Blocked"); }
    }
    input.value = "selected";
    assert.equal(readBackupFile(input, () => {}, ThrowingReader), false);
    assert.equal(input.value, "");
  });
});
