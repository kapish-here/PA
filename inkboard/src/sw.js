/* global self */
import { clientsClaim } from "workbox-core";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";
import { addRoute, cleanupOutdatedCaches, createHandlerBoundToURL, precache } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, NetworkFirst } from "workbox-strategies";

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
          .filter((key) => key.startsWith("inkboard-") && key !== PAGE_CACHE && key !== "excalidraw-fonts")
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

const pageHandler = new NetworkFirst({
  cacheName: PAGE_CACHE,
  networkTimeoutSeconds: 4,
  plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
});

precache(self.__WB_MANIFEST);
const precachedShell = createHandlerBoundToURL("/index.html");

registerRoute(
  new NavigationRoute(
    async (options) => {
      try {
        const fresh = await pageHandler.handle(options);
        if (fresh) {
          return fresh;
        }
      } catch {
        // Offline or a failed navigation falls back to the cached shell.
      }
      const cachedPage = (await caches.match(options.request)) || (await caches.match("/index.html"));
      if (cachedPage) {
        return cachedPage;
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
    ],
  }),
);
