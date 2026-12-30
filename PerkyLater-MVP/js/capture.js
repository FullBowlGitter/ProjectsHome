import { D, esc, normPrio, parseQuickInput, today } from "./core.js";
import { save } from "./state.js";
import { invalidateGraph } from "./cache.js";

export const addRecord = (type, record) => {
  D.settings.defPrio = normPrio(D.settings.defPrio);
  const now = new Date().toISOString(), existing = record.id ? D[type].find(item => item.id === record.id) : null;
  if (existing) Object.assign(existing, record, { updated_at: now });
  else D[type].push({ id: crypto.randomUUID(), created_at: now, updated_at: now, ...record });
  if (type === "events" || type === "people") invalidateGraph();
  return save();
};

export const quickPreview = (value, kind = "Task") => {
  const options = kind === "Event" ? { tokens: ["tags", "date", "time"] } : kind === "Note" ? { tokens: ["tags"] } : {};
  const parsed = parseQuickInput(value, D.projects, today(), options);
  const pills = [
    ...parsed.tags.map(tag => "#" + tag),
    ...(parsed.priority ? ["!" + parsed.priority.toLowerCase()] : []),
    ...(parsed.date ? ["@" + parsed.date] : []),
    ...(parsed.time ? ["@" + parsed.time] : []),
    ...(parsed.project ? ["+" + parsed.projectTitle] : []),
  ];
  const hint = kind === "Note" ? "Try #tag" : kind === "Event" ? "Try #tag @tomorrow 14:30" : "Try #tag !important @tomorrow +Project";
  return pills.length
    ? `<div class="mchips">${pills.map(pill => `<span class="pill tag">${esc(pill)}</span>`).join("")}</div>`
    : `<span class="mute">${hint}</span>`;
};

export const addCapturedRecord = (kind, value, priority, recordId = "") => {
  const text = String(value ?? "").trim();
  if (!text) return false;
  const options = kind === "Event" ? { tokens: ["tags", "date", "time"] } : kind === "Note" ? { tokens: ["tags"] } : {};
  const parsed = parseQuickInput(text, D.projects, today(), options);
  if (!parsed.title) return false;
  const id = recordId || crypto.randomUUID();
  if (kind === "Note") return addRecord("notes", { id, body: parsed.title, status: "Unprocessed", pinned: "No", tags: parsed.tags });
  if (kind === "Task") return addRecord("tasks", { id, title: parsed.title, done: false, priority: parsed.priority || normPrio(priority), due: parsed.date, project: parsed.project, tags: parsed.tags, people: [], showFromStart: false });
  return addRecord("events", { id, title: parsed.title, kind: "Event", date: parsed.date || today(), time: parsed.time, repeat: "None", people: [], tags: parsed.tags });
};
