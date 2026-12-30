import { D } from "./model.js";
import { invalidateGraph, invalidateSets } from "./cache.js";
import { taskFilt, setTaskFilt } from "./tasks.js";
import { setD } from "./data-state.js";

const UNDO_STACK = [];
let undoRestore = () => {}, undoQueue = Promise.resolve(), undoGeneration = 0;

export const setUndoRestore = handler => { undoRestore = handler; };

const fullSnapshot = () => ({ key: "$full", snapshot: structuredClone(D), taskFilt: structuredClone(taskFilt) });
export const pushUndo = (snapshot = fullSnapshot()) => {
  UNDO_STACK.push(snapshot);
  if (UNDO_STACK.length > 10) UNDO_STACK.shift();
};

const collectionKind = value => Array.isArray(value) ? "array" : value && typeof value === "object" ? "object" : "";
export const snapshotCollection = key => {
  if (!collectionKind(D[key])) throw new TypeError("Unknown collection: " + key);
  return { key, snapshot: structuredClone(D[key]) };
};

const CASCADE_DELETE_TYPES = new Set(["people", "projects", "areas", "places", "groups", "relTypes", "events", "routines"]);
const savedFiltersReference = id => Object.values(D.settings?.lv || {}).some(state => state && state.f && typeof state.f === "object" && Object.values(state.f).some(value => Array.isArray(value) ? value.includes(id) : value === id));
export const snapshotDelete = (type, id) => {
  const hasChildren = type === "tasks" && D.tasks.some(task => task.parentTask === id);
  return CASCADE_DELETE_TYPES.has(type) || hasChildren || savedFiltersReference(id) ? fullSnapshot() : snapshotCollection(type);
};

export const clearUndo = () => { UNDO_STACK.length = 0; undoGeneration++; };
export const undoDepth = () => UNDO_STACK.length;

export const popUndo = () => {
  const generation = undoGeneration;
  const restore = async () => {
    if (generation !== undoGeneration) return false;
    const snapshot = UNDO_STACK.pop();
    if (!snapshot) return false;
    try {
      if (snapshot?.key === "$full" && Object.keys(snapshot).length === 3) {
        if (collectionKind(snapshot.snapshot) !== "object" || !Array.isArray(snapshot.taskFilt)) { undoGeneration++; return false; }
        setD(structuredClone(snapshot.snapshot));
        setTaskFilt(structuredClone(snapshot.taskFilt));
      } else if (snapshot && typeof snapshot.key === "string" && Object.keys(snapshot).length === 2) {
        const kind = collectionKind(D[snapshot.key]);
        if (!kind || collectionKind(snapshot.snapshot) !== kind) { undoGeneration++; return false; }
        D[snapshot.key] = structuredClone(snapshot.snapshot);
        invalidateGraph();
        invalidateSets();
      } else setD(structuredClone(snapshot));
      const restored = (await undoRestore()) !== false;
      if (!restored) undoGeneration++;
      return restored;
    } catch (error) {
      undoGeneration++;
      throw error;
    }
  };
  const result = undoQueue.then(restore);
  undoQueue = result.catch(() => {});
  return result;
};
