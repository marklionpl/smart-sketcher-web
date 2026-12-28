const APP_CACHE_NAME = "smart-sketcher-app-v1.3.0-dev";
const LIBRARY_CACHE_NAME = "smart-sketcher-library-v1";
const PRECACHE_URLS = [
  "/",
  "/pl/",
  "/styles.css",
  "/app.js",
  "/ble-projector.js",
  "/image-processor.js",
  "/step-renderer.js",
  "/version.json",
  "/manifest.webmanifest",
  "/library/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon.svg",
  "/icons/models-silhouettes.svg",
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
    caches.open(APP_CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== APP_CACHE_NAME && key !== LIBRARY_CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_URLS" || !Array.isArray(data.urls)) return;
  const port = event.ports && event.ports[0];

  const validUrls = data.urls.filter((rawUrl) => {
    if (typeof rawUrl !== "string") return false;
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      return parsed.origin === self.location.origin;
    } catch {
      return false;
    }
  });

  event.waitUntil(
    (async () => {
      const cache = await caches.open(LIBRARY_CACHE_NAME);
      let done = 0;
      let failed = 0;
      const total = validUrls.length;

      for (const rawUrl of validUrls) {
        try {
          const existing = await cache.match(rawUrl);
          if (!existing) {
            const response = await fetch(rawUrl);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            await cache.put(rawUrl, response);
          }
        } catch {
          failed += 1;
        }
        done += 1;
        if (port) {
          port.postMessage({ type: "CACHE_PROGRESS", done, total });
        }
      }

      if (port) {
        port.postMessage({
          type: "CACHE_DONE",
          cached: total - failed,
          total,
          failed,
        });
      }
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && !response.redirected) {
          const clone = response.clone();
          const targetCache = url.pathname.startsWith("/library/") ? LIBRARY_CACHE_NAME : APP_CACHE_NAME;
          event.waitUntil(caches.open(targetCache).then((cache) => cache.put(request, clone)));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") {
          const fallback = url.pathname.startsWith("/pl") ? "/pl/" : "/";
          return caches.match(fallback);
        }
        throw new Error("Network unavailable and resource not cached.");
      })
  );
});
