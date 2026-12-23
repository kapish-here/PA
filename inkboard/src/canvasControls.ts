import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;
const ZOOM_STEP = 0.1;

type ToolType =
  | "selection"
  | "rectangle"
  | "diamond"
  | "ellipse"
  | "arrow"
  | "line"
  | "freedraw"
  | "text"
  | "image"
  | "eraser"
  | "hand"
  | "frame"
  | "laser";

type GestureLike = Event & {
  scale?: number;
  clientX?: number;
  clientY?: number;
};

type CanvasControlHandlers = {
  toggleDrawToShape: () => void;
  onToolShortcut?: () => void;
};

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "radio",
  "submit",
  "reset",
  "file",
  "hidden",
  "range",
  "color",
  "image",
]);

export function isTypingTarget(target: EventTarget | null): boolean {
  if (target == null || target === document.body || target === document.documentElement) {
    return false;
  }
  if (!(target instanceof HTMLElement) || !target.isConnected) {
    return false;
  }
  if (target instanceof HTMLButtonElement) {
    return false;
  }
  if (target.closest(".excalidraw-wysiwyg") || target.isContentEditable) {
    return true;
  }
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    const type = (target.type || "text").toLowerCase();
    if (type === "radio" || type === "checkbox" || type === "range") {
      return false;
    }
    return !NON_TEXT_INPUTS.has(type);
  }
  return false;
}

function isTypingEvent(event: KeyboardEvent): boolean {
  return isTypingTarget(event.target) || isTypingTarget(document.activeElement);
}

function readLiveApi(getApi: () => ExcalidrawImperativeAPI | null): ExcalidrawImperativeAPI | null {
  const api = getApi();
  if (!api) {
    return null;
  }
  try {
    api.getAppState();
    return api;
  } catch {
    return null;
  }
}

function releaseToolbarFocus() {
  const active = document.activeElement;
  if (!(active instanceof HTMLInputElement)) {
    return;
  }
  if (active.type !== "radio" && active.type !== "checkbox") {
    return;
  }
  active.blur();
  const container = document.querySelector<HTMLElement>(".excalidraw");
  if (!container) {
    return;
  }
  if (!container.hasAttribute("tabindex")) {
    container.tabIndex = 0;
  }
  container.focus({ preventScroll: true });
}

