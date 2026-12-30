import { toast, fileStamp, S, add, DT } from "./core.js";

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
      suggestedName: "perkylater-backup-" + fileStamp() + ".json",
      types: [{ description: "PerkyLater backup", accept: { "application/json": [".json"] } }],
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

const isRecord = value => !!value && typeof value === "object" && !Array.isArray(value);
const isText = (value, allowEmpty = true) => typeof value === "string" && (allowEmpty || !!value.trim());
const isNumberValue = value => typeof value === "number" ? Number.isFinite(value) : typeof value === "string";
const isFiniteNumberValue = value => isNumberValue(value) && (value === "" || Number.isFinite(Number(value)));
const isDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && add(value, 0) === value;
const isArray = (value, predicate) => Array.isArray(value) && value.every(predicate);
const isExercise = exercise => isRecord(exercise) && typeof exercise.n === "string" &&
  ["note", "plan"].every(key => exercise[key] == null || typeof exercise[key] === "string") &&
  ["s", "r", "w"].every(key => exercise[key] == null || isFiniteNumberValue(exercise[key])) &&
  (exercise.sets == null || isArray(exercise.sets, set => isRecord(set) && ["r", "w"].every(key => set[key] == null || isFiniteNumberValue(set[key]))));

const validField = (collection, field, value) => {
  if (value === undefined || value === null || value === "") return true;
  if (field.t === "date") return isDate(value);
  if (field.t === "time") return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (field.t === "checks") return isArray(value, item => isRecord(item) && typeof item.t === "string");
  if (field.t === "contacts") return isArray(value, item => isRecord(item) && typeof item.kind === "string" && typeof item.value === "string" && (item.label == null || typeof item.label === "string"));
  if (field.t === "quotes") return isArray(value, item => isRecord(item) && typeof item.text === "string" && (item.context == null || typeof item.context === "string"));
  if (field.t === "ingr") return isArray(value, item => isRecord(item) && (item.t == null || typeof item.t === "string") && (item.q == null || isNumberValue(item.q)) && (item.u == null || typeof item.u === "string"));
  if (field.t === "mref" || field.t === "mref+") {
    if (collection === "tasks" && field.k === "people" && typeof value === "string") return true;
    return isArray(value, item => typeof item === "string");
  }
  if (field.t === "days") return isArray(value, item => Number.isInteger(item) && item >= 0 && item <= 6);
  if (field.t === "tags") return typeof value === "string" || isArray(value, item => typeof item === "string");
  if (["text", "area", "select", "ref", "ref+", "prio", "img"].includes(field.t)) return typeof value === "string";
  if (field.t === "number") return isFiniteNumberValue(value);
  if (field.t === "toggle") return ["boolean", "string"].includes(typeof value) || typeof value === "number" && Number.isFinite(value);
  return true;
};

const validSchemaRecord = (collection, record) => {
  const schema = S[collection];
  if (collection === "areas" && !isText(record.title, false) && !isText(record.name, false)) return false;
  for (const required of schema.req) {
    if (collection === "areas" && required === "title") continue;
    if (!isText(record[required], false)) return false;
  }
  return schema.f.every(field => validField(collection, field, record[field.k]));
};

const validSettings = settings => {
  for (const key of ["lastBackup", "lastTriage"]) {
    if (settings[key] !== undefined && settings[key] !== null && settings[key] !== "" && !isDate(settings[key])) return false;
  }
  const textKeys = ["theme", "palette", "fx", "weekStart", "holidayRegion", "homeFlow", "defKind", "defGroup", "defPrio", "energy", "qa1", "qa2", "qa3", "taskGroup", "taskSort"];
  if (textKeys.some(key => settings[key] != null && typeof settings[key] !== "string")) return false;
  if (settings.look != null && typeof settings.look !== "string" && (typeof settings.look !== "number" || !Number.isFinite(settings.look))) return false;
  if (settings.wakeMin != null && !isFiniteNumberValue(settings.wakeMin)) return false;
  if (settings.schemaVersion != null && (!isFiniteNumberValue(settings.schemaVersion) || !Number.isInteger(Number(settings.schemaVersion)) || Number(settings.schemaVersion) < 1)) return false;
  if (settings.seeded != null && !["boolean", "string"].includes(typeof settings.seeded) && (typeof settings.seeded !== "number" || !Number.isFinite(settings.seeded))) return false;
  const icsExport = settings.icsExport;
  if (icsExport != null) {
    if (!isRecord(icsExport)) return false;
    if (["dateFrom", "dateTo"].some(key => icsExport[key] != null && icsExport[key] !== "" && !isDate(icsExport[key]))) return false;
    if (icsExport.kinds != null && !isArray(icsExport.kinds, item => typeof item === "string")) return false;
    if (icsExport.includeBirthdays != null && typeof icsExport.includeBirthdays !== "boolean") return false;
  }
  if (settings.lv == null) return true;
  if (!isRecord(settings.lv)) return false;
  return Object.values(settings.lv).every(state => {
    if (state == null) return true;
    if (!isRecord(state) || state.g !== undefined && typeof state.g !== "string") return false;
    if (state.f == null) return true;
    return isRecord(state.f) && Object.values(state.f).every(value => typeof value === "string" || isArray(value, item => typeof item === "string"));
  });
};

export const isValidBackup = data => {
  if (!isRecord(data) || !Object.hasOwn(data, "events") || (data.events != null && !Array.isArray(data.events))) return false;
  if (data.days != null && (!isRecord(data.days) || !Object.entries(data.days).every(([date, value]) => isDate(date) && DT.includes(value)))) return false;
  if (data.settings != null && (!isRecord(data.settings) || !validSettings(data.settings))) return false;
  for (const collection of Object.keys(data)) {
    if (collection === "days" || collection === "settings") continue;
    const records = data[collection], known = collection === "routines" || collection === "rels" || Object.hasOwn(S, collection);
    if (records == null) continue;
    if (!Array.isArray(records)) {
      if (known) return false;
      continue;
    }
    if (!known) continue;
    for (const record of records) {
      if (!isRecord(record) || ["created_at", "updated_at"].some(key => record[key] != null && typeof record[key] !== "string")) return false;
      if (collection === "habits" && (record.log != null && !isArray(record.log, item => typeof item === "string") || record.rest != null && !isArray(record.rest, item => typeof item === "string"))) return false;
      if (collection === "routines") {
        if (!isText(record.title, false) || !isArray(record.ex, isExercise)) return false;
        if (record.log != null && !isArray(record.log, log => isRecord(log) && (!log.d || isDate(log.d)) && isArray(log.ex, isExercise))) return false;
        if (record.rest != null && !isArray(record.rest, item => typeof item === "string")) return false;
      } else if (collection === "rels") {
        if (typeof record.a !== "string" || record.grp && typeof record.grp !== "string" || !record.grp && typeof record.b !== "string" || record.type != null && typeof record.type !== "string") return false;
      } else if (!validSchemaRecord(collection, record)) return false;
      if (collection === "workouts" && record.session != null && !isArray(record.session, isExercise)) return false;
    }
  }
  return true;
};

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
