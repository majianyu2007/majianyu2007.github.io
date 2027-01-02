/* eslint-disable no-undef */
const BUILD_VERSION = "a33b13e2adfd";
const PRECACHE_CORE = ["/","/offline/","/404.html","/manifest.webmanifest","/favicon.ico","/icons/icon-192.png","/avatar.webp","/_astro/Footer.7f525c0a.css","/_astro/fonts/xiaolai-ui.97608aca88980faa.woff2","/_astro/excalifont-latin.DBEDukyo.woff2","/_astro/source-serif-4-latin-italic.CkN6c1cg.woff2","/_astro/source-serif-4-latin.BNk_--v2.woff2","/_astro/fonts/lxgw-wenkai-regular-0.bf01b2f86c82.woff2"];

const IMMUTABLE_CACHE = "blog-immutable-v3";
const MEDIA_CACHE = "blog-media-v1";
const DATA_CACHE = "blog-data-v1";
const HTML_CACHE = "blog-html-v1";
const PAGEFIND_CACHE = "blog-pagefind-v1";
const META_CACHE = "blog-meta-v1";

const MAX_IMMUTABLE_ENTRIES = 360;
const MAX_MEDIA_ENTRIES = 120;
const MAX_DATA_ENTRIES = 24;
const MAX_PAGEFIND_ENTRIES = 64;
const CACHED_FALLBACK_MS = 2500;

const BYPASS_PATHS = new Set([
  "/sw.js",
  "/sw-manifest.json",
  "/network",
  "/network/",
  "/network/index.html",
  "/rss.xml",
  "/rss-style.xsl",
  "/feed-index.json",
  "/robots.txt",
  "/ads.txt",
  "/CNAME",
  "/_headers",
]);

const DATA_PATHS = new Set(["/friend-circle.json"]);

const MEDIA_PREFIXES = ["/images/", "/assets/", "/og/", "/icons/"];

const MEDIA_EXACT = new Set([
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/avatar.webp",
  "/default-og.png",
  "/og.png",
  "/manifest.webmanifest",
]);

const EXCLUDED_HTML_EXT =
  /\.(?:xml|json|webmanifest|pdf|ics|txt|zip|gz|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|mp4|webm|cast|js|css|map)$/i;

const META_LAST_POST_URL = "/__meta/last-seen-post";
const META_MANIFEST_URL = "/__meta/sw-manifest";
const META_SHELL_VERSION_URL = "/__meta/shell-version";
const trimScheduled = new Set();
const corePaths = new Set(PRECACHE_CORE);
let storedManifest;
let cacheGeneration = 0;
let clearing = false;
const pendingWrites = new Set();

// Cache.put can be consuming a streamed body long after fetch resolves.
// Keep the original Cache handle: a clear can detach it without cancelling the reader.
async function putIfCurrent(generation, name, cache, key, response) {
  if (clearing || generation !== cacheGeneration) return false;
  const pending = { name, key, discard: false };
  pendingWrites.add(pending);
  try {
    await cache.put(key, response);
    if (pending.discard) await cache.delete(key, { ignoreVary: true });
    return generation === cacheGeneration;
  } finally {
    pendingWrites.delete(pending);
  }
}

function normalizeRoutePath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath) return "/";
  let pathname = rawPath;
  try {
    if (pathname.indexOf("://") !== -1) {
      pathname = new URL(pathname).pathname;
    } else {
      const qIdx = pathname.indexOf("?");
      if (qIdx !== -1) pathname = pathname.slice(0, qIdx);
      const hIdx = pathname.indexOf("#");
      if (hIdx !== -1) pathname = pathname.slice(0, hIdx);
    }
  } catch {
    // Keep raw string fallback.
  }
  try {
    pathname = decodeURI(pathname);
  } catch {
    // Ignore malformed percent-encoding.
  }
  if (pathname.indexOf("/") !== 0) pathname = "/" + pathname;
  if (pathname === "/index.html") return "/";
  if (pathname.endsWith("/index.html")) {
    return pathname.slice(0, -"index.html".length);
  }
  return pathname.endsWith("/") || pathname.endsWith(".html")
    ? pathname
    : pathname + "/";
}

function classifyPrecacheAsset(path) {
  if (path.indexOf("/_astro/") === 0) return IMMUTABLE_CACHE;
  if (
    MEDIA_EXACT.has(path) ||
    MEDIA_PREFIXES.some(prefix => path.indexOf(prefix) === 0)
  ) {
    return MEDIA_CACHE;
  }
  return HTML_CACHE;
}

