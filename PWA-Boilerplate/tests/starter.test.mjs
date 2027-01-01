import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const app = new URL("../app/", import.meta.url);
const scope = "https://example.test/workspace/app/";
const worker = await readFile(new URL("sw.js", app), "utf8");

function startWorker() {
  const listeners = new Map();
  const cacheKeys = new Set();
  const files = new Set();
  const cache = {
    async addAll(requests) {
      await Promise.all(requests.map(async ({ url }) => {
        assert.ok(url.startsWith(scope));
        await readFile(new URL(url.slice(scope.length), app));
      }));
      requests.forEach(({ url }) => files.add(url));
    },
    async match(url) {
      return files.has(url) ? new Response(url) : undefined;
    },
  };
  runInNewContext(worker, {
    URL, Request, Response, console,
    self: {
      registration: { scope },
      clients: { async claim() {} },
      addEventListener: (name, callback) => listeners.set(name, callback),
    },
    caches: {
      async open(key) {
        cacheKeys.add(key);
        return cache;
      },
      async keys() { return [...cacheKeys]; },
      async delete(key) { cacheKeys.delete(key); },
    },
  });
  function dispatch(type, fields = {}) {
    let result;
    listeners.get(type)({
      waitUntil: (task) => { result = task; },
      respondWith: (task) => { result = task; },
      ...fields,
    });
    return result;
  }
  return { dispatch, cacheKeys, files };
}

test("the installed shell serves the subpath offline without swallowing other URLs", async () => {
  const { dispatch } = startWorker();
  await dispatch("install");
  const request = (url, method = "GET") => ({
    request: { url, method, mode: "navigate" },
  });
  const response = await dispatch("fetch", request(`${scope}?source=home`));
  assert.equal(await response.text(), `${scope}index.html`);
  assert.equal(dispatch("fetch", request(`${scope}not-a-route`)), undefined);
  assert.equal(dispatch("fetch", request("https://example.test/workspace/other/")), undefined);
  assert.equal(dispatch("fetch", request(`${scope}index.html`, "POST")), undefined);
});

test("offline readiness requires a complete release, and cleanup leaves sibling caches alone", async () => {
  const { dispatch, cacheKeys, files } = startWorker();
  await dispatch("install");
  const [current] = cacheKeys;
  const previous = `${current.slice(0, current.lastIndexOf(":"))}:previous`;
  const sibling = `pwa-shell:${encodeURIComponent("https://example.test/workspace/other/")}:old`;
  cacheKeys.add(previous);
  cacheKeys.add(sibling);
  await dispatch("activate");
  assert.deepEqual([...cacheKeys].sort(), [current, sibling].sort());

  let ready;
  const verify = () => dispatch("message", {
    data: "check-offline",
    ports: [{ postMessage: (result) => { ready = result.ready; } }],
  });
  await verify();
  assert.equal(ready, true);
  files.delete(`${scope}main.mjs`);
  await verify();
  assert.equal(ready, false);
  const response = await dispatch("fetch", {
    request: { method: "GET", url: `${scope}main.mjs` },
  });
  assert.equal(response.status, 503);
});

test("renamed apps keep the install identity, visual metadata, and offline assets in step", async () => {
  const html = await readFile(new URL("index.html", app), "utf8");
  const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", app), "utf8"));
  assert.equal(manifest.id, `./${html.match(/data-app-id="([a-z0-9-]+)"/)?.[1]}`);
  assert.equal(new URL(manifest.scope, scope).href, scope);
  assert.equal(new URL(manifest.start_url, scope).href, scope);
  assert.equal(manifest.name, html.match(/<title>([^<]+)<\/title>/)?.[1]);
  assert.equal(manifest.theme_color, html.match(/name="theme-color" content="([^"]+)"/)?.[1]);

  const { dispatch, files } = startWorker();
  await dispatch("install");
  const references = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(([, path]) => path);
  const appleIcon = html.match(/rel="apple-touch-icon" sizes="([^"]+)" href="([^"]+)"/);
  assert.ok(appleIcon);
  for (const { src, sizes } of [...manifest.icons, { src: appleIcon[2], sizes: appleIcon[1] }]) {
    const png = await readFile(new URL(src, app));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
    references.push(src);
  }
  for (const path of references) assert.ok(files.has(new URL(path, scope).href), path);
});
