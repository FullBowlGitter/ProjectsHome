import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const BASE = "https://example.test/";
const keyOf = key => typeof key === "string" ? new URL(key, BASE).href : key.url;

function createHarness() {
  const listeners = {}, entries = new Map(), cacheNames = [], deletedCaches = [], warnings = [];
  let fetchImpl = async () => new Response("network"), putImpl = async (key, response) => entries.set(keyOf(key), response);
  const cache = {
    addAll: async () => {},
    match: async (key, options) => entries.get(keyOf(key)) || (options?.ignoreSearch ? entries.get(new URL(keyOf(key)).href.split("?")[0]) : null) || null,
    put: (key, response) => putImpl(key, response),
  };
  const context = {
    self: {
      location: new URL("sw.js", BASE),
      addEventListener: (type, handler) => { listeners[type] = handler; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
    location: new URL(BASE),
    caches: { open: async () => cache, keys: async () => [...cacheNames], delete: async key => { deletedCaches.push(key); return true; } },
    fetch: (...args) => fetchImpl(...args),
    Request, Response, URL, Set, Promise, console: { warn: (...args) => warnings.push(args) }, setTimeout, clearTimeout,
  };
  vm.runInNewContext(source, context, { filename: "sw.js" });
  return {
    entries, cacheNames, deletedCaches, warnings,
    async activate() {
      const waits = [];
      listeners.activate({ waitUntil(promise) { waits.push(Promise.resolve(promise)); } });
      await Promise.all(waits);
    },
    setFetch(handler) { fetchImpl = handler; },
    setPut(handler) { putImpl = handler; },
    start(request) {
      const waits = [];
      let response;
      const event = {
        request,
        waitUntil(promise) { waits.push(Promise.resolve(promise)); },
        respondWith(promise) { response = Promise.resolve(promise); },
      };
      listeners.fetch(event);
      return { event, response, waits };
    },
  };
}

test("activation removes only outdated PerkyLater caches and preserves other origin projects", async () => {
  const harness = createHarness(), active = source.match(/\bconst V = "([^"]+)"/)[1];
  harness.cacheNames.push(active, "perkylater-v54", "perkylater-previous", "other-app-v1", "unrelated");
  await harness.activate();
  assert.deepEqual(harness.deletedCaches, ["perkylater-v54", "perkylater-previous"]);
});

test("network-first serves fresh responses and updates the cache in the background", async () => {
  const harness = createHarness();
  let fetches = 0, puts = 0;
  harness.setFetch(async () => { fetches++; return new Response("fresh module"); });
  harness.setPut(async () => { puts++; });
  const result = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(await (await result.response).text(), "fresh module");
  await Promise.all(result.waits);
  assert.equal(fetches, 1);
  assert.equal(puts, 1);
});

test("offline falls back to the cache for precached modules", async () => {
  const harness = createHarness();
  harness.entries.set("https://example.test/js/core.js", new Response("cached module"));
  harness.setFetch(async () => { throw new TypeError("offline"); });
  const result = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(await (await result.response).text(), "cached module");
});

test("offline navigation falls back to the cached app shell", async () => {
  const harness = createHarness();
  harness.entries.set("https://example.test/index.html", new Response("cached shell"));
  harness.setFetch(async () => { throw new TypeError("offline"); });
  const result = harness.start({ method: "GET", url: BASE, mode: "navigate" });
  assert.equal(await (await result.response).text(), "cached shell");
});

test("offline with no cache entry returns 503", async () => {
  const harness = createHarness();
  harness.setFetch(async () => { throw new TypeError("offline"); });
  const result = harness.start({ method: "GET", url: "https://example.test/js/missing.js", mode: "same-origin" });
  const response = await result.response;
  assert.equal(response.status, 503);
});

test("cache write stays in waitUntil without delaying the fresh response (PL-012)", async () => {
  const harness = createHarness();
  let putStarted = false, putFinished = false, releasePut;
  harness.setFetch(async () => new Response("runtime"));
  harness.setPut(() => {
    putStarted = true;
    return new Promise(resolve => {
      releasePut = () => { putFinished = true; resolve(); };
    });
  });
  const result = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(result.waits.length, 1);
  let responseSettled = false, waitSettled = false;
  result.response.then(() => { responseSettled = true; });
  result.waits[0].then(() => { waitSettled = true; });
  for (let i = 0; i < 10 && !putStarted; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(putStarted, true);
  for (let i = 0; i < 10; i++) await new Promise(resolve => setImmediate(resolve));
  const settledBeforeRelease = { responseSettled, waitSettled };
  releasePut();
  const response = await result.response;
  await Promise.all(result.waits);
  assert.deepEqual(settledBeforeRelease, { responseSettled: true, waitSettled: false });
  assert.equal(await response.text(), "runtime");
  assert.equal(putFinished, true);
  assert.equal(responseSettled, true);
  assert.equal(waitSettled, true);
});

test("cache write failure is logged without replacing the fresh response (PL-012)", async () => {
  const harness = createHarness();
  harness.setFetch(async () => new Response("fresh despite cache failure"));
  harness.setPut(async () => { throw new Error("quota"); });
  const result = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  const response = await result.response;
  await Promise.all(result.waits);
  assert.equal(await response.text(), "fresh despite cache failure");
  assert.equal(harness.warnings.length, 1);
  assert.equal(harness.warnings[0][0], "Cache write failed.");
  assert.match(String(harness.warnings[0][1]), /quota/);
});

test("runtime cache writes are limited to precached app files (PL-008)", async () => {
  const harness = createHarness();
  let puts = 0;
  harness.setFetch(async () => new Response("network data"));
  harness.setPut(async () => { puts++; });
  const unknown = harness.start({ method: "GET", url: "https://example.test/api/data", mode: "same-origin" });
  assert.equal(await (await unknown.response).text(), "network data", "unknown files are still served from the network");
  await Promise.all(unknown.waits);
  assert.equal(puts, 0, "unknown same-origin files are never written to the runtime cache");
  const known = harness.start({ method: "GET", url: "https://example.test/styles.css", mode: "same-origin" });
  assert.equal(await (await known.response).text(), "network data");
  await Promise.all(known.waits);
  assert.equal(puts, 1, "precached app files still refresh their cache entries");
});

test("offline asset lookups match exact URLs only, without ignoreSearch (PL-008)", async () => {
  const harness = createHarness();
  harness.entries.set("https://example.test/js/core.js", new Response("cached module"));
  harness.setFetch(async () => { throw new TypeError("offline"); });
  const exact = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(await (await exact.response).text(), "cached module");
  const query = harness.start({ method: "GET", url: "https://example.test/js/core.js?v=2", mode: "same-origin" });
  assert.equal((await query.response).status, 503, "a query-string variant must not match a different cached URL");
});

test("offline navigation with a query string still falls back to the app shell (PL-008)", async () => {
  const harness = createHarness();
  harness.entries.set("https://example.test/index.html", new Response("cached shell"));
  harness.setFetch(async () => { throw new TypeError("offline"); });
  const result = harness.start({ method: "GET", url: `${BASE}?utm_source=shortcut`, mode: "navigate" });
  assert.equal(await (await result.response).text(), "cached shell");
});