function isCacheableSameOrigin(response, requireHtml) {
  if (!response || response.status !== 200 || response.type !== "basic") {
    return false;
  }
  // A hosting provider's HTML error page must not replace a script or data file.
  const html = /^(?:text\/html|application\/xhtml\+xml)\b/i.test(
    response.headers.get("content-type") || ""
  );
  return requireHtml === html;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  const protectedPaths = new Set(corePaths);
  if (cacheName === IMMUTABLE_CACHE) {
    const manifest = await readStoredManifest();
    for (const path of manifest?.readingAssets ?? []) protectedPaths.add(path);
    for (const files of Object.values(manifest?.previousAssets ?? {})) {
      for (const path of files) protectedPaths.add(path);
    }
  }
  await Promise.all(
    keys
      .filter(key => {
        const path = new URL(key.url).pathname;
        return !protectedPaths.has(path);
      })
      .slice(0, excess)
      .map(key => cache.delete(key))
  );
}

function scheduleTrim(cacheName, maxEntries) {
  if (trimScheduled.has(cacheName)) return;
  trimScheduled.add(cacheName);
  setTimeout(() => {
    trimScheduled.delete(cacheName);
    trimCache(cacheName, maxEntries).catch(() => undefined);
  }, 1500);
}

function cacheAsset(event, generation, cacheName, key, response, maxEntries) {
  if (!isCacheableSameOrigin(response, false)) return;
  event.waitUntil(
    cachePutSafe(generation, cacheName, key, response.clone(), maxEntries)
  );
}

async function cachePutSafe(generation, cacheName, key, response, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    if (await putIfCurrent(generation, cacheName, cache, key, response))
      scheduleTrim(cacheName, maxEntries);
  } catch (err) {
    if (err && err.name === "QuotaExceededError") {
      try {
        await trimCache(cacheName, Math.max(8, Math.floor(maxEntries / 2)));
        // Cache.put already consumed the body. Leave room for the next request.
      } catch {
        // Network reads still work when storage is full.
      }
    }
  }
}

