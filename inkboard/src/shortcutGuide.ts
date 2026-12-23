export type ShortcutRow = {
  action: string;
  mac: string;
  ipad: string;
  status: "works" | "fallback" | "reserved";
  note: string;
};

export const SHORTCUT_AUDIT: ShortcutRow[] = [
  {
    action: "Selection, shapes, draw, text, image, eraser",
    mac: "V/1, R/2, D/3, O/4, A/5, L/6, P/7, T/8, 9, E/0",
    ipad: "Same keys",
    status: "works",
    note: "Taken from the Excalidraw 0.18.1 help sheet. Plain letters and digits are delivered on iPad.",
  },
  {
    action: "Draw to shape",
    mac: "Shift+X",
    ipad: "Shift+X",
    status: "works",
    note: "Turns on freehand drawing that snaps a clear rectangle, ellipse, diamond, line, or arrow. Shift+X does not use Command, so iPadOS does not reserve it. Unclear strokes stay as freehand.",
  },
  {
    action: "Hand, frame, laser, lock tool",
    mac: "H, F, K, Q",
    ipad: "H, F, K, Q",
    status: "works",
    note: "Cmd+H, Cmd+K, and the reserved Command chords are separate. The plain tool keys still work.",
  },
  {
    action: "Pan",
    mac: "Space + drag",
    ipad: "Space + drag, or two-finger drag",
    status: "fallback",
    note: "Safari uses Space to scroll the page. Inkboard blocks that page scroll so Space can pan.",
  },
  {
    action: "Undo / redo",
    mac: "Cmd+Z / Cmd+R or Cmd+Shift+Z",
    ipad: "Cmd+Z / Cmd+R, or Ctrl+Z / Ctrl+R / Cmd+Shift+Z",
    status: "fallback",
    note: "Cmd+R redoes the last undo. In a regular Safari tab, Safari may still reserve Cmd+R for reload, so the Home Screen app or Ctrl+R / Cmd+Shift+Z is the reliable redo.",
  },
  {
    action: "Cut / copy / paste / select all",
    mac: "Cmd+X / C / V / A",
    ipad: "Same, or the Ctrl equivalents",
    status: "works",
    note: "These match iPadOS editing shortcuts. Paste as plain text stays Cmd+Shift+V.",
  },
  {
    action: "Duplicate",
    mac: "Cmd+D",
    ipad: "Cmd+D, or Ctrl+D",
    status: "fallback",
    note: "In a Safari tab, Cmd+D can bookmark the page. The Home Screen app is safer. Ctrl+D is the fallback.",
  },
  {
    action: "Group / ungroup",
    mac: "Cmd+G / Cmd+Shift+G",
    ipad: "Cmd+G or Ctrl+G; ungroup with Shift",
    status: "fallback",
    note: "In a Safari tab, Cmd+G is Find Next. Use the Home Screen app, or Ctrl+G.",
  },
  {
    action: "Command palette",
    mac: "Cmd+/ or Cmd+Shift+P",
    ipad: "Cmd+Shift+P, Ctrl+/, or Cmd+/",
    status: "fallback",
    note: "Safari can use Cmd+/ to show links. Cmd+Shift+P and Ctrl+/ open the same palette. Cmd+K inserts a link.",
  },
  {
    action: "Search canvas",
    mac: "Cmd+F",
    ipad: "Ctrl+F, Cmd+F, or the Search menu",
    status: "fallback",
    note: "Safari Find on Page also uses Cmd+F and may still appear in a browser tab.",
  },
  {
    action: "Save / open scene",
    mac: "Cmd+S / Cmd+O",
    ipad: "Cmd+S or Ctrl+S; boards also autosave",
    status: "fallback",
    note: "Inkboard already autosaves to this iPad. Cmd+S is kept from triggering a Safari page save when the event arrives.",
  },
  {
    action: "Zoom in / out / reset",
    mac: "Cmd+= / Cmd+- / Cmd+0",
    ipad: "Same, Ctrl+= / Ctrl+- / Ctrl+0, or trackpad pinch",
    status: "works",
    note: "Inkboard zooms the canvas and blocks Safari page zoom. Trackpad pinch uses wheel events with Control, and Safari gesture events zoom around the pointer.",
  },
  {
    action: "Zoom to fit / selection",
    mac: "Shift+1 / Shift+2",
    ipad: "Shift+1 / Shift+2",
    status: "works",
    note: "These do not use Command. The action map also binds Shift+3 to zoom to the selection.",
  },
  {
    action: "Send backward / bring forward",
    mac: "Cmd+[ / Cmd+]",
    ipad: "Ctrl+[ / Ctrl+]",
    status: "fallback",
    note: "Safari uses Cmd+[ and Cmd+] for Back and Forward, and often never delivers those keys.",
  },
  {
    action: "Send to back / bring to front",
    mac: "Cmd+Option+[ / Cmd+Option+]",
    ipad: "Ctrl+Option+[ / Ctrl+Option+]",
    status: "fallback",
    note: "On Apple platforms Excalidraw uses Option with the bracket keys. Control is accepted as the fallback.",
  },
  {
    action: "Lock selection",
    mac: "Cmd+Shift+L",
    ipad: "Ctrl+Shift+L, or Cmd+Shift+L",
    status: "fallback",
    note: "Safari uses Cmd+Shift+L for the sidebar. Ctrl+Shift+L avoids that chord.",
  },
  {
    action: "Link",
    mac: "Cmd+K",
    ipad: "Cmd+K or Ctrl+K",
    status: "works",
    note: "Plain K is the laser tool. Cmd+K is the link shortcut.",
  },
  {
    action: "Grid",
    mac: "Cmd+'",
    ipad: "Cmd+' or Ctrl+'",
    status: "works",
    note: "This chord is not reserved by iPadOS. Control is accepted as a fallback.",
  },
  {
    action: "Zen, snap, view mode, stats, theme",
    mac: "Option+Z, Option+S, Option+R, Option+/, Option+Shift+D",
    ipad: "Same Option chords",
    status: "fallback",
    note: "Excalidraw matches these by physical key. Option can still change the typed character, so Inkboard remaps Option letter keys.",
  },
  {
    action: "Shortcuts help",
    mac: "?",
    ipad: "?",
    status: "works",
    note: "Opens Excalidraw’s own shortcut sheet. This iPad guide is in the menu and the boards drawer.",
  },
  {
    action: "Reserved system chords",
    mac: "Cmd+L, T, W, R, H, Space, Tab",
    ipad: "Often never delivered to the web app",
    status: "reserved",
    note: "iPadOS keeps Cmd+H, Cmd+Space, Cmd+Tab, and Cmd+W. Safari keeps Cmd+L, Cmd+T, and may keep Cmd+R for reload in a browser tab. Use the letter tools, menus, and Control fallbacks. Boards autosave if the page reloads or closes.",
  },
  {
    action: "Focus after taps",
    mac: "Canvas keeps keyboard focus",
    ipad: "Tap the canvas, then type",
    status: "fallback",
    note: "iPad Safari can drop keyboard focus after a toolbar tap. Inkboard returns focus to the canvas unless a text field, the boards drawer, or a dialog is open.",
  },
];
