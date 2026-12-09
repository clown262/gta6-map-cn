const CACHE_NAME = "gta6-map-cn-v10";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/vendor/ol.css",
  "./assets/vendor/ol.js",
  "./assets/css/app.css",
  "./assets/js/app.js",
  "./assets/data/schema_cn.js",
  "./assets/data/vehicles_cn.js",
  "./assets/data/spawns_places_cn.js",
  "./assets/data/markers_cn.js",
  "./assets/tiles/ocean.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for tiles, icons, vehicle photos; network-first fallback cache for html/js/css
  const isMedia = url.pathname.includes("/assets/tiles/") || url.pathname.includes("/assets/icons/") || url.pathname.includes("/assets/vehicles/");
  if (isMedia) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => caches.match("./assets/tiles/ocean.jpg"));
      })
    );
  } else {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
