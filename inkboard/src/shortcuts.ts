import { isTypingTarget } from "./canvasControls";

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
    if (
      target.closest(
        "button, a, textarea, select, .dropdown-menu, .ink-drawer, .ink-guide, .ink-modal, [role='dialog'], .excalidraw-modal-container",
      )
    ) {
      return;
    }
    if (target instanceof HTMLInputElement && isTypingTarget(target)) {
      return;
    }
    if (!target.closest("canvas, .excalidraw")) {
      return;
    }
    window.setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && isTypingTarget(active)) {
        return;
      }
      if (active instanceof HTMLElement && active.closest(".ink-drawer, .ink-guide, .ink-modal, .dropdown-menu")) {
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
  window.addEventListener("focus", onWindowFocus);
  window.addEventListener("pageshow", onWindowFocus);

  return () => {
    document.removeEventListener("pointerup", maybeRefocus, true);
    window.removeEventListener("focus", onWindowFocus);
    window.removeEventListener("pageshow", onWindowFocus);
  };
}
