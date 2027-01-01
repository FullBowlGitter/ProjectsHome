import { D, normPrio, parseQuickInput, popUndo, runUndoableAction, SCHEMA_VERSION, $, toast } from "./core.js";
import { quoteRow, markSheetDirty, ask } from "./ui.js";
import { A, UNDO, UNDO_COLLECTIONS } from "./views.js";
import { addRecord } from "./capture.js";
import { unsavedResolutionActive } from "./persistence.js";

let actionQueue=Promise.resolve();

export const isEditableTarget = element => !!element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable);
export const serviceWorkerAllowed = ({ protocol, hostname }) => protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(hostname);

export function watchForAppUpdates(workerContainer, onUpdate) {
  let hadController = Boolean(workerContainer.controller);
  workerContainer.addEventListener("controllerchange", () => {
    if (!hadController) { hadController = true; return; }
    onUpdate();
  });
}

export function modalSurfaceOpen(sheetElement) {
  return !!(sheetElement || $("#askov") || $("#rec"));
}

export function runAction(name, data, element) {
  const run=async()=>{
    if(unsavedResolutionActive()){
      toast("Resolve the unsaved change before starting another action.","warn");
      return false;
    }
    const action = A[name];
    if (!action) return false;
    const message = UNDO[name], collection = UNDO_COLLECTIONS[name];
    if (message && collection) return runUndoableAction((snapshot, complete) => action(data, element, ask, snapshot, complete), collection, message);
    return action(data, element);
  };
  const result=actionQueue.then(run);
  actionQueue=result.catch(()=>{});
  return result;
}

export async function handleGlobalUndo(event, sheetElement) {
  if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key?.toLowerCase() !== "z" || modalSurfaceOpen(sheetElement) || isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return false;
  event.preventDefault();
  await popUndo();
  return true;
}

export function addQuickTask(value, recordId = "") {
  const parsed = parseQuickInput(value);
  if (!parsed.title) return false;
  return addRecord("tasks", {
    id: recordId || crypto.randomUUID(),
    title: parsed.title,
    priority: parsed.priority || normPrio(D.settings.defPrio),
    due: parsed.date,
    project: parsed.project,
    people: [],
    tags: parsed.tags,
    done: false,
  });
}

export function handleCardNavigation(event, navigate) {
  if (event.defaultPrevented) return false;
  const button = event.target?.closest?.("[data-nav-type]");
  if (!button || !button.dataset.navType || !button.dataset.navId || typeof navigate !== "function") return false;
  event.stopPropagation();
  navigate(button.dataset.navType, button.dataset.navId);
  return true;
}

export function handleChecklistAddKey(event) {
  if (event.key !== "Enter" || event.isComposing) return false;
  const input = event.target?.closest?.(".cl-add-input");
  if (!input) return false;
  const button = input.closest(".cl")?.querySelector('[data-a="cladd"]');
  if (!button) return false;
  event.preventDefault();
  button.click();
  return true;
}

export function addQuote(button) {
  button.previousElementSibling.insertAdjacentHTML("beforeend", quoteRow({}));
  markSheetDirty();
}

export function syncSchemaAllowed(remote) {
  const remoteVersion = Number(remote?.data?.settings?.schemaVersion ?? 1);
  const localVersion = Number(D.settings.schemaVersion ?? SCHEMA_VERSION);
  if (!Number.isInteger(remoteVersion) || remoteVersion < 1) {
    toast("Another tab saved data with an invalid schema version.");
    return false;
  }
  if (remoteVersion === localVersion) return true;
  toast(remoteVersion > localVersion
    ? "Another tab uses a newer PerkyLater version. Reload this tab to sync safely."
    : "Another tab uses an older PerkyLater version. Update or reload that tab before syncing.");
  return false;
}

export function syncSheetAllowed(openSheet) {
  if (typeof document !== "undefined" && document.body?.dataset.unsaved) {
    toast("Resolve the unsaved change before accepting another tab's update.");
    return false;
  }
  if (openSheet?.dataset.dirty) {
    toast("Another tab saved. Save or close this sheet before reloading.");
    return false;
  }
  if (openSheet?.dataset.tag === "merge-preview") {
    toast("Another tab saved. Close the merge preview before reloading so its diff does not become stale.");
    return false;
  }
  if (openSheet?.dataset.tag === "morning-brew") {
    toast("Another tab saved. Close Morning Brew before reloading so its steps do not become stale.");
    return false;
  }
  return true;
}
