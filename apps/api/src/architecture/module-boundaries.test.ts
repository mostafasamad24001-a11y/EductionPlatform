import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const API_ROOT = resolve(__dirname, "../..");
const SHARED_ROOT = resolve(API_ROOT, "../../packages/shared");
const DATABASE_ROOT = resolve(API_ROOT, "../../packages/database");

/**
 * Architecture boundary enforcement tests.
 *
 * These tests statically analyze imports to enforce the modular monolith architecture:
 * - packages/shared must not import from apps/api
 * - packages/database must not import from apps/api
 * - Repository layer must not depend on routes or Fastify
 * - Service layer must not depend on Fastify
 * - Modules must not reach into another module's internal files (repository, private helpers)
 * - Cross-module imports must go through deliberate public contracts (e.g., audit-logs/index.ts)
 * - No circular dependencies between modules
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getSourceFiles(root: string): string[] {
  const files: string[] = [];
  function walk(dir: string): void {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        if (entry !== "node_modules" && entry !== "dist") {
          walk(full);
        }
      } else if (extname(full) === ".ts") {
        const rel = full.slice(root.length + 1);
        if (!rel.endsWith(".test.ts") && !rel.endsWith(".test.tsx")) {
          files.push(rel);
        }
      }
    }
  }
  walk(root);
  return files;
}

function readSource(file: string, root: string): string {
  return readFileSync(resolve(root, file), "utf8");
}

function extractImports(content: string): string[] {
  const imports: string[] = [];
  const importRegex = /import\s+(?:[^"']*\s+from\s+)?["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(content)) !== null) {
    const captured = match[1];
    if (captured !== undefined) imports.push(captured);
  }
  return imports;
}

function isRelativeImport(imp: string): boolean {
  return imp.startsWith(".") || imp.startsWith("/");
}

function resolveModuleFromImport(importerPath: string, imp: string, root: string): string | null {
  if (!isRelativeImport(imp)) return null;
  const importerDir = dirname(resolve(root, importerPath));
  const resolved = resolve(importerDir, imp);
  const rel = resolved.startsWith(root + "/") ? resolved.slice(root.length + 1) : resolved;
  return rel;
}

// ---------------------------------------------------------------------------
// Module boundary detection
// ---------------------------------------------------------------------------

function getModuleName(filePath: string): string | null {
  const match = filePath.match(/^modules\/([^/]+)\//);
  return match && match[1] !== undefined ? match[1] : null;
}

function isTestFile(filePath: string): boolean {
  return filePath.endsWith(".test.ts") || filePath.endsWith(".test.tsx");
}

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const apiFiles = getSourceFiles(API_ROOT);
const sharedFiles = getSourceFiles(SHARED_ROOT);
const databaseFiles = getSourceFiles(DATABASE_ROOT);

const apiImports = new Map<string, string[]>();
const sharedImports = new Map<string, string[]>();
const databaseImports = new Map<string, string[]>();

for (const f of apiFiles) {
  apiImports.set(f, extractImports(readSource(f, API_ROOT)));
}
for (const f of sharedFiles) {
  sharedImports.set(f, extractImports(readSource(f, SHARED_ROOT)));
}
for (const f of databaseFiles) {
  databaseImports.set(f, extractImports(readSource(f, DATABASE_ROOT)));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Architecture: packages/shared must not import from apps/api", () => {
  for (const [file, imports] of sharedImports) {
    it(`${file}`, () => {
      for (const imp of imports) {
        if (imp.startsWith("@education-template/api") || imp.includes("/apps/api/")) {
          throw new Error(`${file} imports from apps/api: ${imp}`);
        }
      }
    });
  }
});

describe("Architecture: packages/database must not import from apps/api", () => {
  for (const [file, imports] of databaseImports) {
    it(`${file}`, () => {
      for (const imp of imports) {
        if (imp.startsWith("@education-template/api") || imp.includes("/apps/api/")) {
          throw new Error(`${file} imports from apps/api: ${imp}`);
        }
      }
    });
  }
});

describe("Architecture: repositories must not import Fastify or routes", () => {
  const repoFiles = apiFiles.filter((f) => f.endsWith(".repository.ts"));
  for (const f of repoFiles) {
    it(`${f}`, () => {
      const imports = apiImports.get(f) ?? [];
      for (const imp of imports) {
        if (imp.includes("fastify") || imp.includes(".routes.")) {
          throw new Error(`${f} imports forbidden dependency: ${imp}`);
        }
      }
    });
  }
});

describe("Architecture: services must not import Fastify", () => {
  const serviceFiles = apiFiles.filter(
    (f) =>
      f.endsWith(".service.ts") ||
      f.endsWith(".service.test.ts") ||
      f.endsWith(".service.integration.test.ts")
  );
  for (const f of serviceFiles) {
    it(`${f}`, () => {
      const imports = apiImports.get(f) ?? [];
      for (const imp of imports) {
        if (imp.includes("fastify")) {
          throw new Error(`${f} imports Fastify: ${imp}`);
        }
      }
    });
  }
});

describe("Architecture: cross-module repository reach-through forbidden", () => {
  const moduleFiles = apiFiles.filter((f) => f.startsWith("modules/") && !isTestFile(f));
  let hasTests = false;
  for (const f of moduleFiles) {
    const module = getModuleName(f);
    if (!module) continue;
    const imports = apiImports.get(f) ?? [];
    for (const imp of imports) {
      if (!isRelativeImport(imp)) continue;
      const targetFile = resolveModuleFromImport(f, imp, API_ROOT);
      if (!targetFile) continue;
      const targetModule = getModuleName(targetFile);
      if (!targetModule || targetModule === module) continue;
      // Cross-module allowed: audit-logs via index.ts
      if (targetModule === "audit-logs" && imp.includes("/audit-logs/index.js")) continue;
      // Cross-module import of another module's repository or internal files
      if (targetFile.includes(".repository.") || targetFile.includes(".routes.")) {
        hasTests = true;
        it(`${f} must not reach into ${targetModule} internals`, () => {
          throw new Error(`${f} reaches into ${targetModule} internals: ${imp}`);
        });
      }
    }
  }
  if (!hasTests) {
    it("no cross-module repository reach-through found", () => {
      expect(true).toBe(true);
    });
  }
});

describe("Architecture: audit-logs cross-module imports must use public index.ts", () => {
  const moduleFiles = apiFiles.filter((f) => f.startsWith("modules/") && !isTestFile(f));
  let hasTests = false;
  for (const f of moduleFiles) {
    const module = getModuleName(f);
    if (!module || module === "audit-logs") continue;
    const imports = apiImports.get(f) ?? [];
    for (const imp of imports) {
      if (!isRelativeImport(imp)) continue;
      if (imp.includes("/audit-logs/") && !imp.includes("/audit-logs/index.js")) {
        hasTests = true;
        it(`${f} must use audit-logs/index.ts public entrypoint`, () => {
          throw new Error(`${f} imports audit-logs internal file instead of index.ts: ${imp}`);
        });
      }
    }
  }
  if (!hasTests) {
    it("all cross-module audit-logs imports use public index.ts", () => {
      expect(true).toBe(true);
    });
  }
});

describe("Architecture: no circular dependencies between modules", () => {
  // Build module-level import graph
  const moduleGraph = new Map<string, Set<string>>();
  const moduleFiles = apiFiles.filter((f) => f.startsWith("modules/") && !isTestFile(f));

  for (const f of moduleFiles) {
    const module = getModuleName(f);
    if (!module) continue;
    const imports = apiImports.get(f) ?? [];
    if (!moduleGraph.has(module)) moduleGraph.set(module, new Set());
    for (const imp of imports) {
      if (!isRelativeImport(imp)) continue;
      const targetFile = resolveModuleFromImport(f, imp, API_ROOT);
      if (!targetFile) continue;
      const targetModule = getModuleName(targetFile);
      if (targetModule && targetModule !== module) {
        moduleGraph.get(module)!.add(targetModule);
      }
    }
  }

  // Detect cycles using DFS
  function hasCycle(graph: Map<string, Set<string>>): string[] | null {
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const path: string[] = [];

    function dfs(node: string): string[] | null {
      visited.add(node);
      recStack.add(node);
      path.push(node);

      for (const neighbor of graph.get(node) ?? []) {
        if (!visited.has(neighbor)) {
          const cycle = dfs(neighbor);
          if (cycle) return cycle;
        } else if (recStack.has(neighbor)) {
          const idx = path.indexOf(neighbor);
          return [...path.slice(idx), neighbor];
        }
      }

      recStack.delete(node);
      path.pop();
      return null;
    }

    for (const node of graph.keys()) {
      if (!visited.has(node)) {
        const cycle = dfs(node);
        if (cycle) return cycle;
      }
    }
    return null;
  }

  it("module import graph has no cycles", () => {
    const cycle = hasCycle(moduleGraph);
    if (cycle) {
      throw new Error(`Circular dependency detected: ${cycle.join(" -> ")}`);
    }
  });
});

describe("Architecture: no string or plain object throwing", () => {
  const sourceFiles = apiFiles.filter((f) => !isTestFile(f));
  for (const f of sourceFiles) {
    it(`${f}`, () => {
      const content = readSource(f, API_ROOT);
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]?.trim() ?? "";
        if (/^throw\s+["'`]/.test(line)) {
          throw new Error(`${f}:${i + 1} throws a string literal: ${line}`);
        }
        if (/^throw\s+\{/.test(line)) {
          throw new Error(`${f}:${i + 1} throws a plain object: ${line}`);
        }
      }
    });
  }
});

describe("Architecture: no legacy error helpers", () => {
  const legacyHelpers = [
    "httpError",
    "createError",
    "throwApiError",
    "respondError",
    "errorResponse",
    "sendError",
    "handleError",
  ];
  const sourceFiles = apiFiles.filter((f) => !isTestFile(f));
  for (const f of sourceFiles) {
    it(`${f}`, () => {
      const content = readSource(f, API_ROOT);
      for (const helper of legacyHelpers) {
        const regex = new RegExp(`\\b${helper}\\s*\\(`);
        if (regex.test(content)) {
          throw new Error(`${f} uses legacy error helper: ${helper}`);
        }
      }
    });
  }
});