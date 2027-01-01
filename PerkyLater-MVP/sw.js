/* PerkyLater service worker: network-first with cache fallback for offline support.
   The cache name is stable and decoupled from APP_VERSION — code updates are picked
   up from the network automatically, so shipping a fix never requires a version bump
   just to bust the cache. APP_VERSION follows semantic versioning (MAJOR.MINOR.PATCH)
   and only changes for user-facing releases. Runtime cache writes are limited to the
   precached app files, so the cache cannot grow beyond the app shell. */
const V = "perkylater-runtime";
const FILES = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png",
  "./js/model.js", "./js/constants.js", "./js/dates.js", "./js/contact-utils.js",
  "./js/exporters.js", "./js/recurrence.js", "./js/tags.js", "./js/quick-input.js",
  "./js/events.js", "./js/calendar.js", "./js/habits.js", "./js/fitness.js",
  "./js/relationships.js", "./js/cache.js", "./js/areas.js", "./js/tasks.js", "./js/ics.js",
  "./js/core.js", "./js/data-state.js", "./js/undo.js", "./js/toast.js",
  "./js/state.js", "./js/sync-merge.js", "./js/persistence.js", "./js/ui.js", "./js/backup.js",
  "./js/capture.js", "./js/trends.js", "./js/entity-view.js", "./js/recipe-view.js",
  "./js/workout.js", "./js/rest-timer.js", "./js/search.js", "./js/data-view.js", "./js/view-state.js",
  "./js/filters.js", "./js/view-utils.js", "./js/view-indexes.js", "./js/card-utils.js",
  "./js/task-view.js", "./js/task-card.js", "./js/day-flow.js", "./js/morning-brew.js",
  "./js/views.js", "./js/app-helpers.js", "./js/app.js",
];
const APP_SHELL = new URL("./index.html", self.location.href).href;
const PRECACHE = new Set(FILES.map(f => new URL(f, self.location.href).href));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("perkylater-") && k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin) return;
  let cacheWrite = Promise.resolve();
  const net = fetch(r).then(res => {
    if (res.ok && PRECACHE.has(r.url)) {
      try {
        const copy = res.clone();
        cacheWrite = Promise.resolve().then(() => caches.open(V)).then(c => c.put(r, copy)).catch(err => console.warn("Cache write failed.", err));
      } catch (err) { console.warn("Cache write failed.", err); }
    }
    return res;
  }).catch(() => null);
  e.waitUntil(net.then(() => cacheWrite));
  e.respondWith((async () => {
    const fresh = await net;
    if (fresh) return fresh;
    try {
      const c = await caches.open(V);
      if (r.mode === "navigate") {
        return (await c.match(APP_SHELL, { ignoreSearch: true })) || (await c.match("./", { ignoreSearch: true })) || new Response("Offline", { status: 503 });
      }
      return (await c.match(r)) || new Response("Offline", { status: 503 });
    } catch {
      return new Response("Offline", { status: 503 });
    }
  })());
});
