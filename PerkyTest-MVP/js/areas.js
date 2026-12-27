import { D } from "./model.js";
import { today, weekStart } from "./dates.js";

export function resetAreas() {
  const current = today(), week = weekStart(current);
  let changed = false;
  D.areas.forEach(area => {
    const resets = { Daily: current, Weekly: week, Monthly: current.slice(0, 7) }, key = Object.hasOwn(resets, area.reset) ? resets[area.reset] : null;
    if (!key || area.rk === key) return;
    if (area.rk) (area.checklist || []).forEach(item => { item.done = false; });
    area.rk = key;
    area.updated_at = new Date().toISOString();
    changed = true;
  });
  return changed;
}
