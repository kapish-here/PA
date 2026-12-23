import { registerSW } from "virtual:pwa-register";

export const BUILD_ID = __INKBOARD_BUILD__;
export const BUILD_LABEL = "v2";

export type UpdateState = {
  available: boolean;
  checking: boolean;
  status: string;
};

type Listener = (state: UpdateState) => void;

const listeners = new Set<Listener>();

let state: UpdateState = {
  available: false,
  checking: false,
  status: "",
};

let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | undefined;
let started = false;
let hadController = false;

function emit() {
  for (const listener of listeners) {
    listener(state);
  }
}

function setState(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  emit();
}

function markAvailable() {
  setState({
    available: true,
    checking: false,
    status: "Update available — Reload",
  });
}

export function subscribeToUpdates(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function startPwaUpdates() {
  if (started || typeof window === "undefined") {
    return;
  }
  started = true;
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) {
    setState({ status: "Updates are checked in the installed app." });
    return;
  }

  hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) {
      markAvailable();
    }
    hadController = true;
  });

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh: markAvailable,
    onNeedReload: markAvailable,
    onRegisteredSW(_url, nextRegistration) {
      registration = nextRegistration;
      void checkForUpdates();
      window.setInterval(() => {
        void checkForUpdates();
      }, 60_000);
    },
    onRegisterError() {
      setState({ status: "Could not start the update checker." });
    },
  });

  const checkWhenVisible = () => {
    if (document.visibilityState === "visible") {
      void checkForUpdates();
    }
  };
  document.addEventListener("visibilitychange", checkWhenVisible);
  window.addEventListener("pageshow", checkWhenVisible);
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) {
    setState({ checking: false, status: "Updates are checked in the installed app." });
    return state;
  }
  setState({ checking: true, status: "Checking for updates…" });
  try {
    const current = registration ?? (await navigator.serviceWorker.getRegistration());
    registration = current;
    await current?.update();
    if (current?.waiting || current?.installing || state.available) {
      markAvailable();
      return state;
    }
    if (!navigator.onLine) {
      setState({ checking: false, status: "Offline. Showing the saved build." });
      return state;
    }
    setState({ checking: false, status: "This iPad is on the latest build." });
  } catch {
    setState({
      checking: false,
      status: navigator.onLine ? "Could not check for updates." : "Offline. Showing the saved build.",
    });
  }
  return state;
}

export async function applyAppUpdate(saveBoard: () => Promise<void>) {
  await saveBoard();
  if (registration?.waiting) {
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
  }
  if (updateSW) {
    await updateSW(true);
  }
  window.location.reload();
}
