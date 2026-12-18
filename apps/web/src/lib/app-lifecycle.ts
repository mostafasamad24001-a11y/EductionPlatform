import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { focusManager, onlineManager } from "@tanstack/react-query";

export const LONG_BACKGROUND_THRESHOLD_MS = 30_000;
const ONLINE_STABILIZATION_MS = 750;

export interface AppLifecycleSnapshot {
  isActive: boolean;
  backgroundedAt: number | null;
  lastResumeDurationMs: number | null;
  resumeGeneration: number;
}

export type AppLifecycleEvent =
  | { type: "background"; source: "native" | "web"; at: number }
  | {
      type: "resume";
      source: "native" | "web";
      at: number;
      backgroundDurationMs: number | null;
      generation: number;
    };

type LifecycleListener = (event: AppLifecycleEvent) => void;

export interface AppLifecycleStore {
  getSnapshot(): AppLifecycleSnapshot;
  subscribe(listener: () => void): () => void;
  subscribeEvents(listener: LifecycleListener): () => void;
  transition(
    isActive: boolean,
    source: AppLifecycleEvent["source"],
    at?: number,
  ): AppLifecycleEvent | null;
}

export function createAppLifecycleStore(
  now: () => number = Date.now,
): AppLifecycleStore {
  let snapshot: AppLifecycleSnapshot = {
    isActive: true,
    backgroundedAt: null,
    lastResumeDurationMs: null,
    resumeGeneration: 0,
  };
  const snapshotListeners = new Set<() => void>();
  const eventListeners = new Set<LifecycleListener>();

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      snapshotListeners.add(listener);
      return () => snapshotListeners.delete(listener);
    },
    subscribeEvents(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    transition(isActive, source, at = now()) {
      if (snapshot.isActive === isActive) return null;

      let event: AppLifecycleEvent;
      if (!isActive) {
        snapshot = { ...snapshot, isActive: false, backgroundedAt: at };
        event = { type: "background", source, at };
      } else {
        const backgroundDurationMs =
          snapshot.backgroundedAt === null
            ? null
            : Math.max(0, at - snapshot.backgroundedAt);
        const generation = snapshot.resumeGeneration + 1;
        snapshot = {
          isActive: true,
          backgroundedAt: null,
          lastResumeDurationMs: backgroundDurationMs,
          resumeGeneration: generation,
        };
        event = {
          type: "resume",
          source,
          at,
          backgroundDurationMs,
          generation,
        };
      }

      for (const listener of snapshotListeners) listener();
      for (const listener of eventListeners) {
        try {
          listener(event);
        } catch {
          // Lifecycle observers are hints; a failing observer must not break
          // query focus or the native app-state listener.
        }
      }
      return event;
    },
  };
}

export const appLifecycleStore = createAppLifecycleStore();

export function subscribeAppLifecycle(
  listener: LifecycleListener,
): () => void {
  return appLifecycleStore.subscribeEvents(listener);
}

export function getAppLifecycleSnapshot(): AppLifecycleSnapshot {
  return appLifecycleStore.getSnapshot();
}

export function shouldRefetchOnAppFocus(): boolean {
  if (!Capacitor.isNativePlatform()) return true;
  const duration = appLifecycleStore.getSnapshot().lastResumeDurationMs;
  return duration === null || duration >= LONG_BACKGROUND_THRESHOLD_MS;
}

function bindWebLifecycle(setFocused: (focused: boolean) => void): () => void {
  const onVisibilityChange = (): void => {
    const isActive = document.visibilityState === "visible";
    appLifecycleStore.transition(isActive, "web");
    setFocused(isActive);
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () =>
    document.removeEventListener("visibilitychange", onVisibilityChange);
}

/**
 * Installs the one application-facing lifecycle source and the one shared
 * network hint. Native app state feeds TanStack focus; the web keeps the
 * document visibility source. Browser online/offline events feed the shared
 * TanStack online manager with a small reconnect debounce.
 */
export function installAppLifecycleAdapters(): void {
  focusManager.setEventListener((setFocused) => {
    if (!Capacitor.isNativePlatform()) {
      return bindWebLifecycle(setFocused);
    }

    let disposed = false;
    let fallbackCleanup: (() => void) | undefined;
    let nativeListener: { remove: () => Promise<void> } | undefined;

    void App.addListener("appStateChange", ({ isActive }) => {
      appLifecycleStore.transition(isActive, "native");
      setFocused(isActive);
    })
      .then((listener) => {
        if (disposed) {
          void listener.remove();
          return;
        }
        nativeListener = listener;
      })
      .catch(() => {
        if (!disposed) fallbackCleanup = bindWebLifecycle(setFocused);
      });

    return () => {
      disposed = true;
      fallbackCleanup?.();
      if (nativeListener) void nativeListener.remove();
    };
  });

  onlineManager.setEventListener((setOnline) => {
    if (typeof window === "undefined") return () => undefined;

    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    const onOffline = (): void => {
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      setOnline(false);
    };
    const onOnline = (): void => {
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined;
        if (typeof navigator === "undefined" || navigator.onLine !== false) {
          setOnline(true);
        }
      }, ONLINE_STABILIZATION_MS);
    };

    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    setOnline(typeof navigator === "undefined" || navigator.onLine !== false);

    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
    };
  });
}
