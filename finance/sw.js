// HLO Finance Tracker service worker.
// Scope: /finance/* (this file lives under /finance/, so its default scope
// covers every finance page — that is all this app needs).
// Strategy: cache-first for finance pages and static assets, network-first
// for /api/ calls (data must always be fresh). No image uploads exist, so
// nothing sensitive is ever cached here.
// Cache version: bump this string EVERY time any finance page or asset
// changes. The activate handler deletes every cache with a different
// name, so a bump is what guarantees visitors stop being served the
// previous version. (A stale v1 cache is why the Transactions page kept
// showing the pre-fix Dashboard link after the link fix — the cache name
// had not changed, so the old cached HTML was never purged.)
var CACHE = "hlo-finance-v4";
var PRECACHE = [
  "/finance/",
  "/finance/add",
  "/finance/transactions",
  "/finance/reports",
  "/finance/setup",
  "/finance/settings",
  "/finance/manifest.webmanifest",
  "/finance/icon-192.png",
  "/finance/icon-512.png",
  "/assets/styles.css",
  "/assets/main.js",
  "/assets/finance.js",
  "/assets/logo.webp",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(PRECACHE);
    }).catch(function () {
      // Precache is best-effort; the app still works online without it.
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);
  if (event.request.method !== "GET") return;

  // API calls: network first, fall back to cache only for reads that were
  // cached before (writes never come through here as GET).
  if (url.pathname.indexOf("/api/") === 0) {
    event.respondWith(
      fetch(event.request).then(function (res) {
        return res;
      }).catch(function () {
        return caches.match(event.request);
      })
    );
    return;
  }

  // Finance pages and same-origin static assets: cache first, refresh in
  // the background so repeat visits are instant but never stale for long.
  if (url.origin === self.location.origin && (url.pathname.indexOf("/finance/") === 0 || url.pathname.indexOf("/assets/") === 0)) {
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        var network = fetch(event.request).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
          }
          return res;
        }).catch(function () { return cached; });
        return cached || network;
      })
    );
  }
});
