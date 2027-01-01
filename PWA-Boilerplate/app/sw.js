const RELEASE = "1";
const PREFIX = `pwa-shell:${encodeURIComponent(self.registration.scope)}:`;
const CACHE = `${PREFIX}${RELEASE}`;
const FILES = [
  "./index.html",
  "./styles.css",
  "./main.mjs",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];
const urls = new Set(FILES.map((path) => new URL(path, self.registration.scope).href));
const entry = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) =>
    cache.addAll([...urls].map((url) => new Request(url, { cache: "reload" })))));
});

// Updates wait until old clients close, so a page never swaps release mid-session.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  const key = event.request.mode === "navigate" && url.href === self.registration.scope
    ? entry
    : url.href;
  if (!urls.has(key)) return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE);
      const asset = await cache.match(key);
      if (asset) return asset;
    } catch (error) {
      console.error("Could not read the cached app shell.", error);
    }
    return new Response("The cached release is incomplete. Connect to check for an app update.", { status: 503 });
  })());
});

self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (event.data !== "check-offline" || !port) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const matches = await Promise.all([...urls].map((url) => cache.match(url)));
      port.postMessage({ ready: matches.every(Boolean) });
    } catch (error) {
      console.error("Could not verify offline files.", error);
      port.postMessage({ ready: false });
    }
  })());
});
