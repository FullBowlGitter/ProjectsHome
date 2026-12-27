/* Perkylate service worker: caches the app shell and serves it offline.
   Navigation and precached files come from the active version so HTML and modules
   cannot mix versions. Change V whenever the cached files change. */
const V = "perkylate-v47";
const FILES = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png",
  "./js/model.js", "./js/constants.js", "./js/dates.js", "./js/contact-utils.js",
  "./js/exporters.js", "./js/recurrence.js", "./js/tags.js", "./js/quick-input.js",
  "./js/events.js", "./js/calendar.js", "./js/habits.js", "./js/fitness.js",
  "./js/relationships.js", "./js/cache.js", "./js/areas.js", "./js/tasks.js", "./js/ics.js",
  "./js/core.js", "./js/data-state.js", "./js/undo.js", "./js/toast.js",
  "./js/state.js", "./js/ui.js", "./js/backup.js",
  "./js/capture.js", "./js/trends.js", "./js/entity-view.js", "./js/recipe-view.js",
  "./js/workout.js", "./js/rest-timer.js", "./js/search.js", "./js/data-view.js", "./js/view-state.js",
  "./js/filters.js", "./js/view-utils.js", "./js/view-indexes.js", "./js/card-utils.js",
  "./js/task-view.js", "./js/task-card.js", "./js/day-flow.js", "./js/morning-brew.js",
  "./js/views.js", "./js/app-helpers.js", "./js/app.js",
];
const APP_SHELL = new URL("./index.html", self.location.href).href;
const PRECACHE_PATHS = new Set(FILES.map(f => new URL(f, self.location.href).pathname));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("perkylate-") && k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== "GET" || url.origin !== location.origin) return;
  if (r.mode === "navigate" || PRECACHE_PATHS.has(url.pathname)) {
    e.respondWith((async () => {
      try {
        const c = await caches.open(V), key = r.mode === "navigate" ? APP_SHELL : r;
        const hit = await c.match(key, { ignoreSearch: true });
        if (hit) return hit;
        if (r.mode === "navigate") {
          const root = await c.match("./", { ignoreSearch: true });
          if (root) return root;
        }
        return await fetch(r);
      } catch {
        return new Response("Offline", { status: 503 });
      }
    })());
    return;
  }
  const net = fetch(r).then(async res => {
    if (res.ok) {
      const c = await caches.open(V);
      try { await c.put(r, res.clone()); } catch (err) { console.warn("Cache write failed.", err); }
    }
    return res;
  }).catch(() => null);
  e.waitUntil(net);
  e.respondWith((async () => {
    try {
      const c = await caches.open(V);
      return (await c.match(r, { ignoreSearch: true })) || (await net) || new Response("Offline", { status: 503 });
    } catch {
      return (await net) || new Response("Offline", { status: 503 });
    }
  })());
});
