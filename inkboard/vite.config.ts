import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const root = dirname(fileURLToPath(import.meta.url));

function copyExcalidrawFonts(): Plugin {
  const copy = () => {
    const from = resolve(root, "node_modules/@excalidraw/excalidraw/dist/prod/fonts");
    const to = resolve(root, "public/fonts");
    if (!existsSync(from)) {
      throw new Error("Excalidraw fonts are missing. Run npm install first.");
    }
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
  };

  return {
    name: "copy-excalidraw-fonts",
    buildStart: copy,
    configureServer: copy,
  };
}

export default defineConfig({
  plugins: [
    react(),
    copyExcalidrawFonts(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: [
        "apple-touch-icon.png",
        "favicon-16.png",
        "favicon-32.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
      ],
      manifest: {
        name: "Inkboard",
        short_name: "Inkboard",
        description:
          "Offline Excalidraw boards for iPad, with local save, backup, and Apple Pencil drawing.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        background_color: "#f8f4ec",
        theme_color: "#1f2a44",
        lang: "en",
        categories: ["productivity", "graphics"],
        icons: [
          {
            src: "icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "apple-touch-icon.png",
            sizes: "180x180",
            type: "image/png",
          },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webmanifest,json}"],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/fonts/"),
            handler: "CacheFirst",
            options: {
              cacheName: "excalidraw-fonts",
              expiration: {
                maxEntries: 400,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
        ],
      },
    }),
  ],
});
