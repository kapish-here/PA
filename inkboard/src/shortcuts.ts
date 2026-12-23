import { isTypingTarget } from "./canvasControls";

export function focusExcalidraw() {
  const container = document.querySelector<HTMLElement>(".excalidraw");
  if (!container || !container.isConnected) {
    const shell = document.querySelector<HTMLElement>(".ink-app");
    if (shell) {
      if (!shell.hasAttribute("tabindex")) {
        shell.tabIndex = -1;
      }
      shell.focus({ preventScroll: true });
    }
    return;
  }
  if (!container.hasAttribute("tabindex")) {
    container.tabIndex = 0;
  }
  container.focus({ preventScroll: true });
}

function focusIsProtected(): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) {
    return false;
  }
  if (isTypingTarget(active)) {
    return true;
  }
  return Boolean(active.closest(".ink-drawer, .ink-guide, .ink-modal, .dropdown-menu, [role='dialog'], .excalidraw-modal-container"));
}

export function installFocusKeeper(resetTransient: () => void): () => void {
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
      if (focusIsProtected()) {
        return;
      }
      focusExcalidraw();
    }, 0);
  };

  const releaseStaleFocus = () => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) {
      return;
    }
    if (isTypingTarget(active) || focusIsProtected()) {
      return;
    }
    if (
      active === document.body ||
      active === document.documentElement ||
      active instanceof HTMLButtonElement ||
      (active instanceof HTMLInputElement && !isTypingTarget(active))
    ) {
      active.blur();
    }
  };

  const recoverKeyboard = () => {
    resetTransient();
    if (document.visibilityState === "hidden") {
      return;
    }
    releaseStaleFocus();
    if (focusIsProtected()) {
      return;
    }
    focusExcalidraw();
    window.setTimeout(() => {
      if (document.visibilityState === "hidden" || focusIsProtected()) {
        return;
      }
      focusExcalidraw();
    }, 0);
  };

  const onWindowBlur = () => {
    resetTransient();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      resetTransient();
      return;
    }
    recoverKeyboard();
  };

  const onPageShow = (event: Event) => {
    resetTransient();
    recoverKeyboard();
    if (event instanceof PageTransitionEvent && event.persisted) {
      window.setTimeout(() => recoverKeyboard(), 0);
    }
  };

  document.addEventListener("pointerup", maybeRefocus, true);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", recoverKeyboard);
  window.addEventListener("pageshow", onPageShow);
  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    document.removeEventListener("pointerup", maybeRefocus, true);
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("focus", recoverKeyboard);
    window.removeEventListener("pageshow", onPageShow);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
