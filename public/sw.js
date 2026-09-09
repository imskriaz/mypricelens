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
// Standalone packaging replaces this development value with the immutable
// release ID so every successful deployment rotates its public caches.
const VERSION = "pricelens-development-v5";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;
const ASSETS = `${VERSION}-assets`;

const PRECACHE = ["/offline", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png", "/logo.svg"];
const CACHE_LIMITS = new Map([[PAGES, 40], [DATA, 30], [ASSETS, 100]]);

async function putBounded(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
  const limit = CACHE_LIMITS.get(cacheName);
  if (!limit) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}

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
  url.pathname.startsWith("/api/offline/snapshot") ||
  url.pathname.startsWith("/api/search") ||
  url.pathname.startsWith("/api/country-meta");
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
  // Never cache authenticated or potentially personalized pages. A stale
  // offline response must not expose one account's data to another user.
  if (url.pathname === "/me" || url.pathname.startsWith("/me/") ||
      url.pathname === "/support" || url.pathname.startsWith("/support/") ||
      url.pathname === "/login" || url.pathname.startsWith("/login/")) return;
  if (url.pathname === "/sw.js") return;

  // pages: network-first, cache fallback, offline page last
  if (req.mode === "navigate" || (req.headers.get("accept") ?? "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const policy = res.headers.get("cache-control") ?? "";
          // Next marks personalized server-rendered pages private/no-store.
          // Never copy those responses into the shared browser cache.
          if (res.ok && !/(?:private|no-store)/i.test(policy) && !res.headers.has("set-cookie")) {
            const copy = res.clone();
            putBounded(PAGES, req, copy).catch(() => {});
          }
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
            const policy = res.headers.get("cache-control") ?? "";
            if (res.ok && !/(?:private|no-store)/i.test(policy) && !res.headers.has("set-cookie")) {
              putBounded(DATA, req, res.clone()).catch(() => {});
            }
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
          if (res.ok) putBounded(ASSETS, req, res.clone()).catch(() => {});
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
    return;
  }
  if (event.data?.type === "pricelens:warm-offline" && /^[a-z]{2}$/.test(event.data.country ?? "")) {
    const request = new Request(new URL(`/api/offline/snapshot?country=${event.data.country}`, self.location.origin));
    event.waitUntil(
      fetch(request)
        .then((response) => response.ok ? putBounded(DATA, request, response) : undefined)
        .catch(() => undefined)
    );
  }
});
