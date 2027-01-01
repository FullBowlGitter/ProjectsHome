import assert from "node:assert/strict";
import { D, K, fresh, setD, clearUndo } from "/workspace/github__FullBowlGitter__ProjectsHome/PerkyLater-MVP/js/core.js";
import { persistDelete, clearUnsaved } from "/workspace/github__FullBowlGitter__ProjectsHome/PerkyLater-MVP/js/persistence.js";
import { undoDepth } from "/workspace/github__FullBowlGitter__ProjectsHome/PerkyLater-MVP/js/undo.js";
import { storageMock } from "/workspace/github__FullBowlGitter__ProjectsHome/PerkyLater-MVP/tests/storage-mock.mjs";

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.style = {}; this.className = ""; this.classList = { add() {}, remove() {} }; }
  append(...nodes) { this.children.push(...nodes); for (const node of nodes) node.parentNode = this; }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); }
  setAttribute() {}
}
const body = new Element("body"), toast = new Element("toast");
globalThis.document = { body, createElement: tag => new Element(tag), querySelector: selector => selector === "#toast" ? toast : null };
const storage = storageMock();
globalThis.localStorage = storage;
globalThis.setTimeout = () => 1;
globalThis.clearTimeout = () => {};
setD(fresh({ tasks: [{ id: "a", title: "A" }, { id: "b", title: "B" }] }));
clearUndo();
const events = [], original = storage.setItem;
storage.setItem = () => { throw new Error("Quota exceeded"); };
const first = await persistDelete("tasks", "a", { onSaved: () => events.push("first success") });
storage.setItem = original;
const second = await persistDelete("tasks", "b", { onSaved: () => events.push("second success") });
const result = { first, second, events, panelRemaining: !!body.children.length, undoDepth: undoDepth(), storedTasks: JSON.parse(storage.values.get(K)).data.tasks.map(task => task.id) };
console.log(JSON.stringify(result, null, 2));
assert.equal(first, false);
assert.equal(second, true);
assert.deepEqual(result.storedTasks, []);
assert.equal(result.panelRemaining, false);
assert.deepEqual(events, ["second success"]);
clearUnsaved();