async function readMetaJson(metaUrl) {
  try {
    const cache = await caches.open(META_CACHE);
    const res = await cache.match(metaUrl);
    if (!res) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function writeMetaJson(metaUrl, value) {
  try {
    const cache = await caches.open(META_CACHE);
    await cache.put(
      metaUrl,
      new Response(JSON.stringify(value), {
        headers: { "Content-Type": "application/json; charset=utf-8" },
      })
    );
  } catch {
    // Ignore meta storage failures.
  }
}

async function readStoredShellVersion() {
  const data = await readMetaJson(META_SHELL_VERSION_URL);
  return data && typeof data.shellVersion === "string"
    ? data.shellVersion
    : null;
}

async function writeStoredShellVersion(shellVersion) {
  await writeMetaJson(META_SHELL_VERSION_URL, {
    shellVersion,
    updatedAt: Date.now(),
  });
}

function isManifest(data) {
  return (
    data?.schemaVersion === 1 &&
    typeof data.shellVersion === "string" &&
    typeof data.routes?.["/"] === "string" &&
    typeof data.routes["/offline/"] === "string"
  );
}

function readStoredManifest() {
  storedManifest ??= readMetaJson(META_MANIFEST_URL).then(data =>
    isManifest(data) ? data : null
  );
  return storedManifest;
}

function writeStoredManifest(manifest) {
  storedManifest = Promise.resolve(manifest);
  return writeMetaJson(META_MANIFEST_URL, manifest);
}

async function fetchRemoteManifest() {
  try {
    const res = await fetch("/sw-manifest.json", {
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return isManifest(data) ? data : null;
  } catch {
    return null;
  }
}

// HTML is bounded by the published routes, not by the FIFO used for assets.
// Keep one canonical copy shared by navigation, prefetch and manual downloads.
function isPublished(path, manifest) {
  return (
    typeof manifest?.routes[path] === "string" ||
    (corePaths.has(path) && classifyPrecacheAsset(path) === HTML_CACHE)
  );
}

function isPageResponse(response, path) {
  return (
    isCacheableSameOrigin(response, true) &&
    !response.redirected &&
    normalizeRoutePath(response.url) === path
  );
}

// A stale HTML copy pins the scripts, styles and fonts from its own release.
// Drop each release as soon as its last saved page is refreshed or removed.
function prunePreviousAssets(manifest) {
  if (!manifest.previousAssets) return;
  const inUse = new Set(Object.values(manifest.staleRoutes));
  for (const shell of Object.keys(manifest.previousAssets)) {
    if (!inUse.has(shell)) delete manifest.previousAssets[shell];
  }
}

async function savePage(generation, cache, path, response, manifest) {
  const current = await readStoredManifest();
  // Don't overwrite a new revision with an older in-flight navigation.
  if (manifest?.routes[path] !== current?.routes[path]) return false;
  if (!(await putIfCurrent(generation, HTML_CACHE, cache, path, response)))
    return false;
  if (
    current?.staleRoutes?.[path] &&
    current === (await readStoredManifest())
  ) {
    delete current.staleRoutes[path];
    prunePreviousAssets(current);
    await writeMetaJson(META_MANIFEST_URL, current);
  }
  return true;
}

async function downloadForReading(path, mode = "refresh") {
  if (clearing) return { error: "cancelled" };
  const generation = cacheGeneration;
  try {
    const manifest = await readStoredManifest();
    // A first visit may load pictures before clients.claim(). Only import the
    // selected variants from HTTP cache, never request missing images here.
    const image =
      mode === "visit" &&
      /^\/(?:_astro|images|assets)\/[^?#]+\.(?:avif|webp|png|jpe?g|gif|svg)$/i.test(
        path
      );
    const asset =
      image ||
      (path.startsWith("/_astro/") && manifest?.readingAssets?.includes(path));
    if (!asset && !isPublished(path, manifest)) return { error: "unlisted" };
    const cacheName = asset ? classifyPrecacheAsset(path) : HTML_CACHE;
    const cache = await caches.open(cacheName);
    if (mode !== "refresh" && (await cache.match(path, { ignoreVary: asset })))
      return { ok: true, skipped: true };
    const reuse = asset || (mode === "visit" && !manifest?.staleRoutes?.[path]);
    const response = await fetch(path, {
      cache: image ? "only-if-cached" : reuse ? "force-cache" : "no-store",
      mode: "same-origin",
      headers: asset ? undefined : { Accept: "text/html" },
      signal: AbortSignal.timeout(12000),
    });
    const valid = asset
      ? isCacheableSameOrigin(response, false) && !response.redirected
      : isPageResponse(response, path);
    if (!valid) return { error: "response", status: response.status };
    const saved = asset
      ? await putIfCurrent(generation, cacheName, cache, path, response)
      : await savePage(generation, cache, path, response, manifest);
    if (!saved)
      return {
        error: generation === cacheGeneration ? "unlisted" : "cancelled",
      };
    if (asset)
      scheduleTrim(
        cacheName,
        cacheName === IMMUTABLE_CACHE
          ? MAX_IMMUTABLE_ENTRIES
          : MAX_MEDIA_ENTRIES
      );
    return { ok: true };
  } catch (err) {
    return { error: err.name };
  }
}

async function notifyCacheChange(
  manifestChanged = false,
  cleared = false,
  removedPage
) {
  const windows = await self.clients.matchAll({ type: "window" });
  for (const client of windows) {
    if (
      cleared ||
      manifestChanged ||
      normalizeRoutePath(client.url) === "/network/"
    ) {
      client.postMessage({
        type: "CACHE_CHANGED",
        manifestChanged,
        cleared,
        removedPage,
      });
    }
  }
}

// First loads and ClientRouter swaps can be displayed without a navigation
// fetch through this worker. Reuse the browser's HTTP cache for those visits.
async function cacheVisit(path, assets) {
  const generation = cacheGeneration;
  const result = await downloadForReading(normalizeRoutePath(path), "visit");
  if (result.error || generation !== cacheGeneration) return;
  if (Array.isArray(assets)) {
    for (const asset of assets) {
      if (generation !== cacheGeneration) return;
      if (
        typeof asset === "string" &&
        classifyPrecacheAsset(asset) !== HTML_CACHE
      )
        await downloadForReading(asset, "visit");
    }
  }
  if (!result.skipped || assets?.length) await notifyCacheChange();
}

async function clearExceptCore(name) {
  const keep = PRECACHE_CORE.filter(
    path => classifyPrecacheAsset(path) === name
  );
  if (!keep.length) return caches.delete(name);
  const cache = await caches.open(name);
  // Detach the old bucket only when there is a write in flight. A late put
  // then cannot replace a new copy of the same URL saved after the clear.
  if ([...pendingWrites].some(write => write.name === name)) {
    const copies = await Promise.all(
      keep.map(path => cache.match(path, { ignoreVary: true }))
    );
    await caches.delete(name);
    const fresh = await caches.open(name);
    await Promise.all(
      copies.map((copy, i) => copy && fresh.put(keep[i], copy))
    );
    return;
  }
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter(req => !corePaths.has(new URL(req.url).pathname))
      .map(req => cache.delete(req))
  );
}

async function clearReadingCache(name, url) {
  if (
    clearing ||
    (name && (!name.startsWith("blog-") || name.startsWith("blog-meta-")))
  )
    return { ok: false };
  clearing = true;
  cacheGeneration++;
  try {
    let removed = false;
    if (name && url) {
      for (const write of pendingWrites) {
        if (write.name !== name) continue;
        const href = new URL(write.key.url ?? write.key, self.location.origin)
          .href;
        if (href === url) write.discard = true;
      }
      removed = await (
        await caches.open(name)
      ).delete(url, { ignoreVary: true });
    } else if (name) {
      removed = await caches.delete(name);
    } else {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(k => k.startsWith("blog-") && k !== META_CACHE)
          .map(clearExceptCore)
      );
    }
    let removedPage;
    if (!name || name === HTML_CACHE) {
      removedPage = url ? normalizeRoutePath(url) : "*";
      const manifest = await readStoredManifest();
      if (manifest?.staleRoutes) {
        for (const path of Object.keys(manifest.staleRoutes)) {
          if (url ? path === removedPage : name || !corePaths.has(path))
            delete manifest.staleRoutes[path];
        }
        prunePreviousAssets(manifest);
        await writeMetaJson(META_MANIFEST_URL, manifest);
      }
    }
    await notifyCacheChange(false, true, removedPage);
    return { ok: true, removed };
  } finally {
    cacheGeneration++;
    clearing = false;
  }
}

async function precacheAsset(path) {
  try {
    const targetCache = classifyPrecacheAsset(path);
    const isImmutable = targetCache === IMMUTABLE_CACHE;
    if (targetCache === HTML_CACHE) {
      await downloadForReading(path);
      return;
    }

    const cache = await caches.open(targetCache);
    if (isImmutable) {
      const existing = await cache.match(path, { ignoreVary: true });
      if (existing) return;
    }

    const req = new Request(path, {
      cache: isImmutable ? "force-cache" : "reload",
    });
    const res = await fetch(req);
    if (isCacheableSameOrigin(res, false)) {
      await cache.put(path, res);
    }
  } catch {
    // Non-fatal: never block SW install if one optional asset fails.
  }
}

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const hasActiveWorker = Boolean(
        self.registration && self.registration.active
      );
      // When upgrading over an active SW, avoid mutating shared HTML_CACHE while waiting;
      // immutable & media shell assets are safe to warm immediately, and activate() refreshes HTML_CACHE.
      const installList = hasActiveWorker
        ? PRECACHE_CORE.filter(p => classifyPrecacheAsset(p) !== HTML_CACHE)
        : PRECACHE_CORE;

      await Promise.all(installList.map(precacheAsset));

      if (!hasActiveWorker) {
        await self.skipWaiting();
        return;
      }

      try {
        const openClients = await self.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        if (openClients.length === 0) {
          await self.skipWaiting();
        }
      } catch {
        // Stay in waiting until the client explicitly sends SKIP_WAITING.
      }
    })()
  );
});

