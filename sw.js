/* eslint-disable no-undef */
const BUILD_VERSION = "0b8c8b867629";
const PRECACHE_CORE = ["/","/offline/","/404.html","/manifest.webmanifest","/icons/icon-192.png","/avatar.webp","/_astro/Footer.dbaa0728.css","/_astro/fonts/xiaolai-ui.0398536ad833b6cb.woff2","/_astro/excalifont-latin.DBEDukyo.woff2","/_astro/source-serif-4-latin-italic.CkN6c1cg.woff2","/_astro/source-serif-4-latin.BNk_--v2.woff2","/_astro/fonts/lxgw-wenkai-regular-0.f1342cf0fae8.woff2"];

const IMMUTABLE_CACHE = "blog-immutable-v3";
const MEDIA_CACHE = "blog-media-v1";
const DATA_CACHE = "blog-data-v1";
const HTML_CACHE = "blog-html-v1";
const PAGEFIND_CACHE = "blog-pagefind-v1";
const META_CACHE = "blog-meta-v1";

const MAX_IMMUTABLE_ENTRIES = 360;
const MAX_MEDIA_ENTRIES = 120;
const MAX_DATA_ENTRIES = 24;
const MAX_HTML_ENTRIES = 72;
const MAX_PAGEFIND_ENTRIES = 64;

const BYPASS_PATHS = new Set([
  "/sw.js",
  "/sw-manifest.json",
  "/network",
  "/network/",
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
    pathname = decodeURIComponent(pathname);
  } catch {
    // Ignore malformed percent-encoding.
  }
  if (pathname.indexOf("/") !== 0) pathname = "/" + pathname;
  if (pathname === "/index.html") return "/";
  if (pathname.endsWith("/index.html")) {
    return pathname.slice(0, -"index.html".length);
  }
  const basename = pathname.slice(pathname.lastIndexOf("/") + 1);
  if (
    pathname === "/" ||
    pathname.endsWith("/") ||
    basename.indexOf(".") !== -1
  ) {
    return pathname;
  }
  return pathname + "/";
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
  if (requireHtml) {
    const contentType = response.headers.get("content-type") || "";
    return contentType.indexOf("text/html") !== -1;
  }
  return true;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map(key => cache.delete(key)));
}

function scheduleTrim(cacheName, maxEntries) {
  if (trimScheduled.has(cacheName)) return;
  trimScheduled.add(cacheName);
  setTimeout(() => {
    trimScheduled.delete(cacheName);
    trimCache(cacheName, maxEntries).catch(() => undefined);
  }, 1500);
}

