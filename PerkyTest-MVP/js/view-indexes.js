import { D } from "./model.js";
import { isLiveTask } from "./tasks.js";

let renderIndexes = null;

const indexById = records => {
  const map = new Map();
  records.forEach(record => { if (!map.has(record.id)) map.set(record.id, record); });
  return map;
};

export const buildViewIndexes = () => {
  const tasks = indexById(D.tasks), childMap = new Map();
  D.tasks.forEach(task => {
    if (task.parentTask) {
      if (!childMap.has(task.parentTask)) childMap.set(task.parentTask, []);
      childMap.get(task.parentTask).push(task);
    }
  });
  return {
    projects: indexById(D.projects),
    events: indexById(D.events),
    people: indexById(D.people),
    places: indexById(D.places),
    tasks,
    childMap,
  };
};

export const setRenderIndexes = value => { renderIndexes = value; };
export const viewIndexes = () => renderIndexes || buildViewIndexes();
export const live = task => isLiveTask(task, renderIndexes?.projects || indexById(D.projects));
export const isInbox = task => live(task) && !task.project && !task.area && !task.due && !task.start && !task.next;