self.addEventListener("activate", event => {
  const keep = new Set([
    IMMUTABLE_CACHE,
    MEDIA_CACHE,
    DATA_CACHE,
    HTML_CACHE,
    PAGEFIND_CACHE,
    META_CACHE,
  ]);
  const coreHtmlList = PRECACHE_CORE.filter(
    p => classifyPrecacheAsset(p) === HTML_CACHE
  );

  const cleanupAndMigrate = (async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.indexOf("blog-") === 0 && !keep.has(key))
        .map(key => caches.delete(key))
    );

    const prevShellVersion = await readStoredShellVersion();
    await syncManifest(null);
    if (prevShellVersion !== BUILD_VERSION) {
      // Replace core pages only after a successful fetch. Never wipe saved
      // articles or the last offline fallback during an upgrade.
      await Promise.all(
        coreHtmlList.map(path =>
          downloadForReading(
            path,
            prevShellVersion === null ? "missing" : "refresh"
          )
        )
      );
      if (prevShellVersion !== null) await caches.delete(PAGEFIND_CACHE);
      await writeStoredShellVersion(BUILD_VERSION);
    }
  })();

  // Preload is a persistent registration setting. Turn it off on upgrade:
  // only the worker knows whether a revised document needs cache: "reload".
  const disablePreload = self.registration.navigationPreload
    ?.disable()
    .catch(() => undefined);

  event.waitUntil(
    Promise.all([cleanupAndMigrate, disablePreload]).then(() =>
      self.clients.claim()
    )
  );
});

// Astro's final suffix identifies a transformation. Keep the complete source
// name and its eight-character content hash, even when either contains "_".
const IMAGE_VARIANT =
  /^(\/_astro\/.+\.[\w-]{8})_[\w-]+\.(webp|avif|png|jpe?g)$/i;

async function cachedImageVariant(url) {
  const source = new URL(url).pathname.match(IMAGE_VARIANT);
  if (!source) return null;
  const cache = await caches.open(IMMUTABLE_CACHE);
  const keys = await cache.keys();
  for (let i = keys.length - 1; i >= 0; i--) {
    const candidate = new URL(keys[i].url).pathname.match(IMAGE_VARIANT);
    if (candidate?.[1] !== source[1] || candidate[2] !== source[2]) continue;
    const image = await cache.match(keys[i], { ignoreVary: true });
    if (image?.headers.get("content-type")?.startsWith("image/")) return image;
  }
  return null;
}

