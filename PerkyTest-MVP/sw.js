/* Perkylate service worker: caches the app shell and serves it offline.
   Page loads (including a cold launch after the iOS app is swiped closed) try the
   network first, so the latest index.html loads when online. If the network is
   slow or down, the cached copy is used instead.
   Change V whenever the cached files change so devices clear old caches. */
const V = "perkylate-v27";
const FILES = ["./", "./index.html", "./styles.css", "./manifest.webmanifest", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./js/core.js", "./js/state.js", "./js/ui.js", "./js/views.js", "./js/app.js"];
const PAGE_WAIT_MS = 4000;
const APP_SHELL = new URL("./index.html", self.location.href).href;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function latestPage(e) {
  const c = await caches.open(V);
  let putPromise = Promise.resolve();
  const net = fetch(e.request, { cache: "no-cache" }).then(res => {
    if (!res.ok) throw new Error("bad status");
    // Keep both shell keys fresh and let waitUntil() hold the event open until the writes finish
    putPromise = Promise.all([c.put(APP_SHELL, res.clone()), c.put("./", res.clone())]).catch(() => {});
    return res;
  });
  e.waitUntil(net.then(() => putPromise).catch(() => {}));
  let timer;
  const wait = new Promise(done => { timer = setTimeout(() => done(null), PAGE_WAIT_MS); });
  try {
    const res = await Promise.race([net, wait]);
    clearTimeout(timer);
    if (res) return res;
  } catch (err) {
    clearTimeout(timer);
    console.warn("Network-first page request failed; using cached shell.", err);
  }
  return (await c.match(APP_SHELL)) || (await c.match("./")) || (await net.catch(() => null)) || new Response("Offline", { status: 503 });
}

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  if (r.mode === "navigate") { e.respondWith(latestPage(e)); return; }
  e.respondWith((async () => {
    const c = await caches.open(V);
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => {
      if (res.ok) c.put(r, res.clone()).catch(err => console.warn("Cache write failed.", err));
      return res;
    }).catch(() => null);
    e.waitUntil(net);
    return hit || (await net) || new Response("Offline", { status: 503 });
  })());
});
