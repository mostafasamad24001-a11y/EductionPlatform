import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname);

/**
 * No-academics acceptance (Build 3.0C §74): a caller holding
 * timetable.read + timetable.manage but WITHOUT academics.read/manage must be
 * able to do everything in timetable management — with ZERO use of the
 * academics read endpoints (subject-offerings academic read, memberships/
 * resolve, memberships/candidates) to drive the management surface.
 *
 * This is a source-level audit of the timetable WRITE/DISCOVERY surface: every
 * request issued by the management layer must target the scheduled-sessions
 * discovery/mutation endpoints only.
 */
describe("Build 3.0C — Timetable management has zero academics coupling", () => {
  const managementFiles = [
    "use-scheduled-session-mutations.ts",
    "use-timetable-discovery.ts",
    "ScheduledSessionForm.tsx",
    "ScheduledSessionFormDrawer.tsx",
    "OfferingSelector.tsx",
    "TeacherMultiSelect.tsx",
    "SessionActionConfirmDialog.tsx",
    "ScheduledSessionDetailDrawer.tsx",
  ];
  const files = managementFiles.map((name) => ({
    name,
    src: readFileSync(join(DIR, name), "utf-8"),
  }));

  it("never calls the academics subject-offerings read endpoint", () => {
    for (const { name, src } of files) {
      expect(src, `academics endpoint leak in ${name}`).not.toMatch(
        /\/academic/,
      );
    }
  });

  it("never calls memberships/resolve or memberships/candidates", () => {
    for (const { name, src } of files) {
      expect(src, `memberships leak in ${name}`).not.toMatch(
        /memberships\/(resolve|candidates)/,
      );
    }
  });

  it("only requests the scheduled-sessions discovery + mutation endpoints", () => {
    for (const { name, src } of files) {
      const paths = src.match(/["'`]\/scheduled-sessions[^"'`]*["'`]/g) ?? [];
      for (const literal of paths) {
        const p = literal.slice(1, -1);
        const valid =
          p === "/scheduled-sessions" ||
          p.startsWith("/scheduled-sessions/");
        expect(
          valid,
          `non-schedule request path in ${name}: ${p}`,
        ).toBe(true);
      }
    }
  });

  it("discovery requires the manage gate (no permission bypass via academics.read)", () => {
    const discoverHooks = files.find((f) => f.name === "use-timetable-discovery.ts");
    expect(discoverHooks?.src).toContain("manage");
    expect(discoverHooks?.src).not.toContain("academics");
  });
});
