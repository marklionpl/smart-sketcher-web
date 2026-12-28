import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SW_PATH = path.join(ROOT, "public", "sw.js");
const APP_PATH = path.join(ROOT, "public", "app.js");

function loadServiceWorker({
  origin = "https://sketcher.leotik.pl",
  fetchImpl = async () => {
    throw new Error("offline");
  },
  initialCache = new Map(),
  initialCaches = null,
} = {}) {
  const listeners = new Map();
  const puts = [];
  const waitUntilPromises = [];
  const deletedCaches = [];
  const openedCaches = [];
  const namedCaches = new Map();

  function makeCacheObj(name, seedMap = new Map()) {
    const store = new Map(seedMap);
    return {
      store,
      async addAll(urls) {
        for (const u of urls) {
          store.set(u, { url: u, status: 200 });
        }
      },
      async match(req) {
        const key = typeof req === "string" ? req : req.url;
        if (store.has(key)) return store.get(key);
        try {
          const parsed = new URL(key, origin);
          if (store.has(parsed.pathname)) return store.get(parsed.pathname);
        } catch {
          // Ignore URL parse errors in test mock.
        }
        return undefined;
      },
      async put(req, response) {
        const key = typeof req === "string" ? req : req.url;
        puts.push({ cacheName: name, key, response });
        store.set(key, response);
      },
    };
  }

  if (initialCaches) {
    for (const [name, entries] of Object.entries(initialCaches)) {
      namedCaches.set(name, makeCacheObj(name, entries));
    }
  } else if (initialCache.size > 0) {
    namedCaches.set("default", makeCacheObj("default", initialCache));
  }

  const caches = {
    async open(name) {
      openedCaches.push(name);
      if (!namedCaches.has(name)) {
        namedCaches.set(name, makeCacheObj(name));
      }
      return namedCaches.get(name);
    },
    async keys() {
      return Array.from(namedCaches.keys());
    },
    async delete(name) {
      deletedCaches.push(name);
      return namedCaches.delete(name);
    },
    async match(req) {
      for (const cacheObj of namedCaches.values()) {
        const hit = await cacheObj.match(req);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const self = {
    location: { origin },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {},
    clients: { claim() {} },
  };

  const source = fs.readFileSync(SW_PATH, "utf8");
  const context = {
    self,
    caches,
    fetch: fetchImpl,
    URL,
    Promise,
    Error,
    console,
    Array,
    Set,
  };
  vm.runInNewContext(source, context, { filename: "public/sw.js" });

  function dispatch(type, event) {
    const handler = listeners.get(type);
    assert.ok(handler, `Missing ${type} listener in sw.js`);
    let responded = null;
    const wrapped = {
      ...event,
      waitUntil(promise) {
        waitUntilPromises.push(promise);
      },
      respondWith(promise) {
        responded = promise;
      },
    };
    handler(wrapped);
    return { responded, waitUntilPromises };
  }

  return {
    source,
    namedCaches,
    openedCaches,
    deletedCaches,
    puts,
    waitUntilPromises,
    dispatch,
  };
}

describe("public/sw.js split app & library caches", () => {
  it("keeps LIBRARY_CACHE_NAME in sync between public/sw.js and public/app.js and versions APP_CACHE_NAME", () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const appSource = fs.readFileSync(APP_PATH, "utf8");

    const swAppMatch = /^const APP_CACHE_NAME = "([^"]+)";$/m.exec(swSource);
    const swLibMatch = /^const LIBRARY_CACHE_NAME = "([^"]+)";$/m.exec(swSource);
    const appLibMatch = /const LIBRARY_CACHE_NAME = "([^"]+)";/.exec(appSource);

    assert.ok(swAppMatch, "APP_CACHE_NAME missing in public/sw.js");
    assert.ok(swLibMatch, "LIBRARY_CACHE_NAME missing in public/sw.js");
    assert.ok(appLibMatch, "LIBRARY_CACHE_NAME missing in public/app.js");
    assert.ok(
      swAppMatch[1].startsWith("smart-sketcher-app-v"),
      `APP_CACHE_NAME must start with smart-sketcher-app-v (got ${swAppMatch[1]})`
    );
    assert.equal(swLibMatch[1], "smart-sketcher-library-v1");
    assert.equal(appLibMatch[1], swLibMatch[1]);
  });

  it("precaches /version.json, /, and /pl/ while excluding redirecting index.html paths", () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const match = /const PRECACHE_URLS = \[([\s\S]*?)\];/.exec(swSource);
    assert.ok(match, "PRECACHE_URLS missing in public/sw.js");
    const urls = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

    assert.ok(urls.includes("/version.json"), "PRECACHE_URLS must include /version.json");
    assert.ok(urls.includes("/"), "PRECACHE_URLS must include /");
    assert.ok(urls.includes("/pl/"), "PRECACHE_URLS must include /pl/");
    assert.ok(!urls.includes("/index.html"), "PRECACHE_URLS must not include /index.html");
    assert.ok(!urls.includes("/pl/index.html"), "PRECACHE_URLS must not include /pl/index.html");
  });

  it("deletes legacy and older app caches on activate while preserving APP_CACHE_NAME and LIBRARY_CACHE_NAME", async () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const appCacheName = /^const APP_CACHE_NAME = "([^"]+)";$/m.exec(swSource)[1];
    const libraryCacheName = /^const LIBRARY_CACHE_NAME = "([^"]+)";$/m.exec(swSource)[1];

    const sw = loadServiceWorker({
      initialCaches: {
        "smart-sketcher-v6": new Map(),
        "smart-sketcher-app-v1.2.0-old1234": new Map(),
        [appCacheName]: new Map(),
        [libraryCacheName]: new Map(),
      },
    });

    const { waitUntilPromises } = sw.dispatch("activate", {});
    await Promise.all(waitUntilPromises);

    assert.deepEqual(
      sw.deletedCaches.sort(),
      ["smart-sketcher-app-v1.2.0-old1234", "smart-sketcher-v6"].sort()
    );
    assert.ok(sw.namedCaches.has(appCacheName), "activate must keep APP_CACHE_NAME");
    assert.ok(sw.namedCaches.has(libraryCacheName), "activate must keep LIBRARY_CACHE_NAME");
  });

  it("stores CACHE_URLS offline pack files in LIBRARY_CACHE_NAME", async () => {
    const posted = [];
    const sw = loadServiceWorker({
      fetchImpl: async (url) => ({ ok: true, status: 200, url }),
    });

    const { waitUntilPromises } = sw.dispatch("message", {
      data: {
        type: "CACHE_URLS",
        urls: ["/library/img/dino-trex.webp"],
      },
      ports: [
        {
          postMessage(msg) {
            posted.push(msg);
          },
        },
      ],
    });
    await Promise.all(waitUntilPromises);

    assert.equal(sw.puts.length, 1);
    assert.equal(sw.puts[0].cacheName, "smart-sketcher-library-v1");
    assert.equal(sw.puts[0].key, "/library/img/dino-trex.webp");
    assert.deepEqual({ ...posted.at(-1) }, {
      type: "CACHE_DONE",
      cached: 1,
      total: 1,
      failed: 0,
    });
  });

  it("routes /library/ fetches to LIBRARY_CACHE_NAME, app assets to APP_CACHE_NAME, wraps writes in event.waitUntil, and skips redirects", async () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const appCacheName = /^const APP_CACHE_NAME = "([^"]+)";$/m.exec(swSource)[1];

    const makeRes = (marker, redirected = false) => {
      const res = {
        status: 200,
        redirected,
        marker,
        clone() {
          return { ...res, cloned: true };
        },
      };
      return res;
    };

    const libRes = makeRes("lib");
    const appRes = makeRes("app");
    const redirectRes = makeRes("redirect", true);

    const swLib = loadServiceWorker({ fetchImpl: async () => libRes });
    const libEvent = swLib.dispatch("fetch", {
      request: {
        method: "GET",
        url: "https://sketcher.leotik.pl/library/img/dino-trex.webp",
        mode: "no-cors",
      },
    });
    assert.equal(await libEvent.responded, libRes);
    assert.equal(libEvent.waitUntilPromises.length, 1, "cache.put must be passed to event.waitUntil");
    await Promise.all(libEvent.waitUntilPromises);
    assert.equal(swLib.puts.length, 1);
    assert.equal(swLib.puts[0].cacheName, "smart-sketcher-library-v1");
    assert.equal(swLib.puts[0].key, "https://sketcher.leotik.pl/library/img/dino-trex.webp");

    const swApp = loadServiceWorker({ fetchImpl: async () => appRes });
    const appEvent = swApp.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/styles.css", mode: "no-cors" },
    });
    assert.equal(await appEvent.responded, appRes);
    assert.equal(appEvent.waitUntilPromises.length, 1, "cache.put must be passed to event.waitUntil");
    await Promise.all(appEvent.waitUntilPromises);
    assert.equal(swApp.puts.length, 1);
    assert.equal(swApp.puts[0].cacheName, appCacheName);
    assert.equal(swApp.puts[0].key, "https://sketcher.leotik.pl/styles.css");

    const swRedirect = loadServiceWorker({ fetchImpl: async () => redirectRes });
    const redirectEvent = swRedirect.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/index.html", mode: "navigate" },
    });
    assert.equal(await redirectEvent.responded, redirectRes);
    await Promise.all(redirectEvent.waitUntilPromises);
    assert.equal(swRedirect.puts.length, 0, "redirected responses must not be cached");
  });

  it("falls back to / for EN routes and /pl/ for PL routes when offline", async () => {
    const enFallback = { url: "/", status: 200, marker: "en" };
    const plFallback = { url: "/pl/", status: 200, marker: "pl" };
    const sw = loadServiceWorker({
      initialCache: new Map([
        ["/", enFallback],
        ["/pl/", plFallback],
        ["/index.html", { url: "/index.html", status: 200, marker: "wrong-en" }],
        ["/pl/index.html", { url: "/pl/index.html", status: 200, marker: "wrong-pl" }],
      ]),
    });

    const enRes = await sw.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/offline-route", mode: "navigate" },
    }).responded;
    assert.equal(enRes, enFallback);

    const plRes = await sw.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/pl/offline-route", mode: "navigate" },
    }).responded;
    assert.equal(plRes, plFallback);
  });
});
