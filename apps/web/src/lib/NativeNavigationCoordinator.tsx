import { useEffect, useLayoutEffect, useRef } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import type { PluginListenerHandle } from "@capacitor/core";
import { Capacitor } from "@capacitor/core";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { useAuth } from "./auth-adapter";
import {
  createNativeRouteHistory,
  canProceedWithNativeLeave,
  decideNativeBackAction,
  dismissTopNativeBackOverlay,
  hasNativeBackOverlay,
  hasNativeDeepLinkFallback,
  type NativeRouteEntry,
} from "./native-navigation-state";

function routeEntry(location: ReturnType<typeof useLocation>): NativeRouteEntry {
  return {
    key: location.key,
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
  };
}

/**
 * Bridges Android system Back into the one canonical React Router history.
 * There is no native screen registry or native route stack.
 */
export function NativeNavigationCoordinator(): null {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const routeHistoryRef = useRef(createNativeRouteHistory());
  const locationRef = useRef(location);
  const navigateRef = useRef(navigate);
  const authenticatedRef = useRef(isAuthenticated);
  const backInFlightRef = useRef(false);
  const pendingBackTimerRef = useRef<number | null>(null);
  const previousAuthRef = useRef(isAuthenticated);

  locationRef.current = location;
  navigateRef.current = navigate;
  authenticatedRef.current = isAuthenticated;

  useLayoutEffect(() => {
    routeHistoryRef.current.observe(routeEntry(location), navigationType);
    backInFlightRef.current = false;
    if (pendingBackTimerRef.current !== null) {
      window.clearTimeout(pendingBackTimerRef.current);
      pendingBackTimerRef.current = null;
    }
  }, [
    location.key,
    location.pathname,
    location.search,
    location.hash,
    navigationType,
  ]);

  useLayoutEffect(() => {
    if (previousAuthRef.current && !isAuthenticated) {
      routeHistoryRef.current.reset(routeEntry(location));
      backInFlightRef.current = false;
    }
    previousAuthRef.current = isAuthenticated;
  }, [isAuthenticated, location]);

  useEffect(() => {
    if (
      !Capacitor.isNativePlatform() ||
      Capacitor.getPlatform() !== "android"
    ) {
      return;
    }

    let active = true;
    let listener: PluginListenerHandle | undefined;

    const onBack = () => {
      if (!active) return;
      const state = locationRef.current.state;
      const action = decideNativeBackAction({
        hasOverlay: hasNativeBackOverlay(),
        canGoBack: routeHistoryRef.current.canGoBack(),
        hasDeepLinkFallback:
          authenticatedRef.current &&
          locationRef.current.pathname !== "/" &&
          hasNativeDeepLinkFallback(state),
      });

      if (action === "dismiss-overlay") {
        dismissTopNativeBackOverlay();
        return;
      }

      if (action !== "route-back" && action !== "deep-link-fallback") return;
      if (backInFlightRef.current) return;
      backInFlightRef.current = true;

      const continueBack = (allowed: boolean) => {
        if (!active || !allowed) {
          backInFlightRef.current = false;
          return;
        }
        if (action === "route-back") {
          navigateRef.current(-1);
        } else {
          navigateRef.current("/", { replace: true });
        }
        pendingBackTimerRef.current = window.setTimeout(() => {
          backInFlightRef.current = false;
          pendingBackTimerRef.current = null;
        }, 500);
      };

      try {
        const leaveCheck = canProceedWithNativeLeave();
        if (typeof leaveCheck === "boolean") {
          continueBack(leaveCheck);
        } else {
          void leaveCheck.then(continueBack, () => continueBack(false));
        }
      } catch {
        continueBack(false);
      }
    };

    void CapacitorApp.addListener("backButton", onBack)
      .then((registeredListener) => {
        if (!active) {
          void registeredListener.remove();
          return;
        }
        listener = registeredListener;
      })
      .catch(() => {
        // A missing native listener must not affect the web router.
      });

    return () => {
      active = false;
      if (listener) void listener.remove();
      if (pendingBackTimerRef.current !== null) {
        window.clearTimeout(pendingBackTimerRef.current);
        pendingBackTimerRef.current = null;
      }
    };
  }, []);

  return null;
}
