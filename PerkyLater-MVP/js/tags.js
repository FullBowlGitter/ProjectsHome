import { D } from "./model.js";

let tagCache = null;

export const parseTags = value => Array.isArray(value)
  ? value.filter(Boolean)
  : String(value || "").split(",").map(tag => tag.trim().replace(/^#/, "")).filter(Boolean);

export const allTags = () => {
  if (tagCache) return tagCache;
  tagCache = [...new Set(["tasks", "events", "projects", "notes"]
    .flatMap(key => (D[key] || []).flatMap(record => parseTags(record.tags))))]
    .sort((a, b) => a.localeCompare(b));
  return tagCache;
};

export const invalidateTags = () => { tagCache = null; };