async function cachePutSafe(cacheName, key, response, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
    scheduleTrim(cacheName, maxEntries);
  } catch (err) {
    if (err && err.name === "QuotaExceededError") {
      try {
        await trimCache(cacheName, Math.max(8, Math.floor(maxEntries / 2)));
        const cache = await caches.open(cacheName);
        await cache.put(key, response);
      } catch {
        // Ignore secondary quota failures; network response still succeeds.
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

async function readStoredManifest() {
  const data = await readMetaJson(META_MANIFEST_URL);
  return data &&
    typeof data === "object" &&
    typeof data.shellVersion === "string"
    ? data
    : null;
}

async function writeStoredManifest(manifest) {
  if (!manifest || typeof manifest !== "object") return;
  await writeMetaJson(META_MANIFEST_URL, manifest);
}

async function fetchRemoteManifest() {
  try {
    const res = await fetch("/sw-manifest.json", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== "object" || typeof data.shellVersion !== "string") {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

async function precacheAsset(path) {
  try {
    const targetCache = classifyPrecacheAsset(path);
    const isImmutable = targetCache === IMMUTABLE_CACHE;
    const isHtml = targetCache === HTML_CACHE;

    const cache = await caches.open(targetCache);
    if (isImmutable) {
      const existing = await cache.match(path);
      if (existing) return;
    }

    const req = new Request(path, {
      cache: isImmutable ? "force-cache" : "reload",
    });
    const res = await fetch(req);
    if (isCacheableSameOrigin(res, isHtml)) {
      const cacheKey = isHtml
        ? new Request(self.location.origin + normalizeRoutePath(path), {
            method: "GET",
          })
        : path;
      await cache.put(cacheKey, res);
    }
  } catch {
    // Non-fatal: never block SW install if one optional asset fails.
  }
}

self.addEventListener("install", event => {
  const coreList = Array.isArray(PRECACHE_CORE)
    ? PRECACHE_CORE
    : ["/offline/", "/404.html"];

  event.waitUntil(
    (async () => {
      const hasActiveWorker = Boolean(
        self.registration && self.registration.active
      );
      // When upgrading over an active SW, avoid mutating shared HTML_CACHE while waiting;
      // immutable & media shell assets are safe to warm immediately, and activate() refreshes HTML_CACHE.
      const installList = hasActiveWorker
        ? coreList.filter(p => classifyPrecacheAsset(p) !== HTML_CACHE)
        : coreList;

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
  const coreList = Array.isArray(PRECACHE_CORE)
    ? PRECACHE_CORE
    : ["/offline/", "/404.html"];
  const coreHtmlList = coreList.filter(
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
    const shellChanged =
      prevShellVersion !== null && prevShellVersion !== BUILD_VERSION;

    if (shellChanged) {
      await Promise.all([
        caches.delete(HTML_CACHE),
        caches.delete(PAGEFIND_CACHE),
      ]);
      await Promise.all(coreHtmlList.map(precacheAsset));
    } else if (prevShellVersion === null) {
      // Ensure core offline HTML routes exist (e.g. upgrading from legacy SW).
      const htmlCache = await caches.open(HTML_CACHE);
      const hasOffline = await htmlCache.match(
        new Request(self.location.origin + "/offline/", { method: "GET" })
      );
      if (!hasOffline) {
        await Promise.all(coreHtmlList.map(precacheAsset));
      }
    }

    await writeStoredShellVersion(BUILD_VERSION);

    const remoteManifest = await fetchRemoteManifest();
    if (remoteManifest) {
      await writeStoredManifest(remoteManifest);
      if (
        remoteManifest.latestPost &&
        typeof remoteManifest.latestPost.slug === "string"
      ) {
        const existingSlug = await readLastSeenSlug();
        if (!existingSlug) {
          await writeLastSeenSlug(remoteManifest.latestPost.slug);
        }
      }
    }
  })();

  const enablePreload =
    self.registration && self.registration.navigationPreload
      ? self.registration.navigationPreload.enable().catch(() => undefined)
      : Promise.resolve();

  event.waitUntil(
    Promise.all([cleanupAndMigrate, enablePreload]).then(() =>
      self.clients.claim()
    )
  );
});

async function cacheFirst(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (isCacheableSameOrigin(response, false)) {
    await cachePutSafe(cacheName, request, response.clone(), maxEntries);
  }
  return response;
}

async function networkFirst(request, cacheKey, cacheName, maxEntries) {
  try {
    const response = await fetch(request);
    if (isCacheableSameOrigin(response, false)) {
      await cachePutSafe(cacheName, cacheKey, response.clone(), maxEntries);
    }
    return response;
  } catch {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    return Response.error();
  }
}

function staleWhileRevalidate(
  event,
  request,
  cacheKey,
  cacheName,
  maxEntries,
  options
) {
  const isHtml = Boolean(options && options.isHtml);

  event.respondWith(
    caches.open(cacheName).then(async cache => {
      const cached = await cache.match(cacheKey);

      const networkPromise = (async () => {
        try {
          let response = null;
          if (isHtml && event.preloadResponse) {
            try {
              response = await event.preloadResponse;
            } catch {
              response = null;
            }
          }
          if (!response) {
            response = await fetch(request);
          }

          if (isCacheableSameOrigin(response, isHtml)) {
            await cachePutSafe(
              cacheName,
              cacheKey,
              response.clone(),
              maxEntries
            );
          }
          return response;
        } catch {
          return null;
        }
      })();

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      if (fresh) return fresh;

      if (isHtml) {
        const offlineFallback = await cache.match("/offline/");
        if (offlineFallback) return offlineFallback;
        const notFoundFallback = await cache.match("/404.html");
        if (notFoundFallback) return notFoundFallback;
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
    pathname.indexOf("/attach/") === 0 ||
    /^\/sitemap.*\.xml$/i.test(pathname)
  ) {
    return;
  }

  // Tier 1: Content-hashed Vite/Astro assets (immutable cache-first, including local LXGW WenKai slices).
  if (pathname.indexOf("/_astro/") === 0) {
    event.respondWith(
      cacheFirst(request, IMMUTABLE_CACHE, MAX_IMMUTABLE_ENTRIES)
    );
    return;
  }

  // Tier 1b: Pagefind index (network-first so unhashed entry JSON stays fresh, offline fallback).
  if (pathname.indexOf("/pagefind/") === 0) {
    event.respondWith(
      networkFirst(request, request, PAGEFIND_CACHE, MAX_PAGEFIND_ENTRIES)
    );
    return;
  }

  // Tier 1c: Dynamic data endpoints such as /friend-circle.json (network-first with offline cache fallback).
  if (DATA_PATHS.has(pathname)) {
    const dataCacheKey = new Request(url.origin + pathname, { method: "GET" });
    event.respondWith(
      networkFirst(request, dataCacheKey, DATA_CACHE, MAX_DATA_ENTRIES)
    );
    return;
  }

  // Tier 2: Static media, icons, and web manifest (stale-while-revalidate).
  if (
    MEDIA_EXACT.has(pathname) ||
    MEDIA_PREFIXES.some(prefix => pathname.indexOf(prefix) === 0)
  ) {
    staleWhileRevalidate(
      event,
      request,
      request,
      MEDIA_CACHE,
      MAX_MEDIA_ENTRIES,
      { isHtml: false }
    );
    return;
  }

  // Tier 3: Same-origin HTML documents (normalized cache key shared between
  // browser navigations and ClientRouter speculative prefetches).
  const accept = request.headers.get("accept") || "";
  const isHtmlRequest =
    request.mode === "navigate" || accept.indexOf("text/html") !== -1;
  if (isHtmlRequest && !EXCLUDED_HTML_EXT.test(pathname)) {
    const basename = pathname.slice(pathname.lastIndexOf("/") + 1);
    const normalizedPath =
      pathname === "/" ||
      pathname.endsWith("/") ||
      basename.indexOf(".") !== -1
        ? pathname
        : pathname + "/";
    const cacheKey = new Request(
      url.origin + normalizedPath + (url.search || ""),
      { method: "GET" }
    );
    staleWhileRevalidate(
      event,
      request,
      cacheKey,
      HTML_CACHE,
      MAX_HTML_ENTRIES,
      { isHtml: true }
    );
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
  const prev = await readStoredManifest();

  if (!prev) {
    await writeStoredManifest(remote);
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

  const remoteRoutes =
    remote.routes && typeof remote.routes === "object" ? remote.routes : {};
  const prevRoutes =
    prev.routes && typeof prev.routes === "object" ? prev.routes : {};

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

  // Surgical cache invalidation: delete only the routes/data/index that actually changed.
  let invalidatedCount = 0;
  const routesToPurge = new Set(changedRoutes);
  if (friendsChanged) {
    routesToPurge.add("/friends/");
  }

  if (routesToPurge.size > 0) {
    try {
      const htmlCache = await caches.open(HTML_CACHE);
      const cachedKeys = await htmlCache.keys();
      for (let i = 0; i < cachedKeys.length; i += 1) {
        const key = cachedKeys[i];
        try {
          const keyPath = normalizeRoutePath(new URL(key.url).pathname);
          if (routesToPurge.has(keyPath)) {
            const deleted = await htmlCache.delete(key);
            if (deleted) invalidatedCount += 1;
          }
        } catch {
          // Ignore malformed cache key URLs.
        }
      }
    } catch {
      // Ignore cache invalidation failures.
    }
  }

  if (friendsChanged) {
    try {
      const dataCache = await caches.open(DATA_CACHE);
      const dataKeys = await dataCache.keys();
      for (let i = 0; i < dataKeys.length; i += 1) {
        const key = dataKeys[i];
        try {
          if (new URL(key.url).pathname === "/friend-circle.json") {
            const deleted = await dataCache.delete(key);
            if (deleted) invalidatedCount += 1;
          }
        } catch {
          // Ignore malformed cache key URLs.
        }
      }
    } catch {
      // Ignore data cache invalidation failures.
    }
  }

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
      await self.registration.showNotification(
        "TranquilYu's Blog 有新文章",
        {
          body: latest.title,
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png",
          tag: "new-post-" + latest.slug,
          renotify: false,
          data: { url: latest.url || "/" },
        }
      );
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
    self.skipWaiting();
    return;
  }

  if (data.type === "WARM_ROUTES" && Array.isArray(data.urls)) {
    const candidates = data.urls
      .filter(u => typeof u === "string" && u.indexOf("/") === 0)
      .slice(0, 22);
    event.waitUntil(
      (async () => {
        const cache = await caches.open(HTML_CACHE);
        for (let i = 0; i < candidates.length; i += 1) {
          const normalized = normalizeRoutePath(candidates[i]);
          const cacheKey = new Request(self.location.origin + normalized, {
            method: "GET",
          });
          const existing = await cache.match(cacheKey);
          if (existing) continue;
          try {
            const response = await fetch(cacheKey, {
              credentials: "same-origin",
              headers: { Accept: "text/html,application/xhtml+xml" },
            });
            if (isCacheableSameOrigin(response, true)) {
              await cachePutSafe(
                HTML_CACHE,
                cacheKey,
                response.clone(),
                MAX_HTML_ENTRIES
              );
            }
          } catch {
            // Stop warming early if offline or network is busy.
            break;
          }
          await new Promise(r => setTimeout(r, 220));
        }
      })()
    );
    return;
  }

  if (data.type === "SYNC_LAST_SEEN_POST" && typeof data.slug === "string") {
    event.waitUntil(writeLastSeenSlug(data.slug));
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
            const cache = await caches.open(name);
            const keys = await cache.keys();
            counts[name] = keys.length;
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

  if (data.type === "CLEAR_ALL_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then(keys =>
          Promise.all(
            keys
              .filter(k => k.indexOf("blog-") === 0 && k !== META_CACHE)
              .map(k => caches.delete(k))
          )
        )
        .then(() => {
          if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({ ok: true });
          }
        })
    );
  }
});
