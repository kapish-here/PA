const SCROLLABLE_SELECTOR = [
  ".ink-drawer",
  ".dropdown-menu",
  ".excalidraw-modal-container",
  ".Modal",
  ".sidebar",
  ".layer-ui__library",
  "[role='dialog']",
  "[role='menu']",
  "textarea",
  "input",
  "select",
].join(",");

function isScrollableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(target.closest(SCROLLABLE_SELECTOR));
}

export function installIpadShellGuards(): () => void {
  const preventPageGesture = (event: Event) => {
    event.preventDefault();
  };

  const preventBounce = (event: TouchEvent) => {
    if (event.touches.length === 0) {
      return;
    }
    if (isScrollableTarget(event.target)) {
      return;
    }
    // Keep Excalidraw pan/pinch/Pencil on the canvas. Block only page bounce.
    if (event.target instanceof Element && event.target.closest(".excalidraw")) {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
  };

  document.addEventListener("gesturestart", preventPageGesture, { passive: false });
  document.addEventListener("gesturechange", preventPageGesture, { passive: false });
  document.addEventListener("touchmove", preventBounce, { passive: false });

  return () => {
    document.removeEventListener("gesturestart", preventPageGesture);
    document.removeEventListener("gesturechange", preventPageGesture);
    document.removeEventListener("touchmove", preventBounce);
  };
}

export function isApplePlatform(): boolean {
  const platform = navigator.platform || "";
  const ua = navigator.userAgent || "";
  return /Mac|iPhone|iPad|iPod/.test(platform) || /iPad|iPhone|Macintosh/.test(ua);
}

export function isIpadLike(): boolean {
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const touchPoints = navigator.maxTouchPoints || 0;
  return (
    /iPad/.test(ua) ||
    platform === "iPad" ||
    (platform === "MacIntel" && touchPoints > 1) ||
    (/Macintosh/.test(ua) && touchPoints > 1)
  );
}