function zoomAt(api: ExcalidrawImperativeAPI, nextZoom: number, clientX: number, clientY: number) {
  const state = api.getAppState();
  const zoom = clampZoom(nextZoom);
  const current = state.zoom.value || 1;
  if (zoom === current) {
    return;
  }
  const viewportX = clientX - state.offsetLeft;
  const viewportY = clientY - state.offsetTop;
  const scrollX = state.scrollX + (viewportX - viewportX / current) - (viewportX - viewportX / zoom);
  const scrollY = state.scrollY + (viewportY - viewportY / current) - (viewportY - viewportY / zoom);
  api.updateScene({
    appState: {
      scrollX,
      scrollY,
      zoom: { value: zoom as typeof state.zoom.value },
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

function viewportCenter(api: ExcalidrawImperativeAPI): { x: number; y: number } {
  const state = api.getAppState();
  return {
    x: state.offsetLeft + state.width / 2,
    y: state.offsetTop + state.height / 2,
  };
}

function clickButton(selector: string): boolean {
  const button = document.querySelector<HTMLButtonElement>(selector);
  if (!button || button.disabled) {
    return false;
  }
  button.click();
  return true;
}

function clickLabeledButton(label: string): boolean {
  const buttons = document.querySelectorAll<HTMLButtonElement>("button");
  for (const button of buttons) {
    const name = button.getAttribute("aria-label") || button.getAttribute("title") || "";
    if (name === label || name.startsWith(`${label} `) || name.startsWith(`${label} —`) || name.startsWith(`${label} -`)) {
      if (!button.disabled) {
        button.click();
        return true;
      }
    }
  }
  return false;
}

function triggerHistory(kind: "undo" | "redo") {
  const testId = kind === "undo" ? "button-undo" : "button-redo";
  const label = kind === "undo" ? "Undo" : "Redo";
  if (clickButton(`[data-testid="${testId}"]`)) {
    return;
  }
  clickLabeledButton(label);
}

function applyZoom(api: ExcalidrawImperativeAPI, kind: "in" | "out" | "reset") {
  const label = kind === "in" ? "Zoom in" : kind === "out" ? "Zoom out" : "Reset zoom";
  if (clickLabeledButton(label)) {
    return;
  }
  const center = viewportCenter(api);
  const current = api.getAppState().zoom.value;
  const next = kind === "reset" ? 1 : current + (kind === "in" ? ZOOM_STEP : -ZOOM_STEP);
  zoomAt(api, next, center.x, center.y);
}

function keyName(event: KeyboardEvent): string {
  if (event.code.startsWith("Key") && event.code.length === 4) {
    return event.code.slice(3).toLowerCase();
  }
  if (event.code.startsWith("Digit") && event.code.length === 6) {
    return event.code.slice(5);
  }
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function toolForEvent(event: KeyboardEvent): ToolType | null {
  const key = keyName(event);
  const code = event.code;
  if (key === "v" || key === "1" || code === "Digit1") return "selection";
  if (key === "r" || key === "2" || code === "Digit2") return "rectangle";
  if (key === "d" || key === "3" || code === "Digit3") return "diamond";
  if (key === "o" || key === "4" || code === "Digit4") return "ellipse";
  if (key === "a" || key === "5" || code === "Digit5") return "arrow";
  if (key === "l" || key === "6" || code === "Digit6") return "line";
  if ((key === "p" || key === "7" || code === "Digit7") && !event.shiftKey) return "freedraw";
  if (key === "t" || key === "8" || code === "Digit8") return "text";
  if (key === "9" || code === "Digit9") return "image";
  if (key === "e" || key === "0" || code === "Digit0") return "eraser";
  if (key === "h") return "hand";
  if (key === "f") return "frame";
  if (key === "k") return "laser";
  return null;
}

function zoomKind(event: KeyboardEvent): "in" | "out" | "reset" | null {
  if (event.code === "Equal" || event.code === "NumpadAdd" || event.key === "=" || event.key === "+") {
    return "in";
  }
  if (event.code === "Minus" || event.code === "NumpadSubtract" || event.key === "-" || event.key === "_") {
    return "out";
  }
  if (event.code === "Digit0" || event.code === "Numpad0" || event.key === "0") {
    return "reset";
  }
  return null;
}

let resetCanvasTransient = () => {};

export function resetCanvasControlState() {
  resetCanvasTransient();
}

export function installCanvasControls(
  getApi: () => ExcalidrawImperativeAPI | null,
  handlers: CanvasControlHandlers,
): () => void {
  let gestureStartZoom = 1;
  let gesturePoint = { x: 0, y: 0 };

  resetCanvasTransient = () => {
    gestureStartZoom = 1;
    gesturePoint = { x: 0, y: 0 };
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (isTypingEvent(event) || event.isComposing) {
      return;
    }
    const api = readLiveApi(getApi);
    const key = keyName(event);
    const command = event.metaKey || event.ctrlKey;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
      releaseToolbarFocus();
    };

    if (!command && !event.altKey && event.shiftKey && (key === "x" || event.code === "KeyX")) {
      handled();
      handlers.toggleDrawToShape();
      return;
    }

    if (!command && !event.altKey && !event.shiftKey && (key === "q" || event.code === "KeyQ")) {
      if (!api) {
        return;
      }
      handled();
      const tool = api.getAppState().activeTool;
      api.setActiveTool({ type: tool.type, locked: !tool.locked } as Parameters<ExcalidrawImperativeAPI["setActiveTool"]>[0]);
      return;
    }

    if (!command && !event.altKey) {
      const tool = toolForEvent(event);
      if (tool && api) {
        handled();
        handlers.onToolShortcut?.();
        if (tool === "image") {
          api.setActiveTool({ type: "image", insertOnCanvasDirectly: true });
        } else {
          api.setActiveTool({ type: tool });
        }
        return;
      }
    }

    if (!command || event.altKey) {
      return;
    }

    const zoom = zoomKind(event);
    if (zoom && api && !(event.shiftKey && zoom !== "in")) {
      handled();
      applyZoom(api, zoom);
      return;
    }

    if ((key === "z" || event.code === "KeyZ") && !event.shiftKey) {
      handled();
      triggerHistory("undo");
      return;
    }
    if (
      ((key === "r" || event.code === "KeyR") && !event.shiftKey) ||
      ((key === "z" || event.code === "KeyZ") && event.shiftKey) ||
      ((key === "y" || event.code === "KeyY") && !event.shiftKey)
    ) {
      handled();
      triggerHistory("redo");
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) {
      return;
    }
    const api = readLiveApi(getApi);
    if (!api) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const current = api.getAppState().zoom.value;
    const factor = Math.exp(-event.deltaY * 0.01);
    zoomAt(api, current * factor, event.clientX, event.clientY);
  };

  const onGestureStart = (event: Event) => {
    const api = readLiveApi(getApi);
    if (!api) {
      return;
    }
    event.preventDefault();
    const gesture = event as GestureLike;
    gestureStartZoom = api.getAppState().zoom.value;
    const center = viewportCenter(api);
    gesturePoint = {
      x: gesture.clientX ?? center.x,
      y: gesture.clientY ?? center.y,
    };
  };

  const onGestureChange = (event: Event) => {
    const api = readLiveApi(getApi);
    if (!api) {
      return;
    }
    event.preventDefault();
    const gesture = event as GestureLike;
    zoomAt(api, gestureStartZoom * (gesture.scale ?? 1), gesture.clientX ?? gesturePoint.x, gesture.clientY ?? gesturePoint.y);
  };

  const onGestureEnd = (event: Event) => {
    event.preventDefault();
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("wheel", onWheel, { passive: false, capture: true });
  document.addEventListener("gesturestart", onGestureStart, { passive: false, capture: true });
  document.addEventListener("gesturechange", onGestureChange, { passive: false, capture: true });
  document.addEventListener("gestureend", onGestureEnd, { passive: false, capture: true });

  return () => {
    resetCanvasTransient = () => {};
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("wheel", onWheel, true);
    document.removeEventListener("gesturestart", onGestureStart, true);
    document.removeEventListener("gesturechange", onGestureChange, true);
    document.removeEventListener("gestureend", onGestureEnd, true);
  };
}
