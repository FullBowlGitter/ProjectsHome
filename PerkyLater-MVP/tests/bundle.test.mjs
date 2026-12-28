import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const script = fileURLToPath(new URL("../scripts/check-bundle.mjs", import.meta.url));
const projectRoot = fileURLToPath(new URL("../", import.meta.url));

const runCheck = root => spawnSync(process.execPath, [script, root], { encoding: "utf8" });

test("bundle integrity accepts the complete application precache (AUD-019)", () => {
  const result = runCheck(projectRoot);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Bundle integrity passed: APP_VERSION \d+\.\d+\.\d+ \(semver\)/);
  assert.match(result.stdout, /referenced assets and \d+ precached files verified/);
});

test("bundle integrity reports non-semver versions, missing assets, bare imports, and stale entries (AUD-019)", t => {
  const root = mkdtempSync(join(tmpdir(), "perkylater-bundle-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "js"), { recursive: true });
  mkdirSync(join(root, "icons"), { recursive: true });
  writeFileSync(join(root, "js/model.js"), 'export ' + 'const APP_VERSION = "v42";\n');
  writeFileSync(join(root, "sw.js"), 'const V = "perkylater-runtime";\nconst FILES = ["./", "./index.html", "./styles.css", "./js/app.js", "./js/stale.js"];\n');
  writeFileSync(join(root, "index.html"), '<link rel="stylesheet" href="styles.css">\n<link rel="icon" href="icons/icon.png">\n<script type="module" src="js/app.js"></script>\n');
  writeFileSync(join(root, "styles.css"), "");
  writeFileSync(join(root, "icons/icon.png"), "icon");
  writeFileSync(join(root, "js/app.js"), 'import "./missing.js";\nimport "external-package";\n');
  const result = runCheck(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /APP_VERSION must be semantic \(MAJOR\.MINOR\.PATCH\), got "v42"/);
  assert.match(result.stderr, /Missing from sw\.js FILES: icons\/icon\.png/);
  assert.match(result.stderr, /Missing from sw\.js FILES: js\/missing\.js/);
  assert.match(result.stderr, /js\/app\.js: bare import cannot be precached: external-package/);
  assert.match(result.stderr, /Precached file does not exist: js\/stale\.js/);
});
