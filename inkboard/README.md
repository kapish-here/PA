# Inkboard

Offline Excalidraw boards for iPad. The canvas, tools, and shortcuts come from `@excalidraw/excalidraw`. Boards, images, and backups stay in IndexedDB on the device.

## Run

```bash
npm install
npm run build
npm run preview
```

On iPad, open the app in Safari, then Share → Add to Home Screen. After the first load, the service worker keeps the app and fonts available offline.

## Local data

- Boards auto-save to IndexedDB. On launch the app asks for persistent storage.
- Export Full Backup writes a timestamped JSON bundle of every board and embedded file.
- Import can merge or replace. Rolling snapshots stay on the iPad, and the latest one can be restored from the boards drawer.
- The iPad shortcut guide lists Excalidraw’s Mac shortcuts and the Control fallbacks used when Safari or iPadOS keeps a Command chord.
