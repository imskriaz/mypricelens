/* PriceLens service worker — offline browsing of the last prices.
 *
 * Strategy:
 *  · Documents (pages): network-first → cache fallback → /offline.
 *    Fresh pages always win when online; the last-seen copy serves offline.
 *  · Product/pricing APIs (GET): stale-while-revalidate — instant paint from
 *    the cache, refresh in the background so the NEXT open is current.
 *  · Static assets: cache-first (icons, manifest, fonts, images).
 *
 * Dev-server friendliness: HMR/websocket paths are skipped entirely.
 */
const VERSION = "pricelens-v2";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;
const ASSETS = `${VERSION}-assets`;

const PRECACHE = ["/offline", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/logo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isDataApi = (url) =>
  url.pathname.startsWith("/api/products") ||
  url.pathname.startsWith("/api/search") ||
  url.pathname.startsWith("/api/cart/summary") ||
  url.pathname.startsWith("/api/overview") ||
  url.pathname.startsWith("/api/country");
const isStaticAsset = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/icon-") ||
  url.pathname.startsWith("/logo") ||
  /\.(?:png|jpg|jpeg|webp|avif|svg|ico|woff2?)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // hotlinked shop images etc. — let the browser handle them
  // skip dev-only machinery
  if (url.pathname.startsWith("/_next/webpack") || url.pathname.startsWith("/__next")) return;
  if (url.pathname.startsWith("/_next/image")) return; // on-demand optimizer — network only
  if (url.pathname.startsWith("/admin")) return; // admin console always needs fresh data
  if (url.pathname === "/sw.js") return;

  // pages: network-first, cache fallback, offline page last
  if (req.mode === "navigate" || (req.headers.get("accept") ?? "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(PAGES).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.match(req).then(
            (hit) =>
              hit ??
              caches.match("/offline").then((off) => off ?? new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } }))
          )
        )
    );
    return;
  }

  // pricing data: stale-while-revalidate (offline browsing of last prices)
  if (isDataApi(url)) {
    event.respondWith(
      caches.open(DATA).then(async (cache) => {
        const hit = await cache.match(req);
        const refresh = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        return hit ?? (await refresh) ?? new Response(JSON.stringify({ offline: true }), { status: 503, headers: { "content-type": "application/json" } });
      })
    );
    return;
  }

  // static assets: cache-first
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          return new Response("", { status: 504 });
        }
      })
    );
  }
});

/* allow the app to trigger a cache purge (new deploy) */
self.addEventListener("message", (event) => {
  if (event.data === "pricelens:purge") {
    caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
  }
});
