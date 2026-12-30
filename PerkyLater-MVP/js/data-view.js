import { APP_VERSION } from "./model.js";
import { hasPrev } from "./state.js";
import { fileSystemAccessSupported } from "./backup.js";

let persistentStatus = "checking", persistenceRequest = 0;
const persistentStorageMessage = () => ({
  checking: "Checking persistent storage…",
  granted: "Persistent storage is granted. This browser is less likely to evict app data; keep regular backups.",
  denied: "Persistent storage is not granted. This browser may evict app data; export backups regularly.",
  error: "Persistent storage status is unavailable. Export backups regularly to protect app data.",
  unsupported: "Persistent storage is not supported here. Export backups regularly to protect app data.",
}[persistentStatus]);
const syncPersistentStorageStatus = () => {
  if (typeof document === "undefined") return;
  const output = document.querySelector("#persistent-storage-status");
  if (output) output.textContent = persistentStorageMessage();
};
export const requestPersistentStorage = async () => {
  const generation = ++persistenceRequest;
  if (!navigator.storage?.persist) {
    persistentStatus = "unsupported";
    syncPersistentStorageStatus();
    return persistentStatus;
  }
  persistentStatus = "checking";
  syncPersistentStorageStatus();
  try {
    const granted = await navigator.storage.persist();
    if (generation === persistenceRequest) persistentStatus = granted === true ? "granted" : "denied";
  } catch (error) {
    console.warn("Persistent storage request failed.", error);
    if (generation === persistenceRequest) persistentStatus = "error";
  }
  if (generation === persistenceRequest) syncPersistentStorageStatus();
  return persistentStatus;
};

export const dataView = () => `<div class="hd"><button type="button" class="sm" data-a="sub" data-k="">‹ More</button></div><h1>Backup and data</h1><p class="mute">Everything is stored on this device only. Export a JSON file or copy a backup before clearing Safari data.</p><p id="persistent-storage-status" class="mute" role="status">${persistentStorageMessage()}</p><div class="row my-12"><button type="button" class="pri" data-a="dljson">Download .json</button><button type="button" data-a="uljson">Import .json file</button><button type="button" data-a="ulics">Import .ics calendar</button><input type="file" id="impf" accept=".json,application/json"><input type="file" id="icsimpf" accept=".ics,text/calendar"></div>${fileSystemAccessSupported()?`<h3>Linked local backup</h3><p class="mute">Optional: save directly to a JSON file in iCloud Drive, Dropbox, or Syncthing. Browser permission is required.</p><p id="backup-link-status" class="mute">Checking linked file…</p><div class="row"><button type="button" data-a="linkbackup">Link local backup file</button><button type="button" data-a="savebackup">Save to linked file</button><button type="button" data-a="unlinkbackup">Unlink</button></div>`:""}<h3>Selective exports</h3><div class="row"><button type="button" data-a="fitnesscsv">Fitness .csv</button><button type="button" data-a="recipesmd">Recipes .md</button><button type="button" data-a="tasksmd">Tasks .md (current filter)</button></div><textarea id="bk" rows="7" spellcheck="false" placeholder="Paste a backup here to restore, or generate a text backup."></textarea><div class="row"><button type="button" data-a="genbk">Generate text backup</button><button type="button" data-a="copy">Copy backup</button><button type="button" data-a="restore">Restore from text</button></div>${hasPrev() ? `<button type="button" class="wide" data-a="prev">Restore data from before the last import</button>` : ""}<button type="button" class="dng wide" data-a="wipe">Delete all data</button><p id="storage-estimate" class="mute">Checking device storage…</p><p class="mute mt-14">PerkyLater ${APP_VERSION} · screen ${screen.width}x${screen.height}, app ${innerWidth}x${innerHeight}</p>`;
