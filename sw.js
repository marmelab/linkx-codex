const CACHE_VERSION = "linkx-v2";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const CACHE_PREFIX = "linkx-";

// The app may be served from a sub-path (GitHub Pages), so every cached URL is
// derived from the worker location instead of being hardcoded to the root.
const BASE = new URL("./", self.location).pathname;

const APP_SHELL = [
  BASE,
  `${BASE}index.html`,
  `${BASE}manifest.webmanifest`,
  `${BASE}favicon.svg`,
  `${BASE}app-icon.svg`,
  `${BASE}app-icon-maskable.svg`,
  `${BASE}app-icon-192.png`,
  `${BASE}app-icon-512.png`,
  `${BASE}app-icon-maskable-512.png`,
  `${BASE}apple-touch-icon.png`,
];

self.addEventListener("install", (event) => {
  event.waitUntil(precacheApplication());
  self.skipWaiting();
});

async function precacheApplication() {
  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll(APP_SHELL);

  // Vite fingerprints its bundles, so discover the current names from the
  // built entry page. This makes the very first completed visit sufficient
  // for a later offline launch; no second reload is required.
  const indexResponse = await fetch(BASE, { cache: "reload" });
  if (!indexResponse.ok) return;

  await cache.put(`${BASE}index.html`, indexResponse.clone());
  const html = await indexResponse.text();
  const assets = Array.from(
    html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g),
    (match) => new URL(match[1], self.location).pathname,
  );
  if (assets.length > 0) await cache.addAll(assets);
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                name.startsWith(CACHE_PREFIX) &&
                name !== SHELL_CACHE &&
                name !== ASSET_CACHE,
            )
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (isHashedAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request));
});

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return (
      (await caches.match(request)) ||
      (await caches.match(`${BASE}index.html`)) ||
      (await caches.match(BASE)) ||
      new Response("LINKX est indisponible hors ligne.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      })
    );
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(ASSET_CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(event, request) {
  const cached = await caches.match(request);
  const update = fetch(request).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  });

  if (cached) {
    event.waitUntil(update.catch(() => undefined));
    return cached;
  }

  return update;
}

function isHashedAsset(pathname) {
  return (
    pathname.startsWith(`${BASE}assets/`) &&
    /\/[^/]+-[a-z0-9_-]{8,}\.[^/]+$/i.test(pathname)
  );
}
