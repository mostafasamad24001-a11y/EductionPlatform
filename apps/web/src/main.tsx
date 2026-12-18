import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";
import { AuthProvider } from "./lib/auth-adapter";
import { NativeLinkBridge } from "./lib/NativeLinkBridge";
import { NativeNavigationCoordinator } from "./lib/NativeNavigationCoordinator";
import { LocalizationProvider } from "./features/localization/localization-provider";
import { App } from "./app/App";
import { AppErrorBoundary } from "./app/error-boundaries";
import { ToastProvider } from "./app/toast-system";
import { queryClient } from "./lib/query-client";
import { installAppLifecycleAdapters } from "./lib/app-lifecycle";
import "./features/localization/i18n";
import "./styles/brand-fonts.css";
import "./styles/global.css";
import "./styles/batch2.css";
import "./styles/campus-media.css";
import "./styles/campus-identity.css";
import "./styles/batch3.css";
import "./styles/batch6.css";
import "./styles/batch10.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element #root not found in HTML");
}

installAppLifecycleAdapters();

/**
 * Application entry point.
 *
 * Provider hierarchy:
 * 1. StrictMode — development checks
 * 2. AppErrorBoundary — outermost safety net: catches route AND provider
 *    failures (router, query client, localization, auth) with a safe
 *    fallback that exposes no error details
 * 3. QueryClientProvider — TanStack Query
 * 4. LocalizationProvider — i18next runtime
 * 5. BrowserRouter — React Router
 * 6. AuthProvider — Supabase session state
 * 7. App — routing composition (lazy pages behind RouteBoundary)
 */
createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <LocalizationProvider>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <NativeLinkBridge />
                <NativeNavigationCoordinator />
                <App />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </LocalizationProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  </StrictMode>,
);
