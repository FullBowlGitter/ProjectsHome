import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const filesIn = (folder, extension) => readdirSync(resolve(root, folder))
  .filter(name => name.endsWith(extension))
  .map(name => resolve(root, folder, name));
const files = [...filesIn("js", ".js"), ...filesIn("tests", ".mjs"), ...filesIn("scripts", ".mjs")];
const fileSet = new Set(files);
const importPattern = /import\s+([\s\S]*?)\s+from\s+["']([^"']+)["']\s*;?/g;
const sources = new Map(files.map(file => [file, readFileSync(file, "utf8")]));
const imports = [];
const exportsByFile = new Map();
const findings = [];

function parseBindings(clause) {
  const bindings = [], named = clause.match(/\{([\s\S]*?)\}/);
  if (named) {
    for (const part of named[1].split(",")) {
      const text = part.trim();
      if (!text) continue;
      const [imported, local] = text.split(/\s+as\s+/);
      bindings.push({ imported, local: local || imported });
    }
  }
  const before = clause.slice(0, clause.indexOf("{") >= 0 ? clause.indexOf("{") : clause.length);
  const defaultMatch = before.match(/^\s*([A-Za-z_$][\w$]*)\s*,?/);
  if (defaultMatch) bindings.push({ imported: "default", local: defaultMatch[1] });
  const namespace = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
  if (namespace) bindings.push({ imported: "*", local: namespace[1] });
  return bindings;
}

for (const [file, source] of sources) {
  const exported = new Set();
  exportsByFile.set(file, exported);
  for (const match of source.matchAll(/export\s*\{([^}]+)\}\s*;?/g)) {
    for (const part of match[1].split(",")) {
      const text = part.trim();
      if (!text) continue;
      const [local, alias] = text.split(/\s+as\s+/);
      exported.add(alias || local);
    }
  }
  for (const match of source.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) exported.add(match[1]);
  for (const match of source.matchAll(/export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) exported.add(match[1]);
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[2];
    const resolved = specifier.startsWith(".") ? resolve(dirname(file), specifier) : specifier;
    for (const binding of parseBindings(match[1])) {
      const record = { file, specifier, resolved, ...binding };
      imports.push(record);
    }
  }
}

for (const record of imports) {
  if (!fileSet.has(record.resolved) || record.imported === "default" || record.imported === "*") continue;
  if (!exportsByFile.get(record.resolved)?.has(record.imported)) {
    findings.push(`${relative(root, record.file)}: missing export ${record.imported} from ${record.specifier}`);
  }
}

for (const [file, exported] of exportsByFile) {
  for (const name of exported) {
    const consumed = imports.some(record => record.resolved === file && record.imported === name);
    if (!consumed) findings.push(`${relative(root, file)}: unconsumed export ${name}`);
  }
}

if (!findings.length) {
  for (const file of filesIn("js", ".js")) {
    try { await import(pathToFileURL(file).href); }
    catch (error) { findings.push(`${relative(root, file)}: module import failed: ${error.message}`); }
  }
}

if (findings.length) {
  for (const finding of findings) console.error(finding);
  console.error(`Module lint failed with ${findings.length} finding(s).`);
  process.exitCode = 1;
} else {
  console.log(`Module lint passed: ${files.length} files, ${imports.length} imported bindings, ${[...exportsByFile.values()].reduce((n, set) => n + set.size, 0)} exports; no missing or unconsumed exports; application modules loaded.`);
}
