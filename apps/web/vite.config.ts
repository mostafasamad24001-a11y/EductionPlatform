import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { assertWebProductionBuildContract } from "./vite.production-config.js";
import { shouldReturnStatic404 } from "./vite-static-fallback.js";
import {
  buildWebDevelopmentContentSecurityPolicy,
  WEB_PRODUCTION_CONTENT_SECURITY_POLICY,
  buildWebProductionContentSecurityPolicy,
  buildWebSecurityHeaders,
} from "@education-template/shared";

const ENV_DIR = path.resolve(__dirname, "../..");
const WEB_PACKAGE = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf8"),
) as { version: string };

export default defineConfig(({ mode, command }) => {
  // Only explicitly public client values are read here. They are used to
  // build an exact CSP connect-src list; server-only keys are never loaded.
  process.env["VITE_APP_VERSION"] = WEB_PACKAGE.version;
  const publicEnv = loadEnv(mode, ENV_DIR, "VITE_");

  assertWebProductionBuildContract({
    command,
    mode,
    authMode: publicEnv["VITE_AUTH_MODE"],
    buildTarget: publicEnv["VITE_BUILD_TARGET"],
    apiBaseUrl: publicEnv["VITE_API_BASE_URL"],
    supabaseUrl: publicEnv["VITE_SUPABASE_URL"],
    supabaseAnonKey: publicEnv["VITE_SUPABASE_ANON_KEY"],
  });

  const productionCsp = buildWebProductionContentSecurityPolicy(
    publicEnv["VITE_API_BASE_URL"],
    publicEnv["VITE_SUPABASE_URL"],
  );

  return {
    plugins: [createStaticFallbackGuard(), react(), tailwindcss()],
    // Canonical local environment lives at the workspace root (.env).
    // Vite exposes only VITE_-prefixed keys from it; everything else in that
    // file (DATABASE_URL, TEST_DATABASE_URL, ...) stays server-side.
    envDir: ENV_DIR,
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      headers: getDevHeaders(),
      host: "0.0.0.0",
      port: Number(process.env.WEB_PORT ?? 5173),
      strictPort: true,
      allowedHosts: true,
      proxy: {
        "/api": {
          target: "http://127.0.0.1:3001",
          changeOrigin: true,
        },
      },
    },
    preview: {
      headers: getProductionHeaders(productionCsp),
    },
  };
});

function getDevHeaders(): Record<string, string> {
  const headers = buildWebSecurityHeaders(
    buildWebDevelopmentContentSecurityPolicy("http://localhost:3001"),
    false,
  );
  // Only the Replit development preview is embedded. Production stays locked down.
  if (process.env.REPLIT_DEV_DOMAIN) {
    delete headers["X-Frame-Options"];
    headers["Content-Security-Policy"] = headers["Content-Security-Policy"]!
      .replace("frame-ancestors 'none'", "frame-ancestors 'self' https://replit.com https://*.replit.com")
      .replace("ws://localhost:5173", `wss://${process.env.REPLIT_DEV_DOMAIN}`);
  }
  return headers;
}

function getProductionHeaders(csp: string): Record<string, string> {
  return buildWebSecurityHeaders(csp || WEB_PRODUCTION_CONTENT_SECURITY_POLICY, false);
}

function createStaticFallbackGuard(): Plugin {
  const guard: Connect.NextHandleFunction = (request, response, next) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(
        new URL(request.url ?? "/", "http://vite.local").pathname,
      );
    } catch {
      response.statusCode = 400;
      response.setHeader("Cache-Control", "no-store");
      response.end("Bad Request");
      return;
    }

    if (!shouldReturnStatic404(pathname, staticFileExists)) {
      next();
      return;
    }

    response.statusCode = 404;
    response.setHeader("Cache-Control", "no-store");
    response.end("Not Found");
  };

  return {
    name: "static-resource-fallback-guard",
    configureServer(server) {
      server.middlewares.use(guard);
    },
    configurePreviewServer(server) {
      server.middlewares.use(guard);
    },
  };
}

function staticFileExists(pathname: string): boolean {
  if (
    pathname === "/index.html" &&
    isFileWithinRoot(path.resolve(__dirname), pathname)
  ) {
    return true;
  }
  return (
    isFileWithinRoot(path.resolve(__dirname, "public"), pathname) ||
    isFileWithinRoot(path.resolve(__dirname, "dist"), pathname)
  );
}

function isFileWithinRoot(root: string, pathname: string): boolean {
  const candidate = path.resolve(root, `.${pathname}`);
  const rootPrefix = `${root}${path.sep}`;
  if (!candidate.startsWith(rootPrefix)) return false;
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}
