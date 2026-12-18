/**
 * Canonical form layer - no polling (Phase 2, Prompt 9, item 100).
 *
 * The shared form toolkit (fields, alerts, dirty guard, canonical submit,
 * server-error mapping) must stay purely reactive: no timers, no refetch
 * loops, no background submission. Anything that needs to run on an interval
 * belongs in the feature hook that owns the resource, so a form can never
 * keep a request alive after the user navigates away.
 *
 * This test is a static inventory guard: it fails if a poller is ever added
 * to the form layer.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const FORMS_DIR = [
  resolve(process.cwd(), "src/lib/forms"),
  resolve(process.cwd(), "apps/web/src/lib/forms"),
].find((candidate) => {
  try {
    return statSync(candidate).isDirectory();
  } catch {
    return false;
  }
});

if (!FORMS_DIR) {
  throw new Error("could not locate apps/web/src/lib/forms from the test root");
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((entry) => /\.(ts|tsx)$/.test(entry) && !/\.test\./.test(entry))
    .map((entry) => resolve(dir, entry));
}

const POLLER_PATTERNS: Array<[label: string, pattern: RegExp]> = [
  ["setInterval", /\bsetInterval\s*\(/],
  ["setTimeout", /\bsetTimeout\s*\(/],
  ["react-query refetchInterval", /\brefetchInterval\b/],
  ["requestAnimationFrame", /\brequestAnimationFrame\s*\(/],
  ["manual retry loop", /\bwhile\s*\(/],
];

describe("canonical form layer - inventory", () => {
  const files = sourceFiles(FORMS_DIR);

  it("finds the form toolkit sources", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("contains no polling or deferred-execution mechanism", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const [label, pattern] of POLLER_PATTERNS) {
        expect(
          pattern.test(source),
          `${label} found in ${file.replace(FORMS_DIR, "forms")}`,
        ).toBe(false);
      }
    }
  });
});
