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
} = {}) {
  const listeners = new Map();
  const puts = [];
  const waitUntilPromises = [];
  const cacheMap = new Map(initialCache);

  const cacheObj = {
    async addAll(urls) {
      for (const u of urls) {
        cacheMap.set(u, { url: u, status: 200 });
      }
    },
    async match(req) {
      const key = typeof req === "string" ? req : req.url;
      if (cacheMap.has(key)) return cacheMap.get(key);
      try {
        const parsed = new URL(key, origin);
        if (cacheMap.has(parsed.pathname)) return cacheMap.get(parsed.pathname);
      } catch {
        // Ignore URL parse errors in test mock.
      }
      return undefined;
    },
    async put(req, response) {
      const key = typeof req === "string" ? req : req.url;
      puts.push({ key, response });
      cacheMap.set(key, response);
    },
  };

  const caches = {
    async open() {
      return cacheObj;
    },
    async keys() {
      return [];
    },
    async delete() {
      return true;
    },
    async match(req) {
      return cacheObj.match(req);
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

  return { source, cacheMap, puts, waitUntilPromises, dispatch };
}

describe("public/sw.js offline caching & fallback (PR #1 fix 9)", () => {
  it("keeps CACHE_NAME in sync with OFFLINE_CACHE_NAME in public/app.js", () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const appSource = fs.readFileSync(APP_PATH, "utf8");

    const swMatch = /const CACHE_NAME = "([^"]+)";/.exec(swSource);
    const appMatch = /const OFFLINE_CACHE_NAME = "([^"]+)";/.exec(appSource);
    assert.ok(swMatch, "CACHE_NAME missing in public/sw.js");
    assert.ok(appMatch, "OFFLINE_CACHE_NAME missing in public/app.js");
    assert.equal(swMatch[1], "smart-sketcher-v6");
    assert.equal(appMatch[1], swMatch[1]);
  });

  it("precaches / and /pl/ instead of redirecting /index.html and /pl/index.html", () => {
    const swSource = fs.readFileSync(SW_PATH, "utf8");
    const match = /const PRECACHE_URLS = \[([\s\S]*?)\];/.exec(swSource);
    assert.ok(match, "PRECACHE_URLS missing in public/sw.js");
    const urls = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

    assert.ok(urls.includes("/"), "PRECACHE_URLS must include /");
    assert.ok(urls.includes("/pl/"), "PRECACHE_URLS must include /pl/");
    assert.ok(!urls.includes("/index.html"), "PRECACHE_URLS must not include /index.html");
    assert.ok(!urls.includes("/pl/index.html"), "PRECACHE_URLS must not include /pl/index.html");
  });

  it("wraps cache writes in event.waitUntil and skips redirected responses", async () => {
    const normalRes = {
      status: 200,
      redirected: false,
      clone() {
        return { ...normalRes, cloned: true };
      },
    };
    const redirectedRes = {
      status: 200,
      redirected: true,
      clone() {
        return { ...redirectedRes, cloned: true };
      },
    };

    const swNormal = loadServiceWorker({ fetchImpl: async () => normalRes });
    const res1 = swNormal.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/styles.css", mode: "no-cors" },
    });
    assert.equal(await res1.responded, normalRes);
    assert.equal(res1.waitUntilPromises.length, 1, "cache.put must be passed to event.waitUntil");
    await Promise.all(res1.waitUntilPromises);
    assert.equal(swNormal.puts.length, 1);
    assert.equal(swNormal.puts[0].key, "https://sketcher.leotik.pl/styles.css");

    const swRedirect = loadServiceWorker({ fetchImpl: async () => redirectedRes });
    const res2 = swRedirect.dispatch("fetch", {
      request: { method: "GET", url: "https://sketcher.leotik.pl/index.html", mode: "navigate" },
    });
    assert.equal(await res2.responded, redirectedRes);
    await Promise.all(res2.waitUntilPromises);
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