async function immutableAsset(event) {
  const { request } = event;
  const generation = cacheGeneration;
  // Module/font loads can send Origin where manual downloads don't. Only
  // these same-origin, content-hashed files have URL-only identity.
  const cached = await caches
    .match(request.url, { cacheName: IMMUTABLE_CACHE, ignoreVary: true })
    .catch(() => null);
  if (cached) return cached;

  const response = await fetch(request).catch(() => null);
  if (
    request.destination === "image" &&
    (!response?.ok ||
      !response.headers.get("content-type")?.startsWith("image/"))
  ) {
    // Do not cache the fallback under the missing size: retry it when online.
    return (
      (await cachedImageVariant(request.url).catch(() => null)) ||
      response ||
      Response.error()
    );
  }
  if (!response) return Response.error();
  cacheAsset(
    event,
    generation,
    IMMUTABLE_CACHE,
    request.url,
    response,
    MAX_IMMUTABLE_ENTRIES
  );
  return response;
}

// A slow origin must not hold an existing offline copy hostage. The network
// still gets to update the next visit. Never hide a real 404 behind old data.
async function preferNetwork(event, network, cached) {
  if (!cached) return network;
  event.waitUntil(network);
  let timer;
  try {
    const fresh = await Promise.race([
      network,
      new Promise(resolve => {
        timer = setTimeout(() => resolve(null), CACHED_FALLBACK_MS);
      }),
    ]);
    return !fresh ||
      fresh.status === 408 ||
      fresh.status === 429 ||
      fresh.status >= 500
      ? cached
      : fresh;
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirst(event, cacheKey, cacheName, maxEntries) {
  const generation = cacheGeneration;
  const network = fetch(event.request)
    .then(response => {
      cacheAsset(event, generation, cacheName, cacheKey, response, maxEntries);
      return response;
    })
    .catch(() => null);
  const cached = await caches.match(cacheKey, { cacheName }).catch(() => null);
  return (await preferNetwork(event, network, cached)) || Response.error();
}

function staleWhileRevalidate(event, cacheKey, path) {
  const { request } = event;
  const isHtml = Boolean(path);
  const cacheName = isHtml ? HTML_CACHE : MEDIA_CACHE;
  const generation = cacheGeneration;
  const speculative =
    isHtml &&
    (request.headers.has("X-Blog-Prefetch") ||
      request.headers.get("Sec-Purpose")?.includes("prefetch") ||
      request.headers.get("Purpose") === "prefetch");

  event.respondWith(
    (async () => {
      const [cache, manifest] = await Promise.all([
        caches.open(cacheName).catch(() => null),
        isHtml ? readStoredManifest() : null,
      ]);
      const match = await cache?.match(cacheKey).catch(() => null);
      const cached =
        match && (!isHtml || isPageResponse(match, path)) ? match : null;
      const revised = manifest?.staleRoutes?.[path];
      const refresh =
        isHtml &&
        (revised || request.cache === "reload" || request.cache === "no-cache");

      const network = (async () => {
        // The page may have aborted its prefetch while the worker still owns
        // the HTTP cache lock. A foreground retry must not queue behind it.
        const response = request.headers.has("X-Blog-Navigation")
          ? await fetch(request, { cache: "no-store" })
          : revised
            ? await fetch(request, { cache: "reload" })
            : await fetch(request);
        if (isHtml) {
          if (
            cache &&
            (!speculative || cached) &&
            isPublished(path, manifest) &&
            isPageResponse(response, path)
          ) {
            event.waitUntil(
              savePage(
                generation,
                cache,
                path,
                response.clone(),
                manifest
              ).catch(() => undefined)
            );
          }
        } else {
          cacheAsset(
            event,
            generation,
            MEDIA_CACHE,
            cacheKey,
            response,
            MAX_MEDIA_ENTRIES
          );
        }
        return response;
      })().catch(() => null);

      if (cached && !refresh) {
        event.waitUntil(network);
        return cached;
      }

      const fresh = await preferNetwork(event, network, cached);
      if (fresh) return fresh;
      if (speculative && request.mode !== "navigate")
        return new Response(null, { status: 204 });
      if (isHtml && cache) {
        const fallback =
          (await cache.match("/offline/")) || (await cache.match("/404.html"));
        if (fallback) return fallback;
      }
      return Response.error();
    })()
  );
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  // Explicit network probes must neither read nor populate SW caches.
  if (request.cache === "no-store" && request.mode !== "navigate") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const { pathname } = url;
  if (
    BYPASS_PATHS.has(pathname) ||
    pathname.indexOf("/attach/") === 0 ||
    /^\/sitemap.*\.xml$/i.test(pathname)
  ) {
    return;
  }

  // Tier 1: Content-hashed Vite/Astro assets & Friend Circle font patches (immutable cache-first).
  if (
    pathname.indexOf("/_astro/") === 0 ||
    pathname.indexOf("/fonts/fc/") === 0
  ) {
    event.respondWith(immutableAsset(event));
    return;
  }

  // Tier 1b: Pagefind index (network-first so unhashed entry JSON stays fresh, offline fallback).
  if (pathname.indexOf("/pagefind/") === 0) {
    event.respondWith(
      networkFirst(event, request, PAGEFIND_CACHE, MAX_PAGEFIND_ENTRIES)
    );
    return;
  }

  // Tier 1c: Dynamic data endpoints such as /friend-circle.json (network-first with offline cache fallback).
  if (DATA_PATHS.has(pathname)) {
    const dataCacheKey = new Request(url.origin + pathname, { method: "GET" });
    event.respondWith(
      networkFirst(event, dataCacheKey, DATA_CACHE, MAX_DATA_ENTRIES)
    );
    return;
  }

  // Tier 2: Static media, icons, and web manifest (stale-while-revalidate).
  if (
    MEDIA_EXACT.has(pathname) ||
    MEDIA_PREFIXES.some(prefix => pathname.indexOf(prefix) === 0)
  ) {
    staleWhileRevalidate(event, request);
    return;
  }

  // Tier 3: Same-origin HTML documents (normalized cache key shared between
  // browser navigations and ClientRouter speculative prefetches).
  const accept = request.headers.get("accept") || "";
  const isHtmlRequest =
    request.mode === "navigate" ||
    accept.includes("text/html") ||
    (request.destination === "" && pathname.endsWith("/") && accept === "*/*");
  if (isHtmlRequest && !EXCLUDED_HTML_EXT.test(pathname)) {
    const path = normalizeRoutePath(pathname);
    if (BYPASS_PATHS.has(path)) return;
    staleWhileRevalidate(event, url.origin + path, path);
  }
});

// ---- Meta helpers & surgical manifest diff ----

async function readLastSeenSlug() {
  const data = await readMetaJson(META_LAST_POST_URL);
  return data && typeof data.slug === "string" ? data.slug : null;
}

async function writeLastSeenSlug(slug) {
  if (!slug) return;
  await writeMetaJson(META_LAST_POST_URL, { slug, updatedAt: Date.now() });
}

async function syncManifest(currentPath) {
  const emptyError = {
    ok: false,
    shellVersion: BUILD_VERSION,
    remoteShellVersion: BUILD_VERSION,
    shellUpdateAvailable: false,
    changedRoutes: [],
    friendsChanged: false,
    pagefindChanged: false,
    currentRouteChanged: false,
    newPost: null,
    invalidatedCount: 0,
  };

  const remote = await fetchRemoteManifest();
  if (!remote) return emptyError;

  const shellUpdateAvailable = remote.shellVersion !== BUILD_VERSION;
  // Until activation the old worker must not commit the new shell's manifest.
  if (shellUpdateAvailable) {
    return {
      ...emptyError,
      ok: true,
      remoteShellVersion: remote.shellVersion,
      shellUpdateAvailable,
    };
  }
  const prev = await readStoredManifest();

  if (!prev) {
    await writeStoredManifest(remote);
    // Activation may have run without a manifest. Revisit only open tabs,
    // not every route that was missing while the connection was down.
    if (currentPath) {
      for (const client of await self.clients.matchAll({ type: "window" }))
        client.postMessage({ type: "CACHE_VISIT_NEEDED" });
    }
    if (remote.latestPost && typeof remote.latestPost.slug === "string") {
      const existingSlug = await readLastSeenSlug();
      if (!existingSlug) {
        await writeLastSeenSlug(remote.latestPost.slug);
      }
    }
    return {
      ok: true,
      shellVersion: BUILD_VERSION,
      remoteShellVersion: remote.shellVersion,
      shellUpdateAvailable,
      changedRoutes: [],
      friendsChanged: false,
      pagefindChanged: false,
      currentRouteChanged: false,
      newPost: null,
      invalidatedCount: 0,
    };
  }

  if (
    prev.shellVersion === BUILD_VERSION &&
    prev.contentVersion === remote.contentVersion &&
    prev.pagefindVersion === remote.pagefindVersion &&
    prev.friendCircleHash === remote.friendCircleHash &&
    prev.routes["/friends/"] === remote.routes["/friends/"] &&
    prev.latestPost?.slug === remote.latestPost?.slug
  ) {
    return { ...emptyError, ok: true };
  }
  const remoteRoutes = remote.routes;
  const prevRoutes = prev.routes;

  const allRoutes = new Set(
    Object.keys(remoteRoutes).concat(Object.keys(prevRoutes))
  );
  const changedRoutes = [];
  allRoutes.forEach(route => {
    const normalized = normalizeRoutePath(route);
    if (normalized === "/friends/") return;
    if (remoteRoutes[route] !== prevRoutes[route]) {
      changedRoutes.push(normalized);
    }
  });
  changedRoutes.sort();

  const friendsChanged =
    remote.friendCircleHash !== prev.friendCircleHash ||
    remoteRoutes["/friends/"] !== prevRoutes["/friends/"];

  const pagefindChanged = remote.pagefindVersion !== prev.pagefindVersion;

  const normalizedCurrent =
    typeof currentPath === "string" && currentPath
      ? normalizeRoutePath(currentPath)
      : null;
  const currentRouteChanged = Boolean(
    normalizedCurrent &&
    normalizedCurrent !== "/friends/" &&
    changedRoutes.indexOf(normalizedCurrent) !== -1
  );

  let newPost = null;
  if (
    remote.latestPost &&
    typeof remote.latestPost.slug === "string" &&
    remote.latestPost.slug
  ) {
    const prevSlug =
      (prev.latestPost &&
        typeof prev.latestPost.slug === "string" &&
        prev.latestPost.slug) ||
      (await readLastSeenSlug());
    if (prevSlug && prevSlug !== remote.latestPost.slug) {
      newPost = {
        slug: remote.latestPost.slug,
        title:
          typeof remote.latestPost.title === "string"
            ? remote.latestPost.title
            : "",
        url:
          typeof remote.latestPost.url === "string"
            ? remote.latestPost.url
            : "/",
      };
    }
    await writeLastSeenSlug(remote.latestPost.slug);
  }

  // Changed pages stay available offline. Fetch the new revision on next
  // access instead of downloading the entire site after a shell change.
  let invalidatedCount = 0;
  const changed = new Set(changedRoutes);
  if (friendsChanged) changed.add("/friends/");
  remote.staleRoutes = prev.staleRoutes ?? {};
  remote.previousAssets = prev.previousAssets ?? {};
  if (changed.size || prev.shellVersion !== BUILD_VERSION) {
    remote.staleRoutes = {};
    const cache = await caches.open(HTML_CACHE);
    for (const key of await cache.keys()) {
      const url = new URL(key.url);
      const path = normalizeRoutePath(url.pathname);
      if (
        !isPublished(path, remote) ||
        url.search ||
        url.href !== new URL(path, self.location.origin).href
      ) {
        if (await cache.delete(key)) invalidatedCount += 1;
      } else if (changed.has(path) || prev.staleRoutes?.[path]) {
        const origin = prev.staleRoutes?.[path];
        remote.staleRoutes[path] =
          typeof origin === "string" ? origin : prev.shellVersion;
        if (changed.has(path)) invalidatedCount += 1;
      }
    }
    if (
      prev.shellVersion !== BUILD_VERSION &&
      Object.values(remote.staleRoutes).includes(prev.shellVersion)
    ) {
      // Older installations did not yet list readingAssets in their manifest.
      remote.previousAssets[prev.shellVersion] =
        prev.readingAssets ??
        (await (await caches.open(IMMUTABLE_CACHE)).keys())
          .map(key => new URL(key.url).pathname)
          .filter(path => /^\/_astro\/.+\.(?:css|js|woff2)$/.test(path));
    }
    prunePreviousAssets(remote);
  }

  // Friend data already uses network-first; keep its offline fallback.
  if (pagefindChanged) {
    try {
      const pfCache = await caches.open(PAGEFIND_CACHE);
      const pfKeys = await pfCache.keys();
      invalidatedCount += pfKeys.length;
      await caches.delete(PAGEFIND_CACHE);
    } catch {
      // Ignore pagefind cache invalidation failures.
    }
  }

  await writeStoredManifest(remote);
  if (invalidatedCount || changed.size) await notifyCacheChange(true);

  return {
    ok: true,
    shellVersion: BUILD_VERSION,
    remoteShellVersion: remote.shellVersion,
    shellUpdateAvailable,
    changedRoutes,
    friendsChanged,
    pagefindChanged,
    currentRouteChanged,
    newPost,
    invalidatedCount,
  };
}

async function checkForNewPosts(notifyIfFound) {
  try {
    const res = await fetch("/feed-index.json", { cache: "no-store" });
    if (!res.ok) return null;
    const feed = await res.json();
    if (!feed || !Array.isArray(feed.posts) || feed.posts.length === 0) {
      return null;
    }

    const latest = feed.posts[0];
    const lastSeen = await readLastSeenSlug();
    if (!lastSeen) {
      await writeLastSeenSlug(latest.slug);
      return { latest, hasNew: false };
    }

    if (lastSeen === latest.slug) {
      return { latest, hasNew: false };
    }

    await writeLastSeenSlug(latest.slug);

    if (
      notifyIfFound &&
      self.Notification &&
      self.Notification.permission === "granted" &&
      self.registration &&
      typeof self.registration.showNotification === "function"
    ) {
      await self.registration.showNotification("TranquilYu's Blog 有新文章", {
        body: latest.title,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: "new-post-" + latest.slug,
        renotify: false,
        data: { url: latest.url || "/" },
      });
    }

    return { latest, hasNew: true };
  } catch {
    return null;
  }
}

// Chromium Periodic Background Sync (installed PWAs)
self.addEventListener("periodicsync", event => {
  if (event.tag === "check-new-posts") {
    event.waitUntil(checkForNewPosts(true));
  }
});

// Standard Web Push handler (ready if a VAPID serverless sender is connected later)
self.addEventListener("push", event => {
  let payload = {
    title: "TranquilYu's Blog 有新动态",
    body: "点击查看最新发布的笔记。",
    url: "/",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = Object.assign(payload, parsed);
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag || "blog-push",
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const targetUrl =
    (event.notification &&
      event.notification.data &&
      event.notification.data.url) ||
    "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(clientList => {
        const absoluteTarget = new URL(targetUrl, self.location.origin).href;
        for (let i = 0; i < clientList.length; i += 1) {
          const client = clientList[i];
          if (client.url === absoluteTarget && "focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(absoluteTarget);
        }
        return undefined;
      })
  );
});

