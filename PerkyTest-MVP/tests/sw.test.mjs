import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const BASE = "https://example.test/";
const keyOf = key => typeof key === "string" ? new URL(key, BASE).href : key.url;

function createHarness() {
  const listeners = {}, entries = new Map(), cacheNames = [], deletedCaches = [];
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
    Request, Response, URL, Set, Promise, console, setTimeout, clearTimeout,
  };
  vm.runInNewContext(source, context, { filename: "sw.js" });
  return {
    entries, cacheNames, deletedCaches,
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

test("activation removes only outdated Perkylate caches and preserves other origin projects (final audit)", async () => {
  const harness = createHarness(), active = source.match(/\bconst V = "([^"]+)"/)[1];
  harness.cacheNames.push(active, "perkylate-previous", "other-app-v1", "unrelated");
  await harness.activate();
  assert.deepEqual(harness.deletedCaches, ["perkylate-previous"]);
});

test("precached modules and navigation are served from the active cache without network (AUD-013)", async () => {
  const harness = createHarness();
  harness.entries.set("https://example.test/js/core.js", new Response("cached module"));
  harness.entries.set("https://example.test/index.html", new Response("cached shell"));
  let fetches = 0;
  harness.setFetch(async () => { fetches++; return new Response("network"); });
  const moduleResult = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(await (await moduleResult.response).text(), "cached module");
  const navigationResult = harness.start({ method: "GET", url: BASE, mode: "navigate" });
  assert.equal(await (await navigationResult.response).text(), "cached shell");
  assert.equal(fetches, 0);
  assert.equal(moduleResult.waits.length, 0);
  assert.equal(navigationResult.waits.length, 0);
});

test("precached misses use network without mutating the active cache in the background (AUD-013)", async () => {
  const harness = createHarness();
  let fetches = 0, puts = 0;
  harness.setFetch(async () => { fetches++; return new Response("new module"); });
  harness.setPut(async () => { puts++; });
  const result = harness.start({ method: "GET", url: "https://example.test/js/core.js", mode: "same-origin" });
  assert.equal(await (await result.response).text(), "new module");
  await Promise.all(result.waits);
  assert.equal(fetches, 1);
  assert.equal(puts, 0);
});

test("runtime waitUntil and response include the cache write (AUD-013)", async () => {
  const harness = createHarness();
  let putStarted = false, putFinished = false, releasePut;
  harness.setFetch(async () => new Response("runtime"));
  harness.setPut(() => {
    putStarted = true;
    return new Promise(resolve => {
      releasePut = () => { putFinished = true; resolve(); };
    });
  });
  const result = harness.start({ method: "GET", url: "https://example.test/api/data", mode: "same-origin" });
  assert.equal(result.waits.length, 1);
  let responseSettled = false, waitSettled = false;
  result.response.then(() => { responseSettled = true; });
  result.waits[0].then(() => { waitSettled = true; });
  for (let i = 0; i < 10 && !putStarted; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(putStarted, true);
  assert.equal(responseSettled, false);
  assert.equal(waitSettled, false);
  releasePut();
  const response = await result.response;
  await Promise.all(result.waits);
  assert.equal(await response.text(), "runtime");
  assert.equal(putFinished, true);
  assert.equal(responseSettled, true);
  assert.equal(waitSettled, true);
});
