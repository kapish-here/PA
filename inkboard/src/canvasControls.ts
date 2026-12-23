import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;
const ZOOM_STEP = 0.1;
const HISTORY_FLAG = "__inkboardHistory";

type HistoryKeyboardEvent = KeyboardEvent & { [HISTORY_FLAG]?: boolean };

type GestureLike = Event & {
  scale?: number;
  clientX?: number;
  clientY?: number;
};

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target.closest(".excalidraw-wysiwyg"));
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

function triggerHistory(kind: "undo" | "redo") {
  const label = kind === "undo" ? "Undo" : "Redo";
  const button = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${label}"], button[title^="${label}"]`,
  );
  if (button && !button.disabled) {
    button.click();
    return;
  }
  const event = new KeyboardEvent("keydown", {
    key: "z",
    code: "KeyZ",
    metaKey: true,
    shiftKey: kind === "redo",
    bubbles: true,
    cancelable: true,
  }) as HistoryKeyboardEvent;
  event[HISTORY_FLAG] = true;
  window.dispatchEvent(event);
}

function zoomKey(event: KeyboardEvent): "in" | "out" | "reset" | null {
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

export function installCanvasControls(getApi: () => ExcalidrawImperativeAPI | null): () => void {
  let gestureStartZoom = 1;
  let gesturePoint = { x: 0, y: 0 };

  const onKeyDown = (event: KeyboardEvent) => {
    if ((event as HistoryKeyboardEvent)[HISTORY_FLAG]) {
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || isTypingTarget(event.target)) {
      return;
    }
    const api = getApi();
    if (!api) {
      return;
    }

    const zoom = zoomKey(event);
    if (zoom && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      const center = viewportCenter(api);
      const current = api.getAppState().zoom.value;
      const next = zoom === "reset" ? 1 : current + (zoom === "in" ? ZOOM_STEP : -ZOOM_STEP);
      zoomAt(api, next, center.x, center.y);
      return;
    }

    const key = event.key.toLowerCase();
    if (key === "z" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      triggerHistory("undo");
      return;
    }
    if ((key === "r" && !event.shiftKey) || (key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey)) {
      event.preventDefault();
      event.stopPropagation();
      triggerHistory("redo");
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) {
      return;
    }
    const api = getApi();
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
    const api = getApi();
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
    const api = getApi();
    if (!api) {
      return;
    }
    event.preventDefault();
    const gesture = event as GestureLike;
    const scale = gesture.scale ?? 1;
    zoomAt(api, gestureStartZoom * scale, gesture.clientX ?? gesturePoint.x, gesture.clientY ?? gesturePoint.y);
  };

  const onGestureEnd = (event: Event) => {
    event.preventDefault();
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("wheel", onWheel, { passive: false, capture: true });
  document.addEventListener("gesturestart", onGestureStart, { passive: false });
  document.addEventListener("gesturechange", onGestureChange, { passive: false });
  document.addEventListener("gestureend", onGestureEnd, { passive: false });

  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("wheel", onWheel, true);
    document.removeEventListener("gesturestart", onGestureStart);
    document.removeEventListener("gesturechange", onGestureChange);
    document.removeEventListener("gestureend", onGestureEnd);
  };
}
