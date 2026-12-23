# Inkboard

Offline Excalidraw boards for iPad. The canvas, tools, and shortcuts come from `@excalidraw/excalidraw`. Boards, images, and backups stay in IndexedDB on the device.

## Run

```bash
npm install
npm run build
npm run preview
```

On iPad, open the app in Safari, then Share → Add to Home Screen. After the first load, the service worker keeps the app and fonts available offline. Online opens fetch the newest app shell first. The Boards drawer shows **Build v3** plus Check for updates. After a reload or returning from another app, shortcuts, Draw to shape, undo, redo, and zoom stay available without tapping the canvas first. Draw to shape stays on after each shape, and hardware-keyboard shortcuts work even before the canvas is focused and after a toolbar tool is tapped.

## Generate

Draw to shape (`Shift+X`) and Mermaid to Excalidraw run offline. Wireframe to code, Text to diagram, and Text to code call `/api/ai`, which reads `GROQ_API_KEY` on the server. If that secret is unset, the same dialogs still work with Grok Bot copy and paste-back, or with a key saved in AI Settings.

## Local data

- Boards auto-save to IndexedDB. On launch the app asks for persistent storage.
- Export Full Backup writes a timestamped JSON bundle of every board and embedded file.
- Import can merge or replace. Rolling snapshots stay on the iPad, and the latest one can be restored from the boards drawer.
- The iPad shortcut guide lists Excalidraw’s Mac shortcuts and the Control fallbacks used when Safari or iPadOS keeps a Command chord.
