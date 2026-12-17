/* MediAce service worker.
   IMPORTANT for GitHub Pages: this file must sit NEXT TO index.html in the
   repository root as "sw.js" (not inside assets/), so its scope covers the
   whole app under a project subpath such as /mediace/.
   It caches only the app shell for fast repeat loads and an offline
   fallback. Supabase API/auth responses (questions, answers, subscriptions)
   are NEVER cached. */
"use strict";

var CACHE = "mediace-shell-v6";
var BASE = self.registration.scope; /* e.g. https://user.github.io/mediace/ */
var SHELL = [
  BASE,
  BASE + "index.html",
  BASE + "assets/manifest.webmanifest",
  BASE + "assets/icon-192.png",
  BASE + "assets/icon-512.png",
  BASE + "assets/icon-maskable-512.png",
  BASE + "assets/apple-touch-icon.png",
  BASE + "assets/raast-qr-800.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function offlinePage() {
  return new Response(
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">" +
    "<title>MediAce — Offline</title></head>" +
    "<body style=\"margin:0;font-family:system-ui,sans-serif;background:#f2f7f8;color:#0b2531;" +
    "display:grid;place-items:center;min-height:100dvh;padding:24px;text-align:center\">" +
    "<main><h1 style=\"color:#06384a\">You are offline</h1>" +
    "<p style=\"line-height:1.6;max-width:420px\">MediAce needs an internet connection to load your " +
    "question bank and account. Reconnect and reopen MediAce — your progress on this device is safe.</p>" +
    "<button onclick=\"location.reload()\" style=\"background:#0b7f8c;color:#fff;border:0;border-radius:12px;" +
    "padding:13px 22px;font-weight:700;font-size:16px\">Try again</button></main></body></html>",
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url = new URL(request.url);

  /* Never cache Supabase (questions/answers/auth/subscriptions) or any API. */
  if (url.hostname.endsWith(".supabase.co") || url.pathname.indexOf("/rest/v1/") !== -1 ||
      url.pathname.indexOf("/auth/v1/") !== -1) {
    return; /* network only */
  }

  /* Page navigations: network first, then cached shell, then offline page. */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(function (response) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(BASE + "index.html", copy); });
          return response;
        })
        .catch(function () {
          return caches.match(BASE + "index.html").then(function (cached) {
            return cached || caches.match(BASE).then(function (root) {
              return root || offlinePage();
            });
          });
        })
    );
    return;
  }

  /* Google Fonts: cache-first so repeat loads are fast. */
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.match(request).then(function (cached) {
        return cached || fetch(request).then(function (response) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
          return response;
        });
      })
    );
    return;
  }

  /* Same-origin static assets (icons, QR, manifest): stale-while-revalidate. */
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then(function (cached) {
        var network = fetch(request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
          }
          return response;
        }).catch(function () { return cached; });
        return cached || network;
      })
    );
  }
});
