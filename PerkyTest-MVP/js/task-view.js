import { D } from "./model.js";
import { S } from "./core.js";
import { PRIO_LIST, PRIO_INFO, eventKind, normPrio } from "./constants.js";
import { add, today } from "./dates.js";
import { parseTags } from "./tags.js";
import { taskFilt, sortTasks } from "./tasks.js";
import { taskQ } from "./view-state.js";
import { live, isInbox, viewIndexes } from "./view-indexes.js";

export const taskSearchText = (task, indexes = viewIndexes()) => {
  const project = task.project ? indexes.projects.get(task.project) : null, event = task.event ? indexes.events.get(task.event) : null;
  const people = (task.people || []).map(id => indexes.people.get(id)).filter(Boolean), tags = parseTags(task.tags), checklist = task.checklist || [];
  return [task.title, task.notes, task.description, task.priority, project?.title, event?.title, people.map(person => person.nickname || person.name).join(" "), (task.places || []).map(id => indexes.places.get(id)?.name || "").join(" "), tags.join(" "), checklist.map(item => item.t).join(" ")].filter(Boolean).join(" ").toLowerCase();
};

export function groupTasks(list, by) {
  const indexes = viewIndexes();
  if (by === "None") return [{ t: "", c: "", items: list }];
  const current = today(), map = new Map(), put = (key, color, item) => {
    if (!map.has(key)) map.set(key, { t: key, c: color, items: [] });
    map.get(key).items.push(item);
  };
  if (by === "Location") {
    list.forEach(task => {
      const places = (task.places || []).map(id => indexes.places.get(id)).filter(Boolean);
      if (!places.length) put("No location", "var(--mute)", task);
      else places.forEach(place => put(place.name, "var(--acc)", task));
    });
    return [...map.values()].sort((a, b) => a.t === "No location" ? 1 : b.t === "No location" ? -1 : a.t.localeCompare(b.t));
  }
  if (by === "Priority") {
    PRIO_LIST.forEach(priority => map.set(priority, { t: priority, c: PRIO_INFO[priority].col, items: [] }));
    list.forEach(task => map.get(normPrio(task.priority)).items.push(task));
    return [...map.values()].filter(group => group.items.length);
  }
  if (by === "Due date") {
    ["Overdue", "Today", "Next 7 days", "Later", "No due date"].forEach(key => map.set(key, { t: key, c: key === "Overdue" ? "var(--p-ess)" : key === "Today" ? "var(--p-imp)" : "var(--acc)", items: [] }));
    const nextWeek = add(current, 7);
    list.forEach(task => {
      const group = !task.due ? "No due date" : task.due < current ? "Overdue" : task.due === current ? "Today" : task.due <= nextWeek ? "Next 7 days" : "Later";
      map.get(group).items.push(task);
    });
    return [...map.values()].filter(group => group.items.length);
  }
  if (by === "Start date") {
    ["Ready now", "Upcoming start", "No start date"].forEach(key => map.set(key, { t: key, c: key === "Ready now" ? "var(--g)" : "var(--acc)", items: [] }));
    list.forEach(task => {
      const group = !task.start ? "No start date" : task.start <= current ? "Ready now" : "Upcoming start";
      map.get(group).items.push(task);
    });
    return [...map.values()].filter(group => group.items.length);
  }
  if (by === "Project") {
    list.forEach(task => {
      const project = indexes.projects.get(task.project);
      put(project ? project.title : "No project", project ? project.color : "var(--grey)", task);
    });
    return [...map.values()].sort((a, b) => a.t === "No project" ? 1 : b.t === "No project" ? -1 : a.t.localeCompare(b.t));
  }
  if (by === "Tag") {
    list.forEach(task => {
      const tags = parseTags(task.tags);
      if (!tags.length) put("Untagged", "var(--grey)", task);
      else tags.forEach(tag => put("#" + tag, "var(--acc)", task));
    });
    return [...map.values()].sort((a, b) => a.t === "Untagged" ? 1 : b.t === "Untagged" ? -1 : a.t.localeCompare(b.t));
  }
  if (by === "Person") {
    list.forEach(task => {
      const people = (task.people || []).map(id => indexes.people.get(id)).filter(Boolean);
      if (!people.length) put("Unassigned", "var(--grey)", task);
      else people.forEach(person => put(person.me ? "You" : S.people.ti(person), "var(--acc)", task));
    });
    return [...map.values()].sort((a, b) => a.t === "Unassigned" ? 1 : b.t === "Unassigned" ? -1 : a.t.localeCompare(b.t));
  }
  if (by === "Event") {
    list.forEach(task => {
      const event = indexes.events.get(task.event);
      put(event ? event.title : "No linked event", event ? eventKind(event.kind)[1] : "var(--grey)", task);
    });
    return [...map.values()].sort((a, b) => a.t === "No linked event" ? 1 : b.t === "No linked event" ? -1 : a.t.localeCompare(b.t));
  }
  return [{ t: "", c: "", items: list }];
}

const taskFilterMatch = (task, filter, current, includeCompleted = false) => {
  const candidate = includeCompleted ? { ...task, done: false } : task;
  if (filter === "inbox") return isInbox(candidate);
  if (filter === "parked") return (includeCompleted || !task.done) && !task.dropped && (task.parked || !live({ ...candidate, parked: false }));
  if (filter === "dropped") return !!task.dropped;
  if (!live(candidate)) return false;
  if (filter === "overdue") return !!(task.due && task.due < current);
  if (filter === "today") return task.due === current || !!(task.showFromStart && task.start && task.start <= current);
  if (filter.startsWith("p:")) return task.project === filter.slice(2);
  if (filter.startsWith("l:")) return (task.places || []).includes(filter.slice(2));
  return false;
};

export const taskViewTasks = () => {
  const current = today(), allOpen = D.tasks.filter(live);
  let list = allOpen;
  if (taskFilt.length) {
    const seen = new Set(), output = [];
    taskFilt.forEach(filter => D.tasks.filter(task => taskFilterMatch(task, filter, current)).forEach(task => {
      if (!seen.has(task.id)) { seen.add(task.id); output.push(task); }
    }));
    list = output;
  }
  return { allOpen, list };
};

export const currentTaskExportList = () => {
  const current = today(), { list } = taskViewTasks(), query = taskQ.trim().toLowerCase(), indexes = query ? viewIndexes() : null;
  const matches = task => !query || taskSearchText(task, indexes).includes(query);
  const visible = list.filter(matches), completed = D.tasks.filter(task => task.done && matches(task) && (!taskFilt.length || taskFilt.some(filter => taskFilterMatch(task, filter, current, true)))), seen = new Set();
  return [...sortTasks(visible, D.settings.taskSort || "Priority"), ...completed].filter(task => {
    const key = task.id || task;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
