const CACHE_NAME = "smart-sketcher-v2";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/pl/",
  "/pl/index.html",
  "/styles.css",
  "/app.js",
  "/ble-projector.js",
  "/image-processor.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon.svg",
  "/fonts/inter-latin-400-normal.woff2",
  "/fonts/inter-latin-500-normal.woff2",
  "/fonts/inter-latin-600-normal.woff2",
  "/fonts/inter-latin-700-normal.woff2",
  "/fonts/inter-latin-ext-400-normal.woff2",
  "/fonts/inter-latin-ext-500-normal.woff2",
  "/fonts/inter-latin-ext-600-normal.woff2",
  "/fonts/inter-latin-ext-700-normal.woff2",
  "/fonts/jetbrains-mono-latin-400-normal.woff2",
  "/fonts/jetbrains-mono-latin-500-normal.woff2",
  "/fonts/jetbrains-mono-latin-ext-400-normal.woff2",
  "/fonts/jetbrains-mono-latin-ext-500-normal.woff2"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const fallback = url.pathname.startsWith("/pl") ? "/pl/index.html" : "/index.html";
          return caches.match(fallback);
        }
        throw new Error("Network unavailable and resource not cached.");
      })
  );
});
