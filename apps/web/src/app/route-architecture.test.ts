import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Architecture checks for route-level code splitting and recovery.
 *
 * These are static source checks (no module graph crawling needed): they pin
 * the invariants that keep the bundle split working — a single lazy strategy,
 * a small justified eager allowlist, boundaries wired at the right places,
 * and one controlled reload path with a non-sensitive recovery marker.
 */

const appDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(appDir, "..");

function readApp(relativePath: string): string {
  return readFileSync(path.join(appDir, relativePath), "utf8");
}

function listSourceFiles(): string[] {
  return (readdirSync(srcDir, { recursive: true }) as string[])
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .filter((file) => !file.includes(".test."))
    .map((file) => path.join(srcDir, file));
}

/** Eager allowlist: every static feature import in App.tsx must be listed. */
const EAGER_ALLOWLIST: Record<string, readonly string[]> = {
  "@/features/auth/AuthGuard": ["AuthGuard", "PublicGuard"],
  "@/features/auth/LoginPage": ["LoginPage"],
  "@/features/password-recovery/RecoveryGuard": ["RecoveryGuard"],
  "@/features/authorization": ["PermissionGuard", "AccessDenied", "FeatureGuard"],
  "@/features/platform-authorization": ["PlatformAdminGuard"],
};

const appSource = readApp("App.tsx");
const routePagesSource = readApp("route-pages.ts");
const appShellSource = readApp("AppShell.tsx");
const mainSource = readApp("../main.tsx");
const boundariesSource = readApp("error-boundaries.tsx");

describe("Eager allowlist — App.tsx static feature imports", () => {
  it("imports no feature module statically outside the allowlist", () => {
    const namedImportPattern =
      /import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+"(@\/features\/[^"]+)"/gs;
    const singleImportPattern =
      /import\s+(\w+)\s+from\s+"(@\/features\/[^"]+)"/g;

    const found: Array<{ path: string; names: string[] }> = [];

    for (const match of appSource.matchAll(namedImportPattern)) {
      const names = (match[1] ?? "")
        .split(",")
        .map((name) => name.trim().replace(/^type\s+/, ""))
        .filter(Boolean);
      found.push({ path: match[2] ?? "", names });
    }
    for (const match of appSource.matchAll(singleImportPattern)) {
      found.push({ path: match[2] ?? "", names: [match[1] ?? ""] });
    }

    expect(found.length).toBeGreaterThan(0);

    for (const entry of found) {
      const allowed = EAGER_ALLOWLIST[entry.path];
      expect(
        allowed,
        `Static feature import "${entry.path}" is not in the eager allowlist`,
      ).toBeDefined();
      for (const name of entry.names) {
        expect(
          allowed,
          `"${name}" imported from "${entry.path}" is not allowlisted`,
        ).toContain(name);
      }
    }
  });

  it("keeps the eager allowlist small (guards, shell, login only)", () => {
    const paths = Object.keys(EAGER_ALLOWLIST);
    expect(paths.length).toBeLessThanOrEqual(6);
    const names = paths.flatMap((p) => [...(EAGER_ALLOWLIST[p] ?? [])]);
    expect(names.length).toBeLessThanOrEqual(8);
  });

  it("keeps route pages out of App.tsx's eager graph via route-pages", () => {
    expect(appSource).toContain('from "./route-pages"');
    expect(appSource).not.toMatch(/from\s+"@\/features\/academics"/);
    expect(appSource).not.toMatch(/from\s+"@\/features\/dashboard"/);
    expect(appSource).not.toMatch(/from\s+"@\/features\/assignments"/);
    expect(appSource).not.toMatch(/from\s+"@\/features\/platform-admin"/);
  });
});

