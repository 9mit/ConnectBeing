const CACHE = "soulnest-static-v2";
const ASSETS = ["/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith("soulnest-") && key !== CACHE).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Auth redirects, HTML and RSC responses must never enter a shared browser cache.
  if (event.request.method !== "GET" || url.origin !== self.location.origin ||
      !ASSETS.includes(url.pathname) || url.search || event.request.headers.has("RSC")) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok && !response.redirected) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => undefined));
    }
    return response;
  }).catch(() => caches.match(event.request).then(cached => cached || Response.error())));
});
