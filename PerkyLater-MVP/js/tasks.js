import { D } from "./model.js";
import { PRIO_INFO, normPrio } from "./constants.js";
import { invalidateGraph, invalidateSets } from "./cache.js";

export const cnt = value => ["tasks", "habits", "projects", "events", "notes", "people", "areas", "groups", "places", "recipes", "workouts", "routines"]
  .reduce((sum, key) => sum + (Array.isArray(value[key]) ? value[key].length : 0), 0);

export const isLiveTask = (task, projectsById) => {
  const project = projectsById ? projectsById.get(task.project) : D.projects.find(candidate => candidate.id === task.project);
  return !task.done && !task.parked && !task.dropped && (project || { status: "Active" }).status === "Active";
};

export let taskFilt = [];
export const setTaskFilt = value => { taskFilt = value; };

export function deleteEntity(type, id) {
  if (id === "me" || !Array.isArray(D[type])) return false;
  if (["people", "rels", "relTypes", "relRules", "events"].includes(type)) invalidateGraph();
  if (["workouts", "routines"].includes(type)) invalidateSets();
  D[type] = D[type].filter(record => record.id !== id);
  const now = new Date().toISOString();
  const clearRef = (records, key) => (records || []).forEach(record => {
    let changed = false;
    if (Array.isArray(record[key])) {
      const filtered = record[key].filter(value => value !== id);
      if (filtered.length !== record[key].length) { record[key] = filtered; changed = true; }
    } else if (record[key] === id) { record[key] = ""; changed = true; }
    if (changed) record.updated_at = now;
  });
  const pruneSavedFilters = () => Object.values(D.settings?.lv || {}).forEach(state => {
    if (!state || !state.f || typeof state.f !== "object") return;
    Object.keys(state.f).forEach(key => {
      const value = state.f[key];
      if (Array.isArray(value) && value.includes(id)) state.f[key] = value.filter(candidate => candidate !== id);
      else if (value === id) state.f[key] = "";
    });
  });
  if (type === "tasks") clearRef(D.tasks, "parentTask");
  else if (type === "people") {
    D.rels = D.rels.filter(relation => relation.a !== id && relation.b !== id);
    ["tasks", "events", "projects", "areas"].forEach(key => clearRef(D[key], "people"));
  } else if (type === "projects") {
    clearRef(D.tasks, "project");
    taskFilt = taskFilt.filter(value => value !== "p:" + id);
  } else if (type === "events") clearRef(D.tasks, "event");
  else if (type === "groups") { clearRef(D.people, "groups"); clearRef(D.projects, "groups"); }
  else if (type === "areas") ["tasks", "projects", "habits"].forEach(key => clearRef(D[key], "area"));
  else if (type === "places") {
    clearRef(D.tasks, "places");
    clearRef(D.events, "place");
    taskFilt = taskFilt.filter(value => value !== "l:" + id);
  } else if (type === "routines") clearRef(D.workouts, "routine");
  else if (type === "relTypes") {
    D.rels = D.rels.filter(relation => relation.type !== id);
    D.relRules = D.relRules.filter(rule => rule.a !== id && rule.b !== id && rule.c !== id);
    D.relTypes.forEach(typeRecord => { if (typeRecord.inverse === id) { typeRecord.inverse = ""; typeRecord.updated_at = now; } });
  }
  pruneSavedFilters();
  return true;
}

export function sortTasks(list, by) {
  return [...list].sort((a, b) => {
    if (by === "Priority") {
      const difference = PRIO_INFO[normPrio(a.priority)].ord - PRIO_INFO[normPrio(b.priority)].ord;
      return difference || ((a.due || "9") < (b.due || "9") ? -1 : (a.due || "9") > (b.due || "9") ? 1 : a.title.localeCompare(b.title));
    }
    if (by === "Due date") return (a.due || "9").localeCompare(b.due || "9") || (PRIO_INFO[normPrio(a.priority)].ord - PRIO_INFO[normPrio(b.priority)].ord);
    if (by === "Start date") return (a.start || "9").localeCompare(b.start || "9") || (PRIO_INFO[normPrio(a.priority)].ord - PRIO_INFO[normPrio(b.priority)].ord);
    if (by === "Title") return a.title.localeCompare(b.title);
    if (by === "Project") {
      const projectA = D.projects.find(project => project.id === a.project)?.title || "zzz";
      const projectB = D.projects.find(project => project.id === b.project)?.title || "zzz";
      return projectA.localeCompare(projectB) || (PRIO_INFO[normPrio(a.priority)].ord - PRIO_INFO[normPrio(b.priority)].ord);
    }
    return (b.created_at || "").localeCompare(a.created_at || "");
  });
}
