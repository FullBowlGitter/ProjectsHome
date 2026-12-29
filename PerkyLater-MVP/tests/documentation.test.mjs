import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("root contributor guidance links to the authoritative project release policy (PL-015)", () => {
  const root = read("../../README.md");
  assert.doesNotMatch(root, /APP_VERSION v\d+/);
  assert.doesNotMatch(root, /Bump the cache name/i);
  assert.ok(root.includes("`js/model.js`"), "Root guidance locates the current version source");
  assert.ok(root.includes("`perkylater-runtime`"), "Root guidance names the stable cache");
  assert.ok(root.includes("[Release checklist](PerkyLater-MVP/README.md#release-checklist)"), "Root links to the project release checklist");
});

test("navigation documentation matches the accepted memory-only behavior (PL-016)", () => {
  const project = read("../README.md"), manifest = JSON.parse(read("../manifest.webmanifest")), views = read("../js/views.js"), app = read("../js/app.js");
  assert.ok(project.includes("## Navigation behavior"));
  assert.match(project, /Reloads and installed cold starts open the default view/);
  assert.match(project, /deep links, route restoration, and manifest shortcuts are not supported/);
  assert.match(project, /Back\/Forward traverse browser documents, not application tabs/);
  assert.equal(manifest.start_url, "./index.html");
  for (const source of [views, app]) assert.doesNotMatch(source, /pushState|replaceState|popstate|hashchange/);
});

test("Unreleased notes cover every user-facing audit workstream (P5-AUD-001)", () => {
  const unreleased = read("../CHANGELOG.md").split("\n## 0.1.0")[0];
  for (const [label, pattern] of [
    ["calendar timestamps", /calendar events without valid modification timestamps/i],
    ["ICS filter dates", /invalid calendar export filter dates/i],
    ["required fields", /required-field instructions/i],
    ["Undo toast", /Undo toast dismissal/i],
    ["form fonts", /form-control text to at least 16px/i],
    ["cache responses", /fresh network responses from cache writes/i],
    ["persistent storage", /persistent-storage status/i],
    ["install colors", /static install background/i],
  ]) assert.match(unreleased, pattern, label);
});

test("project release policy matches the implementation version and cache strategy (PL-015)", () => {
  const project = read("../README.md"), model = read("../js/model.js"), worker = read("../sw.js");
  const version = model.match(/APP_VERSION = "(\d+\.\d+\.\d+)"/)?.[1];
  assert.ok(version, "APP_VERSION is semantic");
  assert.ok(project.includes("`APP_VERSION` follows semantic versioning"));
  assert.ok(project.includes("`perkylater-runtime`"));
  assert.ok(worker.includes('const V = "perkylater-runtime"'));
  assert.match(project, /no version bump is needed for cache busting/);
  assert.ok(project.includes("Internal-only changes") && project.includes("do not require a version bump"));
});
