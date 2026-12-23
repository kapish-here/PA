import { isApplePlatform, isIpadLike } from "./ipadShell";

const SYNTH_FLAG = "__inkboardSynthetic";

// Every CtrlOrCmd key used by @excalidraw/excalidraw 0.18.1.
const COMMAND_KEYS = new Set([
  "a",
  "c",
  "v",
  "x",
  "d",
  "g",
  "z",
  "y",
  "s",
  "o",
  "k",
  "f",
  "l",
  "p",
  "e",
  "/",
  "0",
  "-",
  "=",
  "+",
  "[",
  "]",
  "'",
  ",",
  ".",
  "<",
  ">",
]);

type SynthKeyboardEvent = KeyboardEvent & { [SYNTH_FLAG]?: boolean };

function isSynthetic(event: KeyboardEvent): boolean {
  return Boolean((event as SynthKeyboardEvent)[SYNTH_FLAG]);
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return Boolean(target.closest(".excalidraw-wysiwyg, .ink-drawer input, .ink-drawer textarea"));
}

function letterFromCode(code: string): string | null {
  if (code.startsWith("Key") && code.length === 4) {
    return code.slice(3).toLowerCase();
  }
  if (code.startsWith("Digit") && code.length === 6) {
    return code.slice(5);
  }
  if (code === "Slash") {
    return "/";
  }
  if (code === "BracketLeft") {
    return "[";
  }
  if (code === "BracketRight") {
    return "]";
  }
  if (code === "Quote") {
    return "'";
  }
  if (code === "Comma") {
    return ",";
  }
  if (code === "Period") {
    return ".";
  }
  if (code === "Minus") {
    return "-";
  }
  if (code === "Equal") {
    return "=";
  }
  return null;
}

function redispatch(
  event: KeyboardEvent,
  patch: {
    key?: string;
    metaKey?: boolean;
    ctrlKey?: boolean;
  },
) {
  event.preventDefault();
  event.stopImmediatePropagation();
  const next = new KeyboardEvent(event.type, {
    key: patch.key ?? event.key,
    code: event.code,
    location: event.location,
    ctrlKey: patch.ctrlKey ?? event.ctrlKey,
    metaKey: patch.metaKey ?? event.metaKey,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    repeat: event.repeat,
    bubbles: true,
    cancelable: true,
    composed: true,
  }) as SynthKeyboardEvent;
  next[SYNTH_FLAG] = true;
  const target = event.target instanceof EventTarget ? event.target : document;
  target.dispatchEvent(next);
}

function chordKey(event: KeyboardEvent): string {
  const fromCode = letterFromCode(event.code);
  if (fromCode) {
    return fromCode;
  }
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function isCommandChord(event: KeyboardEvent): boolean {
  return COMMAND_KEYS.has(chordKey(event)) || COMMAND_KEYS.has(event.key.toLowerCase());
}

function excalidrawUsesMeta(): boolean {
  // Matches @excalidraw/excalidraw 0.18.1, which keys CtrlOrCmd off navigator.platform.
  return /Mac|iPod|iPhone|iPad/.test(navigator.platform);
}

function normalizedModifier(event: KeyboardEvent): { metaKey: boolean; ctrlKey: boolean } | null {
  if (!isCommandChord(event)) {
    return null;
  }
  const usesMeta = excalidrawUsesMeta();
  if (usesMeta && event.ctrlKey && !event.metaKey) {
    return { metaKey: true, ctrlKey: false };
  }
  if (!usesMeta && event.metaKey && !event.ctrlKey && isApplePlatform()) {
    return { metaKey: false, ctrlKey: true };
  }
  return null;
}

function shouldRemapAltLetter(event: KeyboardEvent): string | null {
  if (!event.altKey || event.metaKey || event.ctrlKey) {
    return null;
  }
  const letter = letterFromCode(event.code);
  if (!letter || letter.length !== 1 || !/[a-z/]/.test(letter)) {
    return null;
  }
  if (event.key.toLowerCase() === letter) {
    return null;
  }
  return event.shiftKey && letter.length === 1 && /[a-z]/.test(letter) ? letter.toUpperCase() : letter;
}

function preventBrowserChord(event: KeyboardEvent) {
  if (!(event.metaKey || event.ctrlKey) || isTypingTarget(event.target)) {
    return;
  }
  const key = chordKey(event);
  const zoom =
    event.code === "Equal" ||
    event.code === "Minus" ||
    event.code === "Digit0" ||
    key === "=" ||
    key === "+" ||
    key === "-" ||
    key === "0";
  // Safari / iPadOS chords that steal the canvas when the event is delivered.
  // Cmd+C/V/X/Z/A are left alone so the system edit path still works.
  const hijacked =
    key === "[" ||
    key === "]" ||
    key === "f" ||
    key === "d" ||
    key === "g" ||
    key === "s" ||
    key === "o" ||
    key === "/" ||
    key === "l" ||
    key === "t" ||
    key === "r" ||
    key === "'" ||
    zoom;
  if (hijacked) {
    event.preventDefault();
  }
}

export function installShortcutBridge(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isSynthetic(event)) {
      return;
    }

    if (event.key === " " && !isTypingTarget(event.target) && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
    }

    const altLetter = shouldRemapAltLetter(event);
    if (altLetter) {
      redispatch(event, { key: altLetter });
      return;
    }

    const modifier = normalizedModifier(event);
    if (modifier) {
      redispatch(event, modifier);
      preventBrowserChord(event);
      return;
    }

    if (isIpadLike() || isApplePlatform()) {
      preventBrowserChord(event);
    }
  };

  window.addEventListener("keydown", onKeyDown, true);
  return () => window.removeEventListener("keydown", onKeyDown, true);
}

export function focusExcalidraw() {
  const container = document.querySelector<HTMLElement>(".excalidraw");
  if (!container) {
    return;
  }
  if (!container.hasAttribute("tabindex")) {
    container.tabIndex = 0;
  }
  container.focus({ preventScroll: true });
}

export function installFocusKeeper(): () => void {
  const maybeRefocus = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (isTypingTarget(target)) {
      return;
    }
    if (target.closest(".ink-drawer, .ink-guide, .ink-modal, [role='dialog'], .excalidraw-modal-container")) {
      return;
    }
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && isTypingTarget(active)) {
        return;
      }
      if (active instanceof HTMLElement && active.closest(".ink-drawer, .ink-guide, .ink-modal")) {
        return;
      }
      focusExcalidraw();
    }, 0);
  };

  const onWindowFocus = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && (isTypingTarget(active) || active.closest(".ink-drawer, .ink-guide, .ink-modal"))) {
      return;
    }
    focusExcalidraw();
  };

  document.addEventListener("pointerup", maybeRefocus, true);
  document.addEventListener("mouseup", maybeRefocus, true);
  window.addEventListener("focus", onWindowFocus);

  return () => {
    document.removeEventListener("pointerup", maybeRefocus, true);
    document.removeEventListener("mouseup", maybeRefocus, true);
    window.removeEventListener("focus", onWindowFocus);
  };
}
