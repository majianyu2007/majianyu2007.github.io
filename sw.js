const BUILD_VERSION = "8718bf602c74";
const IMMUTABLE_CACHE = "blog-immutable-v1";
const MEDIA_CACHE = "blog-media-v1";
const HTML_CACHE = `blog-html-${BUILD_VERSION}`;

const MAX_IMMUTABLE_ENTRIES = 240;
const MAX_MEDIA_ENTRIES = 80;
const MAX_HTML_ENTRIES = 48;

const BYPASS_PATHS = new Set([
  "/sw.js",
  "/rss.xml",
  "/robots.txt",
  "/ads.txt",
  "/CNAME",
  "/_headers",
]);

const MEDIA_PREFIXES = [
  "/favicon/",
  "/images/",
  "/assets/",
  "/og/",
  "/pagefind/",
];

const MEDIA_EXACT = new Set(["/favicon.ico", "/default-og.png", "/og.png"]);

const EXCLUDED_HTML_EXT =
  /\.(?:xml|json|pdf|ics|txt|zip|gz|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|mp4|webm|cast|js|css|map)$/i;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  const keep = new Set([IMMUTABLE_CACHE, MEDIA_CACHE, HTML_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key.startsWith("blog-") && !keep.has(key))
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map(key => cache.delete(key)));
}

function isCacheableResponse(response, requireHtml) {
  if (!response || response.status !== 200 || response.type !== "basic") {
    return false;
  }
  if (requireHtml) {
    const contentType = response.headers.get("content-type") || "";
    return contentType.includes("text/html");
  }
  return true;
}

async function cacheFirst(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheableResponse(response, false)) {
    await cache.put(request, response.clone());
    void trimCache(cacheName, maxEntries);
  }
  return response;
}

function staleWhileRevalidate(event, request, cacheName, maxEntries, isHtml) {
  event.respondWith(
    caches.open(cacheName).then(async cache => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then(async response => {
          if (isCacheableResponse(response, isHtml)) {
            await cache.put(request, response.clone());
            void trimCache(cacheName, maxEntries);
          }
          return response;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      if (fresh) return fresh;

      if (isHtml) {
        const fallback = await cache.match("/404.html");
        if (fallback) return fallback;
      }
      return Response.error();
    })
  );
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const { pathname } = url;
  if (
    BYPASS_PATHS.has(pathname) ||
    pathname.startsWith("/attach/") ||
    /^\/sitemap.*\.xml$/i.test(pathname)
  ) {
    return;
  }

  // Tier 1: Content-hashed Vite/Astro assets (immutable cache-first).
  if (pathname.startsWith("/_astro/")) {
    event.respondWith(
      cacheFirst(request, IMMUTABLE_CACHE, MAX_IMMUTABLE_ENTRIES)
    );
    return;
  }

  // Tier 2: Non-hashed static media & search index (stale-while-revalidate).
  if (
    MEDIA_EXACT.has(pathname) ||
    MEDIA_PREFIXES.some(prefix => pathname.startsWith(prefix))
  ) {
    staleWhileRevalidate(event, request, MEDIA_CACHE, MAX_MEDIA_ENTRIES, false);
    return;
  }

  // Tier 3: Same-origin HTML documents (stale-while-revalidate, rotated per build).
  const accept = request.headers.get("accept") || "";
  const isHtmlRequest =
    request.mode === "navigate" || accept.includes("text/html");
  if (isHtmlRequest && !EXCLUDED_HTML_EXT.test(pathname)) {
    staleWhileRevalidate(event, request, HTML_CACHE, MAX_HTML_ENTRIES, true);
  }
});
