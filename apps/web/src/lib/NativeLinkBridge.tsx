import { useEffect, useRef } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import type { PluginListenerHandle } from "@capacitor/core";
import { Capacitor } from "@capacitor/core";
import { useNavigate } from "react-router";
import { useAuth } from "./auth-adapter";
import { canProceedWithNativeLeave } from "./native-navigation-state";
import { normalizeInternalReturnPath, parseNativeResourceLink } from "./native-links";

/**
 * One app-level listener for native resource links. Navigation is handed back
 * to React Router so the regular auth, tenant, permission, and API checks run.
 */
export function NativeLinkBridge(): null {
  const navigate = useNavigate();
  const { isAuthenticated, isInitializing, supabaseUser } = useAuth();
  const identity = supabaseUser?.id ?? null;
  const navigateRef = useRef(navigate);
  const authRef = useRef({ isAuthenticated, isInitializing, identity });
  const pendingPathRef = useRef<{
    path: string;
    hasFallback: boolean;
  } | null>(null);
  const recentUrlRef = useRef(new Map<string, number>());
  const queuedUrlRef = useRef<string[]>([]);
  const launchUrlResolvedRef = useRef(false);

  navigateRef.current = navigate;
  authRef.current = { isAuthenticated, isInitializing, identity };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let listener: PluginListenerHandle | undefined;

    const routePath = (path: string, hasFallback: boolean) => {
      const auth = authRef.current;
      if (auth.isInitializing) {
        pendingPathRef.current = { path, hasFallback };
        return;
      }

      pendingPathRef.current = null;
      if (!auth.isAuthenticated) {
        navigateRef.current("/login", {
          replace: true,
          state: {
            from: { pathname: path },
            nativeDeepLinkFallback: true,
          },
        });
        return;
      }

      const originatingIdentity = auth.identity;
      const navigateToResource = () => {
        const latestAuth = authRef.current;
        if (latestAuth.isInitializing) {
          pendingPathRef.current = { path, hasFallback };
          return;
        }
        if (
          !latestAuth.isAuthenticated ||
          latestAuth.identity !== originatingIdentity
        ) return;
        navigateRef.current(path, {
          replace: hasFallback,
          state: hasFallback ? { nativeDeepLinkFallback: true } : undefined,
        });
      };

      const leaveCheck = canProceedWithNativeLeave();
      if (typeof leaveCheck === "boolean") {
        if (active && leaveCheck) navigateToResource();
      } else {
        void leaveCheck.then((allowed) => {
          if (active && allowed) navigateToResource();
        }, () => undefined);
      }
    };

    const receiveUrl = (url: string, isColdStart: boolean) => {
      const now = Date.now();
      const previousAt = recentUrlRef.current.get(url);
      if (previousAt !== undefined && now - previousAt < 2_000) return;
      recentUrlRef.current.set(url, now);
      for (const [recentUrl, at] of recentUrlRef.current) {
        if (now - at >= 2_000) recentUrlRef.current.delete(recentUrl);
      }

      const path = parseNativeResourceLink(url);
      if (path) routePath(path, isColdStart);
    };

    const receiveWarmUrl = (url: string) => {
      if (!launchUrlResolvedRef.current) {
        queuedUrlRef.current.push(url);
        return;
      }
      receiveUrl(url, false);
    };

    void CapacitorApp.addListener("appUrlOpen", ({ url }) => {
      if (active) receiveWarmUrl(url);
    })
      .then((registeredListener) => {
        if (!active) {
          void registeredListener.remove();
          return;
        }
        listener = registeredListener;
      })
      .catch(() => {
        if (active) {
          console.error("Native deep-link listener could not be started.");
        }
      });

    // getLaunchUrl covers cold start; appUrlOpen covers warm delivery. Duplicate
    // delivery is ignored by receiveUrl's short-lived URL guard.
    void CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (!active) return;
        if (launch?.url) receiveUrl(launch.url, true);
        launchUrlResolvedRef.current = true;
        const queuedUrls = queuedUrlRef.current;
        queuedUrlRef.current = [];
        for (const url of queuedUrls) receiveUrl(url, false);
      })
      .catch(() => {
        if (active) {
          console.error("Native launch URL could not be read.");
          launchUrlResolvedRef.current = true;
          const queuedUrls = queuedUrlRef.current;
          queuedUrlRef.current = [];
          for (const url of queuedUrls) receiveUrl(url, false);
        }
      });

    return () => {
      active = false;
      if (listener) void listener.remove();
    };
  }, []);

  useEffect(() => {
    if (isInitializing) return;
    const pending = pendingPathRef.current;
    if (!pending) return;
    const pendingIdentity = identity;
    routePendingPath(
      pending.path,
      isAuthenticated,
      pending.hasFallback,
      navigateRef.current,
      () => canProceedWithNativeLeave(),
      () => {
        const latestAuth = authRef.current;
        return (
          !latestAuth.isInitializing &&
          latestAuth.isAuthenticated &&
          latestAuth.identity === pendingIdentity
        );
      },
    );
    pendingPathRef.current = null;
  }, [isAuthenticated, isInitializing]);

  return null;
}

function routePendingPath(
  path: string,
  isAuthenticated: boolean,
  hasFallback: boolean,
  navigate: ReturnType<typeof useNavigate>,
  checkLeave: () => boolean | Promise<boolean>,
  isCurrentIdentity: () => boolean,
): void {
  const safePath = normalizeInternalReturnPath(path);
  if (!safePath) return;
  if (!isAuthenticated) {
    navigate("/login", {
      replace: true,
      state: {
        from: { pathname: safePath },
        nativeDeepLinkFallback: true,
      },
    });
    return;
  }
  const continueNavigation = () => {
    if (!isCurrentIdentity()) return;
    navigate(safePath, {
      replace: hasFallback,
      state: hasFallback ? { nativeDeepLinkFallback: true } : undefined,
    });
  };
  const leaveCheck = checkLeave();
  if (typeof leaveCheck === "boolean") {
    if (leaveCheck) continueNavigation();
  } else {
    void leaveCheck.then((allowed) => {
      if (allowed) continueNavigation();
    }, () => undefined);
  }
}
