import { test } from "node:test";
import assert from "node:assert/strict";
import { readBackupFile, fileSystemAccessSupported, backupLinkStatus, linkBackupFile, saveLinkedBackup, unlinkBackupFile } from "../js/backup.js";
import { today } from "../js/core.js";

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

function fakeDB(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    transaction() {
      const tx = {
        objectStore() {
          return {
            get(key) {
              const request = { result: values.get(key) };
              queueMicrotask(() => request.onsuccess?.());
              return request;
            },
            put(value, key) { values.set(key, value); },
            delete(key) { values.delete(key); },
          };
        },
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
}

const picker = () => {};

test("linked backup availability and status preserve the unsupported fallback (AUD-030)", async () => {
  assert.equal(fileSystemAccessSupported(null), false);
  assert.equal(fileSystemAccessSupported(picker), true);
  assert.deepEqual(await backupLinkStatus({ db: fakeDB(), picker: null }), { supported: false, name: "", permission: "", error: false });
  assert.deepEqual(await backupLinkStatus({ db: null, picker }), { supported: true, name: "", permission: "", error: true });
  const handle = { name: "backup.json", queryPermission: async () => "prompt" };
  const db = fakeDB({ "backup-handle": handle });
  assert.deepEqual(await backupLinkStatus({ db, picker }), { supported: true, name: "backup.json", permission: "prompt", error: false });
});

test("linking a backup requests readwrite permission and stores only the handle in IndexedDB (AUD-030)", async () => {
  const db = fakeDB(), permissions = [];
  const handle = {
    name: "portable.json",
    createWritable() {},
    queryPermission: async ({ mode }) => { permissions.push(["query", mode]); return "prompt"; },
    requestPermission: async ({ mode }) => { permissions.push(["request", mode]); return "granted"; },
  };
  let options;
  const result = await linkBackupFile({ db, picker: async value => { options = value; return handle; } });
  assert.deepEqual(result, { status: "linked", name: "portable.json" });
  assert.equal(db.values.get("backup-handle"), handle);
  assert.deepEqual(permissions, [["query", "readwrite"], ["request", "readwrite"]]);
  assert.equal(options.suggestedName, "perkylate-backup-" + today() + ".json");
  assert.deepEqual(options.types, [{ description: "Perkylate backup", accept: { "application/json": [".json"] } }]);
});

test("link denial and picker cancellation do not persist a handle (AUD-030)", async () => {
  const db = fakeDB();
  const denied = { createWritable() {}, queryPermission: async () => "denied", requestPermission: async () => "denied" };
  assert.deepEqual(await linkBackupFile({ db, picker: async () => denied }), { status: "denied" });
  assert.equal(db.values.has("backup-handle"), false);
  const abort = new Error("Cancelled"); abort.name = "AbortError";
  assert.deepEqual(await linkBackupFile({ db, picker: async () => { throw abort; } }), { status: "cancelled" });
  assert.equal(db.values.has("backup-handle"), false);
  assert.deepEqual(await linkBackupFile({ db, picker: null }), { status: "unsupported" });
  let called = false;
  assert.deepEqual(await linkBackupFile({ db: null, picker: async () => { called = true; } }), { status: "error" });
  assert.equal(called, false);
});

test("saving a linked backup uses an existing grant and closes a complete JSON write (AUD-030)", async () => {
  const writes = [];
  let closeCount = 0, requestCount = 0;
  const writable = { write: async value => writes.push(value), close: async () => { closeCount++; }, abort: async () => { throw new Error("unexpected abort"); } };
  const handle = {
    name: "portable.json",
    queryPermission: async () => "granted",
    requestPermission: async () => { requestCount++; return "granted"; },
    createWritable: async () => writable,
  };
  const db = fakeDB({ "backup-handle": handle });
  const result = await saveLinkedBackup({ data: { tasks: [{ title: "One" }] } }, { db });
  assert.deepEqual(result, { status: "saved", name: "portable.json" });
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(writes[0]), { data: { tasks: [{ title: "One" }] } });
  assert.equal(closeCount, 1);
  assert.equal(requestCount, 0);
});

test("linked saves handle missing handles, denied permission, and aborted writes (AUD-030)", async () => {
  assert.deepEqual(await saveLinkedBackup({}, { db: null }), { status: "error" });
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB() }), { status: "missing" });
  let created = false;
  const denied = { queryPermission: async () => "prompt", requestPermission: async () => "denied", createWritable: async () => { created = true; } };
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB({ "backup-handle": denied }) }), { status: "denied" });
  assert.equal(created, false);
  let aborted = false, closed = false;
  const failing = {
    queryPermission: async () => "granted",
    createWritable: async () => ({ write: async () => { throw new Error("Full"); }, close: async () => { closed = true; }, abort: async () => { aborted = true; } }),
  };
  assert.deepEqual(await saveLinkedBackup({}, { db: fakeDB({ "backup-handle": failing }) }), { status: "error" });
  assert.equal(aborted, true);
  assert.equal(closed, false);
});

test("unlinking forgets only the stored handle (AUD-030)", async () => {
  const db = fakeDB({ "backup-handle": { name: "portable.json" }, app: { data: true } });
  assert.deepEqual(await unlinkBackupFile({ db }), { status: "unlinked" });
  assert.equal(db.values.has("backup-handle"), false);
  assert.deepEqual(db.values.get("app"), { data: true });
});
