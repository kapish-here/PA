import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Point } from "./drawToShape";

type SessionOptions = {
  getApi: () => ExcalidrawImperativeAPI | null;
  isActive: () => boolean;
  onStroke: (points: Point[]) => void;
};

export type DrawToShapeSession = {
  stop: () => void;
  reset: () => void;
};

function canvasElement(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.interactive");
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

function scenePoint(api: ExcalidrawImperativeAPI, clientX: number, clientY: number): Point {
  const state = api.getAppState();
  const zoom = state.zoom.value || 1;
  return {
    x: (clientX - state.offsetLeft) / zoom - state.scrollX,
    y: (clientY - state.offsetTop) / zoom - state.scrollY,
  };
}

export function installDrawToShapeSession({ getApi, isActive, onStroke }: SessionOptions): DrawToShapeSession {
  const overlay = document.createElement("canvas");
  overlay.className = "ink-shape-trail";
  overlay.dataset.testid = "draw-to-shape-trail";
  document.body.append(overlay);

  let drawing = false;
  let pointerId: number | null = null;
  let penDown = false;
  let points: Point[] = [];
  let trail: { x: number; y: number }[] = [];

  const resize = () => {
    const canvas = canvasElement();
    if (!canvas) {
      overlay.hidden = true;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    overlay.hidden = !isActive();
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.width = Math.max(1, Math.round(rect.width * ratio));
    overlay.height = Math.max(1, Math.round(rect.height * ratio));
    overlay.style.pointerEvents = "none";
    paint();
  };

  const paint = () => {
    const ctx = overlay.getContext("2d");
    if (!ctx) {
      return;
    }
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (trail.length < 2) {
      return;
    }
    ctx.strokeStyle = "#1f2a44";
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (const point of trail.slice(1)) {
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
  };

  const localPoint = (event: PointerEvent) => {
    const rect = overlay.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const reset = () => {
    if (drawing && points.length >= 2) {
      penDown = false;
      finish();
      return;
    }
    drawing = false;
    pointerId = null;
    penDown = false;
    points = [];
    trail = [];
    paint();
  };

  const finish = () => {
    if (!drawing) {
      return;
    }
    drawing = false;
    pointerId = null;
    const stroke = points;
    points = [];
    trail = [];
    paint();
    if (stroke.length >= 2) {
      onStroke(stroke);
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    resize();
    if (!isActive()) {
      return;
    }
    if (drawing && pointerId !== null && event.pointerId !== pointerId) {
      return;
    }
    if (drawing) {
      reset();
    }
    if (event.pointerType === "touch" && penDown) {
      return;
    }
    const canvas = canvasElement();
    if (!canvas || !canvas.isConnected) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const onCanvas =
      event.target instanceof Element && Boolean(event.target.closest("canvas.excalidraw__canvas.interactive"));
    if (!onCanvas) {
      return;
    }
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
      return;
    }
    const api = readLiveApi(getApi);
    if (!api) {
      return;
    }
    if (event.pointerType === "pen") {
      penDown = true;
    }
    drawing = true;
    pointerId = event.pointerId;
    points = [scenePoint(api, event.clientX, event.clientY)];
    trail = [localPoint(event)];
    event.preventDefault();
    event.stopPropagation();
    paint();
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!drawing || event.pointerId !== pointerId) {
      return;
    }
    const api = readLiveApi(getApi);
    if (!api) {
      return;
    }
    points.push(scenePoint(api, event.clientX, event.clientY));
    trail.push(localPoint(event));
    event.preventDefault();
    paint();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerType === "pen") {
      penDown = false;
    }
    if (!drawing) {
      return;
    }
    if (pointerId !== null && event.pointerId !== pointerId && event.type !== "pointercancel") {
      return;
    }
    event.preventDefault();
    finish();
  };

  const sync = () => resize();
  const observer = new MutationObserver(sync);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });

  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, { passive: false, capture: true });
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("pointercancel", onPointerUp, true);
  window.addEventListener("resize", sync);
  const timer = window.setInterval(sync, 400);
  sync();

  return {
    reset,
    stop: () => {
      observer.disconnect();
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("resize", sync);
      overlay.remove();
    },
  };
}
