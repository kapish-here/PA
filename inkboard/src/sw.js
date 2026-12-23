/* global self */
import { clientsClaim } from "workbox-core";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";
import { addRoute, cleanupOutdatedCaches, createHandlerBoundToURL, precache } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";

const BUILD_ID = "__INKBOARD_BUILD_ID__";
const PAGE_CACHE = "inkboard-pages";

clientsClaim();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
  if (event.data?.type === "GET_BUILD") {
    event.ports?.[0]?.postMessage({ buildId: BUILD_ID });
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("inkboard-") && key !== "excalidraw-fonts")
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function cacheNavigation(response) {
  if (!response || !response.ok) {
    return;
  }
  const cache = await caches.open(PAGE_CACHE);
  await cache.put("/index.html", response.clone());
}

async function navigationNetworkFirst(request) {
  try {
    const fresh = await fetch(request.url, {
      cache: "no-store",
      credentials: "same-origin",
      redirect: "follow",
    });
    if (fresh && fresh.ok) {
      await cacheNavigation(fresh);
      return fresh;
    }
  } catch {
    // Offline navigations fall back to the last saved shell.
  }
  const cachedPage = (await caches.match("/index.html")) || (await caches.match(request));
  if (cachedPage) {
    return cachedPage;
  }
  return null;
}

precache(self.__WB_MANIFEST);
const precachedShell = createHandlerBoundToURL("/index.html");

registerRoute(
  new NavigationRoute(
    async (options) => {
      const fresh = await navigationNetworkFirst(options.request);
      if (fresh) {
        return fresh;
      }
      return precachedShell(options);
    },
    { denylist: [/^\/api\//] },
  ),
);

addRoute();
cleanupOutdatedCaches();

registerRoute(
  ({ url }) => url.pathname.startsWith("/fonts/"),
  new CacheFirst({
    cacheName: "excalidraw-fonts",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 400,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
);
