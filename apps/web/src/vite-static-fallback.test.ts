import { describe, expect, it } from "vitest";
import { shouldReturnStatic404 } from "../vite-static-fallback";

describe("Vite SPA fallback exclusions", () => {
  const noStaticFile = () => false;

  it.each([
    "/.well-known/apple-app-site-association",
    "/.well-known/assetlinks.json",
    "/manifest.webmanifest",
    "/service-worker.js",
    "/robots.txt",
    "/assets/missing.js",
  ])("returns 404 instead of the SPA for a missing static path: %s", (path) => {
    expect(shouldReturnStatic404(path, noStaticFile)).toBe(true);
  });

  it("serves real static or association files when present", () => {
    expect(
      shouldReturnStatic404(
        "/.well-known/apple-app-site-association",
        (path) => path === "/.well-known/apple-app-site-association",
      ),
    ).toBe(false);
    expect(
      shouldReturnStatic404("/assets/app.js", (path) => path === "/assets/app.js"),
    ).toBe(false);
  });

  it.each([
    "/reports/not-a-real-page",
    "/api/v1/health",
    "/@vite/client",
    "/src/main.tsx",
    "/node_modules/example/index.js",
    "/__vite_ping",
  ])("leaves app routes and Vite/API requests to their handlers: %s", (path) => {
    expect(shouldReturnStatic404(path, noStaticFile)).toBe(false);
  });
});