// Client <-> SW control messages
self.addEventListener("message", event => {
  const data = event.data;
  if (!data || typeof data.type !== "string") return;

  if (data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
    return;
  }

  if (data.type === "CACHE_READING_FILE" && typeof data.path === "string") {
    event.waitUntil(
      downloadForReading(data.path).then(result =>
        event.ports[0]?.postMessage(result)
      )
    );
    return;
  }

  if (data.type === "CACHE_VISIT" && typeof data.path === "string") {
    event.waitUntil(cacheVisit(data.path, data.assets));
    return;
  }

  if (data.type === "WARM_ROUTES" && Array.isArray(data.urls)) {
    const candidates = data.urls
      .filter(u => typeof u === "string" && u.indexOf("/") === 0)
      .slice(0, 22);
    event.waitUntil(
      (async () => {
        const generation = cacheGeneration;
        let added = false;
        for (const candidate of candidates) {
          if (generation !== cacheGeneration) break;
          const result = await downloadForReading(
            normalizeRoutePath(candidate),
            "missing"
          );
          if (result.skipped) continue;
          if (result.error) break;
          added = true;
          await new Promise(r => setTimeout(r, 220));
        }
        if (added) await notifyCacheChange();
      })()
    );
    return;
  }

  if (data.type === "SYNC_LAST_SEEN_POST" && typeof data.slug === "string") {
    event.waitUntil(
      writeLastSeenSlug(data.slug).then(() =>
        event.ports[0]?.postMessage({ ok: true })
      )
    );
    return;
  }

  if (data.type === "CHECK_NEW_POSTS") {
    event.waitUntil(
      checkForNewPosts(Boolean(data.notify)).then(result => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage(result);
        }
      })
    );
    return;
  }

  if (data.type === "CHECK_MANIFEST_UPDATES") {
    event.waitUntil(
      syncManifest(data.currentPath).then(result => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage(result);
        }
      })
    );
    return;
  }

  if (data.type === "GET_SW_META") {
    event.waitUntil(
      readStoredManifest().then(manifest => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({
            shellVersion: BUILD_VERSION,
            contentVersion: (manifest && manifest.contentVersion) || null,
            friendCircleHash: (manifest && manifest.friendCircleHash) || null,
          });
        }
      })
    );
    return;
  }

  if (data.type === "GET_CACHE_STATS") {
    event.waitUntil(
      (async () => {
        const names = [
          HTML_CACHE,
          IMMUTABLE_CACHE,
          MEDIA_CACHE,
          DATA_CACHE,
          PAGEFIND_CACHE,
        ];
        const counts = {};
        for (let i = 0; i < names.length; i += 1) {
          const name = names[i];
          try {
            counts[name] = (await caches.has(name))
              ? (await (await caches.open(name)).keys()).length
              : 0;
          } catch {
            counts[name] = 0;
          }
        }
        const manifest = await readStoredManifest();
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({
            version: BUILD_VERSION,
            shellVersion: BUILD_VERSION,
            contentVersion: (manifest && manifest.contentVersion) || null,
            htmlCount: counts[HTML_CACHE] || 0,
            assetCount:
              (counts[IMMUTABLE_CACHE] || 0) + (counts[MEDIA_CACHE] || 0),
            dataCount: counts[DATA_CACHE] || 0,
            counts,
          });
        }
      })()
    );
    return;
  }

  if (
    data.type === "CLEAR_ALL_CACHES" ||
    (data.type === "DELETE_CACHE" && typeof data.name === "string" && data.name)
  ) {
    event.waitUntil(
      clearReadingCache(data.name, data.url).then(
        result => event.ports[0]?.postMessage(result),
        () => event.ports[0]?.postMessage({ ok: false })
      )
    );
  }
});
