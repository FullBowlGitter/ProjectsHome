import { esc, today, diffDays, fmt, isYmd, normPrio, parseTags } from "./core.js";
import { PX } from "./ui.js";
import { openC } from "./view-state.js";
import { viewIndexes } from "./view-indexes.js";
import { editButton, navPill } from "./card-utils.js";
import { taskSearchText } from "./task-view.js";

export function taskCard(task, compact) {
  const current = today(), priority = normPrio(task.priority), indexes = viewIndexes();
  const due = isYmd(task.due) ? task.due : "", start = isYmd(task.start) ? task.start : "", overdue = !task.done && due !== "" && due < current;
  const project = task.project ? indexes.projects.get(task.project) : null;
  const event = task.event ? indexes.events.get(task.event) : null;
  const parent = task.parentTask ? indexes.tasks.get(task.parentTask) : null;
  const children = indexes.childMap.get(task.id) || [];
  const people = (task.people || []).map(id => indexes.people.get(id)).filter(Boolean);
  const tags = parseTags(task.tags), pills = [];
  if (overdue) pills.push(`<span class="pill ov">${PX.flag(11)} OVERDUE · ${diffDays(due, current)}d</span>`);
  pills.push(`<span class="pill p-${priority}">${priority}</span>`);
  if (project) pills.push(navPill("projects", project.id, "proj", esc(project.title), project.color || "var(--acc)"));
  if (due && !overdue) pills.push(`<span class="pill mono">Due ${esc(fmt(due))}</span>`);
  if (start) pills.push(`<span class="pill tag">Start ${esc(fmt(start))}${task.showFromStart ? " · Home" : ""}</span>`);
  if (event) pills.push(navPill("events", event.id, "tag", `📅 ${esc(event.title)}`));
  (task.places || []).map(id => indexes.places.get(id)).filter(Boolean).forEach(place => pills.push(navPill("places", place.id, "tag", `📍 ${esc(place.name)}`)));
  people.forEach(person => pills.push(navPill("people", person.id, "tag", `👤 ${esc(person.me ? "You" : person.nickname || person.name)}`)));
  tags.forEach(tag => pills.push(`<span class="pill tag">#${esc(tag)}</span>`));
  const mini = due ? [`<span class="pill ${overdue ? "ov" : "mono"}">${overdue ? PX.flag(11) + " " : ""}Due ${esc(fmt(due))}</span>`] : [], shown = compact === true ? mini : pills;
  const checklist = task.checklist || [], completed = checklist.filter(item => item.done).length, open = openC.has(task.id);
  const searchText = taskSearchText(task, indexes);
  return `<div class="it ${task.done ? "done" : ""} ${overdue ? "overdue" : ""}" data-search="${esc(searchText)}" data-card="edit" data-type="tasks" data-id="${esc(task.id)}">
    <button type="button" class="ck ${task.done ? "on" : ""}" data-p="${priority}" data-a="tog" data-id="${esc(task.id)}" aria-label="Mark ${esc(task.title)} ${task.done ? "not done" : "done"}"></button>
    <div class="card-body">
      ${editButton("tasks", task.id, `<span class="tx"><b>${esc(task.title)}</b></span>`)}
      ${shown.length ? `<div class="card-pills">${shown.join("")}</div>` : ""}
      ${parent ? `<div class="card-pills task-parent"><span class="mute">Parent task:</span>${navPill("tasks", parent.id, "tag", esc(parent.title))}</div>` : ""}
      ${children.length ? `<div class="card-pills task-children"><span class="mute">Child tasks:</span>${children.map(child => navPill("tasks", child.id, "tag", esc(child.title))).join("")}</div>` : ""}
      ${task.parked || task.dropped ? `<div class="clrow"><button type="button" class="sm" data-a="tunpark" data-id="${esc(task.id)}">Restore</button></div>` : ""}
      ${checklist.length ? `<div class="clrow"><span class="pill ${completed === checklist.length ? "done" : "tag"}">☑ ${completed}/${checklist.length}</span><button type="button" class="sm cltog" data-a="tcl" data-id="${esc(task.id)}" aria-expanded="${open}">${open ? "Hide" : "Show"} checklist ${open ? "▴" : "▾"}</button></div>` : ""}
      ${checklist.length && open ? `<div class="cl">${completed === checklist.length ? `<p class="mute">All done.</p>` : checklist.map((item, index) => item.done ? "" : `<div class="clr-row"><div class="clr" data-a="tchk" data-id="${esc(task.id)}" data-i="${index}" role="checkbox" tabindex="0" aria-checked="${!!item.done}"><span class="cb ${item.done ? "on" : ""}"></span><span class="clr-text">${esc(item.t)}</span></div><button type="button" class="chk-convert" data-a="chk2task" data-id="${esc(task.id)}" data-i="${index}" aria-label="Convert ${esc(item.t)} to task" title="Convert to task">Convert</button></div>`).join("")}<div class="cl-add-row"><input type="text" class="cl-add-input" data-cl-add="${esc(task.id)}" aria-label="Add checklist item" placeholder="Add checklist item"><button type="button" class="sm cl-add-button" data-a="cladd" data-id="${esc(task.id)}" aria-label="Add checklist item">+</button></div></div>` : ""}
    </div>
  </div>`;
}
