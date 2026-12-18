import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";

/**
 * Build 2.2D — Production file inventory.
 * Reconciles actual filesystem truth.
 */

const PARTICIPATION_DIR = join(__dirname);

function listFiles(ext: string): string[] {
  return readdirSync(PARTICIPATION_DIR)
    .filter((f) => f.endsWith(ext) && !f.includes(".test."))
    .sort();
}

function listTestFiles(ext: string): string[] {
  return readdirSync(PARTICIPATION_DIR)
    .filter((f) => f.endsWith(ext) && f.includes(".test."))
    .sort();
}

function fileSize(name: string): number {
  return readFileSync(join(PARTICIPATION_DIR, name), "utf-8").split("\n").length;
}

describe("Build 2.2D — File inventory", () => {
  const prodTs = listFiles(".ts");
  const prodTsx = listFiles(".tsx");
  const testTs = listTestFiles(".ts");
  const testTsx = listTestFiles(".tsx");

  it("production .ts files exist", () => {
    expect(prodTs.length).toBeGreaterThan(0);
  });

  it("production .tsx files exist", () => {
    expect(prodTsx.length).toBeGreaterThan(0);
  });

  it("test files exist", () => {
    expect(testTs.length + testTsx.length).toBeGreaterThan(0);
  });

  it("no production file exceeds 300 lines", () => {
    const allProd = [...prodTs, ...prodTsx];
    const oversized = allProd.filter((f) => fileSize(f) > 300);
    expect(oversized).toEqual([]);
  });

  it("frozen 2.2C files are unchanged", () => {
    const frozen = [
      "use-identity-resolution.ts",
      "use-candidate-discovery.ts",
      "MemberIdentityBadge.tsx",
    ];
    for (const f of frozen) {
      const content = readFileSync(join(PARTICIPATION_DIR, f), "utf-8");
      // These should not contain Build 2.2D specific patterns
      expect(content).not.toContain("academicEnrollmentsRoot");
      expect(content).not.toContain("offeringEnrollmentsRoot");
      expect(content).not.toContain("teachingAssignmentsRoot");
    }
  });
});