describe("route-pages.ts — single lazy strategy", () => {
  // Whitespace-insensitive view: several bindings wrap across lines.
  const flattened = routePagesSource.replace(/\s+/g, " ");

  it("has no static feature imports (only dynamic import())", () => {
    expect(routePagesSource).not.toMatch(
      /import\s+(?:type\s+)?[^;]*?\s+from\s+"@\/features\//,
    );
  });

  it("binds every export through lazyRouteModule with matching export names", () => {
    const exportPattern = /export const (\w+) = (\w+)\(\s*"(\w+)"\s*,?\s*\);/g;
    const exports = [...flattened.matchAll(exportPattern)];

    expect(exports.length).toBeGreaterThanOrEqual(80);

    for (const match of exports) {
      const [, exported, factory, exportName] = match;
      expect(exported).toBe(exportName);
      expect(factory).toBeTruthy();
    }

    // Every "export const" declaration must be one of these bindings.
    const declarationCount = (flattened.match(/export const /g) ?? []).length;
    expect(declarationCount).toBe(exports.length);
  });

  it("defines every factory as a lazyRouteModule dynamic import of a feature module", () => {
    const factoryPattern =
      /const (\w+) = lazyRouteModule\(\(\) =>\s*import\("(@\/features\/[^"]+)"\),?\s*\);/g;
    const factories = [...flattened.matchAll(factoryPattern)];
    expect(factories.length).toBeGreaterThanOrEqual(15);

    for (const match of factories) {
      expect(match[2]).toMatch(/^@\/features\//);
    }

    // Every factory referenced by an export must be defined.
    const defined = new Set(factories.map((match) => match[1]));
    const used = [...flattened.matchAll(/export const \w+ = (\w+)\(/g)]
      .map((match) => match[1])
      .filter((factory): factory is string => factory !== undefined);
    expect(used.length).toBe(exportsCount(flattened));
    for (const factory of used) {
      expect(defined.has(factory)).toBe(true);
    }
  });

  it("loads every eager-allowlisted page module exactly where allowed", () => {
    // Login stays eager in App.tsx; recovery pages are lazy here.
    expect(routePagesSource).toContain('import("@/features/password-recovery")');
    expect(appSource).toContain('from "@/features/auth/LoginPage"');
  });
});

function exportsCount(flattenedSource: string): number {
  return [...flattenedSource.matchAll(/export const \w+ = \w+\(/g)].length;
}

describe("Boundary wiring", () => {
  it("App.tsx wraps every public route element in a RouteBoundary", () => {
    for (const routePath of [
      "/login",
      "/forgot-password",
      "/reset-password",
      "/activate",
    ]) {
      const start = appSource.indexOf(`path="${routePath}"`);
      expect(start, `route ${routePath} missing`).toBeGreaterThan(-1);
      const end = appSource.indexOf("</Route>", start);
      const block = appSource.slice(start, end);
      expect(block, `route ${routePath} is not wrapped in RouteBoundary`).toContain(
        "<RouteBoundary>",
      );
    }
  });

  it("AppShell wraps its <Outlet /> in RouteBoundary (shell stays mounted)", () => {
    expect(appShellSource).toContain("<RouteBoundary>");
    expect(appShellSource).toMatch(
      /<RouteBoundary>[\s\S]*?<Outlet \/>[\s\S]*?<\/RouteBoundary>/,
    );
  });

  it("main.tsx wraps the provider tree in AppErrorBoundary", () => {
    expect(mainSource).toContain("<AppErrorBoundary>");
    expect(mainSource.indexOf("<AppErrorBoundary>")).toBeLessThan(
      mainSource.indexOf("<QueryClientProvider"),
    );
  });

  it("resets the route boundary on navigation (keyed by pathname)", () => {
    expect(boundariesSource).toContain("key={location.pathname}");
  });
});

describe("Controlled reload and recovery marker", () => {
  it("calls window.location.reload only through reload.ts", () => {
    const offenders = listSourceFiles().filter((file) => {
      if (path.normalize(file) === path.normalize(path.join(appDir, "reload.ts"))) {
        return false;
      }
      return readFileSync(file, "utf8").includes("window.location.reload");
    });
    expect(offenders).toEqual([]);
  });

  it("reads and writes the chunk-recovery marker only in chunk-recovery.ts", () => {
    const users = listSourceFiles().filter((file) =>
      readFileSync(file, "utf8").includes("education-template:chunk-recovery"),
    );
    expect(users.map((file) => path.basename(file))).toEqual([
      "chunk-recovery.ts",
    ]);
  });

  it("uses React.lazy only in the route-lazy helper (no ad-hoc lazy loading)", () => {
    const users = listSourceFiles().filter((file) =>
      /(?<![A-Za-z])lazy\(/.test(readFileSync(file, "utf8")),
    );
    expect(users.map((file) => path.basename(file))).toEqual(["route-lazy.ts"]);
  });

  it("keeps the recovery marker free of auth data", () => {
    const keyMatch = routeKey();
    expect(keyMatch).toMatch(/^"education-template:chunk-recovery"$/);
    expect(keyMatch).not.toMatch(/token|refresh|csrf|password|session/i);
  });
});

function routeKey(): string {
  const source = readApp("chunk-recovery.ts");
  const match = source.match(
    /export const CHUNK_RECOVERY_KEY = ("[^"]+");/,
  );
  return match?.[1] ?? "";
}
