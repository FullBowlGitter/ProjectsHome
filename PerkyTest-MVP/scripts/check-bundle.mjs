import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const defaultRoot = fileURLToPath(new URL("../", import.meta.url));

const normaliseFile = value => {
  const normalised = value.replaceAll("\\", "/").replace(/^\.\//, "");
  return normalised || "./";
};

function findBundleIssues(projectRoot = defaultRoot) {
  const root = resolve(projectRoot), issues = [], required = new Set();
  const read = file => readFileSync(resolve(root, file), "utf8");
  const model = read("js/model.js"), worker = read("sw.js"), html = read("index.html");
  const version = model.match(/\bAPP_VERSION\s*=\s*["']([^"']+)["']/)?.[1];
  const cache = worker.match(/\bconst\s+V\s*=\s*["']([^"']+)["']/)?.[1];
  if (!version) issues.push("js/model.js: APP_VERSION could not be read");
  if (!cache) issues.push("sw.js: cache version V could not be read");
  if (version && cache && cache !== `perkylate-${version}`) {
    issues.push(`Version mismatch: js/model.js has ${version}, but sw.js has ${cache}; expected perkylate-${version}`);
  }

  const list = worker.match(/\bconst\s+FILES\s*=\s*\[([\s\S]*?)\]\s*;/)?.[1];
  if (list === undefined) issues.push("sw.js: FILES array could not be read");
  const precached = new Set([...(list || "").matchAll(/["']([^"']+)["']/g)].map(match => normaliseFile(match[1])));
  const localPath = (fromFile, reference) => {
    const clean = reference.trim().split(/[?#]/, 1)[0];
    if (!clean || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(clean)) return null;
    const absolute = resolve(fromFile ? dirname(resolve(root, fromFile)) : root, clean);
    const path = relative(root, absolute).replaceAll("\\", "/");
    if (!path || path === ".." || path.startsWith("../") || isAbsolute(path)) {
      issues.push(`${fromFile || "index.html"}: reference escapes the project root: ${reference}`);
      return null;
    }
    return normaliseFile(path);
  };
  const requireFile = (fromFile, reference) => {
    const path = localPath(fromFile, reference);
    if (path) required.add(path);
  };

  for (const match of html.matchAll(/\s(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi)) {
    requireFile(null, match[1]);
  }
  for (const match of html.matchAll(/\ssrcset\s*=\s*["']([^"']+)["']/gi)) {
    for (const candidate of match[1].split(",")) requireFile(null, candidate.trim().split(/\s+/, 1)[0]);
  }

  const jsRoot = resolve(root, "js");
  const sources = existsSync(jsRoot)
    ? readdirSync(jsRoot).filter(name => name.endsWith(".js")).map(name => `js/${name}`)
    : [];
  if (existsSync(resolve(root, "sw.js"))) sources.push("sw.js");
  const importPatterns = [
    /\bimport\s+(?:[^;]*?\s+from\s+)?["']([^"']+)["']/g,
    /\bexport\s+(?:\*|\{[^}]*\})\s*from\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const file of sources) {
    const source = read(file);
    for (const pattern of importPatterns) {
      for (const match of source.matchAll(pattern)) {
        const specifier = match[1];
        if (!specifier.startsWith(".") && !specifier.startsWith("/")) {
          issues.push(`${file}: bare import cannot be precached: ${specifier}`);
        } else requireFile(file, specifier);
      }
    }
  }

  for (const file of [...required].sort()) {
    if (!precached.has(file)) issues.push(`Missing from sw.js FILES: ${file}`);
  }
  for (const file of [...precached].sort()) {
    if (!existsSync(resolve(root, file))) issues.push(`Precached file does not exist: ${file}`);
  }
  return { issues, required, precached, version, cache };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const projectRoot = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
  try {
    const { issues, required, precached, version, cache } = findBundleIssues(projectRoot);
    if (issues.length) {
      for (const issue of issues) console.error(issue);
      console.error(`Bundle integrity failed with ${issues.length} finding(s).`);
      process.exitCode = 1;
    } else {
      console.log(`Bundle integrity passed: ${version} matches ${cache}; ${required.size} referenced assets and ${precached.size} precached files verified.`);
    }
  } catch (error) {
    console.error(`Bundle integrity could not run: ${error.message}`);
    process.exitCode = 1;
  }
}
