import { invalidateRelationships } from "./relationships.js";
import { invalidateEvents } from "./events.js";
import { invalidateSets } from "./fitness.js";
import { invalidateTags } from "./tags.js";

export const invalidateGraph = () => {
  invalidateRelationships();
  invalidateEvents();
  invalidateTags();
};

export const invalidateAll = () => {
  invalidateGraph();
  invalidateSets();
  invalidateTags();
};

export { invalidateSets };
