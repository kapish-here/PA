/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __INKBOARD_BUILD__: string;

interface Window {
  EXCALIDRAW_ASSET_PATH?: string | string[];
}
