import { toast, today } from "./core.js";

const HANDLE_KEY = "backup-handle";

export const fileSystemAccessSupported = (picker = globalThis.showSaveFilePicker) => typeof picker === "function";

const readHandle = db => new Promise((resolve, reject) => {
  if (!db) { resolve(null); return; }
  try {
    const request = db.transaction("state", "readonly").objectStore("state").get(HANDLE_KEY);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read the linked backup"));
  } catch (error) { reject(error); }
});

const writeHandle = (db, handle) => new Promise((resolve, reject) => {
  if (!db) { reject(new Error("IndexedDB unavailable")); return; }
  try {
    const tx = db.transaction("state", "readwrite"), store = tx.objectStore("state");
    if (handle) store.put(handle, HANDLE_KEY);
    else store.delete(HANDLE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not store the linked backup"));
    tx.onabort = () => reject(tx.error || new Error("Storing the linked backup was aborted"));
  } catch (error) { reject(error); }
});

const grantWritePermission = async handle => {
  if (typeof handle.queryPermission === "function" && await handle.queryPermission({ mode: "readwrite" }) === "granted") return true;
  return typeof handle.requestPermission === "function" && await handle.requestPermission({ mode: "readwrite" }) === "granted";
};

export async function backupLinkStatus({ db = null, picker = globalThis.showSaveFilePicker } = {}) {
  const supported = fileSystemAccessSupported(picker);
  if (!supported) return { supported, name: "", permission: "", error: false };
  if (!db) return { supported, name: "", permission: "", error: true };
  try {
    const handle = await readHandle(db);
    const permission = handle && typeof handle.queryPermission === "function" ? await handle.queryPermission({ mode: "readwrite" }) : "";
    return { supported, name: handle?.name || "", permission, error: false };
  } catch (error) {
    console.warn("Could not inspect the linked backup file.", error);
    return { supported, name: "", permission: "", error: true };
  }
}

export async function linkBackupFile({ db = null, picker = globalThis.showSaveFilePicker } = {}) {
  if (!fileSystemAccessSupported(picker)) return { status: "unsupported" };
  if (!db) return { status: "error" };
  try {
    const handle = await picker({
      suggestedName: "perkylate-backup-" + today() + ".json",
      types: [{ description: "Perkylate backup", accept: { "application/json": [".json"] } }],
    });
    if (!handle || typeof handle.createWritable !== "function") throw new Error("Invalid file handle");
    if (!await grantWritePermission(handle)) return { status: "denied" };
    await writeHandle(db, handle);
    return { status: "linked", name: handle.name || "backup.json" };
  } catch (error) {
    if (error?.name === "AbortError") return { status: "cancelled" };
    console.warn("Could not link the backup file.", error);
    return { status: "error" };
  }
}

export async function saveLinkedBackup(payload, { db = null } = {}) {
  if (!db) return { status: "error" };
  let writable = null;
  try {
    const handle = await readHandle(db);
    if (!handle) return { status: "missing" };
    if (!await grantWritePermission(handle)) return { status: "denied" };
    writable = await handle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();
    return { status: "saved", name: handle.name || "backup.json" };
  } catch (error) {
    if (writable) try { await writable.abort?.(); }
    catch (abortError) { console.warn("Could not abort the linked backup write.", abortError); }
    console.warn("Could not save the linked backup file.", error);
    return { status: "error" };
  }
}

export async function unlinkBackupFile({ db = null } = {}) {
  try {
    await writeHandle(db, null);
    return { status: "unlinked" };
  } catch (error) {
    console.warn("Could not unlink the backup file.", error);
    return { status: "error" };
  }
}

export function readBackupFile(input, restore, Reader = FileReader) {
  const file = input.files[0];
  if (!file) return false;
  const reader = new Reader();
  const fail = () => {
    input.value = "";
    toast("Could not read that backup file");
  };
  reader.onload = () => {
    input.value = "";
    restore(reader.result);
  };
  reader.onerror = fail;
  try {
    reader.readAsText(file);
    return true;
  } catch {
    fail();
    return false;
  }
}
