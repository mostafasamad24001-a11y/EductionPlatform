import { describe, it, expect } from "vitest";
import { composeCohortLabel, composeOfferingLabel, safeLabel } from "./participation-labels";

describe("participation-labels", () => {
  describe("composeCohortLabel", () => {
    const yearMap = new Map([["y1", "2025-2026"]]);
    const programMap = new Map([["p1", "Computer Science"]]);
    const levelMap = new Map([["l1", "Undergraduate"]]);

    it("returns cohort name alone when no maps have data", () => {
      const result = composeCohortLabel(
        { name: "CS-A", academicYearId: "y1", academicProgramId: null, academicLevelId: null },
        new Map(),
        new Map(),
        new Map(),
      );
      expect(result).toBe("CS-A");
    });

    it("appends year when available", () => {
      const result = composeCohortLabel(
        { name: "CS-A", academicYearId: "y1", academicProgramId: null, academicLevelId: null },
        yearMap,
        programMap,
        levelMap,
      );
      expect(result).toBe("CS-A — 2025-2026");
    });

    it("appends program / level when both present", () => {
      const result = composeCohortLabel(
        { name: "CS-A", academicYearId: "y1", academicProgramId: "p1", academicLevelId: "l1" },
        yearMap,
        programMap,
        levelMap,
      );
      expect(result).toBe("CS-A — 2025-2026 — Computer Science / Undergraduate");
    });

    it("appends program only when level is absent", () => {
      const result = composeCohortLabel(
        { name: "CS-A", academicYearId: "y1", academicProgramId: "p1", academicLevelId: null },
        yearMap,
        programMap,
        levelMap,
      );
      expect(result).toBe("CS-A — 2025-2026 — Computer Science");
    });

    it("never returns a raw UUID", () => {
      const result = composeCohortLabel(
        { name: "CS-A", academicYearId: "unknown", academicProgramId: "p1", academicLevelId: "l1" },
        yearMap,
        programMap,
        levelMap,
      );
      expect(result).not.toContain("unknown");
      expect(result).not.toContain("p1");
      expect(result).not.toContain("l1");
    });
  });

  describe("composeOfferingLabel", () => {
    const subjectMap = new Map([["s1", "Mathematics"]]);
    const termMap = new Map([["t1", "Fall 2025"]]);
    const cohortMap = new Map([["c1", "CS-A"]]);

    const makeOffering = (overrides: { subjectId?: string; academicTermId?: string; academicCohortId?: string } = {}) => ({
      id: "o1",
      subjectId: overrides.subjectId ?? "s1",
      academicTermId: overrides.academicTermId ?? "t1",
      academicCohortId: overrides.academicCohortId ?? "c1",
      status: "active" as const,
      createdAt: "2025-01-01T00:00:00Z",
      institutionId: "inst-1",
      updatedAt: "2025-01-01T00:00:00Z",
    });

    it("composes Subject — Term — Cohort", () => {
      const result = composeOfferingLabel(makeOffering(), subjectMap, termMap, cohortMap);
      expect(result).toBe("Mathematics — Fall 2025 — CS-A");
    });

    it("uses fallback for unknown subject", () => {
      const result = composeOfferingLabel(makeOffering({ subjectId: "unknown" }), subjectMap, termMap, cohortMap);
      expect(result).toBe("Unknown subject — Fall 2025 — CS-A");
    });

    it("never returns raw UUIDs", () => {
      const result = composeOfferingLabel(
        makeOffering({ subjectId: "unknown", academicTermId: "unknown2", academicCohortId: "unknown3" }),
        subjectMap,
        termMap,
        cohortMap,
      );
      expect(result).not.toContain("unknown");
    });
  });

  describe("safeLabel", () => {
    const map = new Map([["a", "Alice"]]);

    it("returns value when found", () => {
      expect(safeLabel(map, "a")).toBe("Alice");
    });

    it("returns default for missing key", () => {
      expect(safeLabel(map, "b")).toBe("—");
    });

    it("returns default for null id", () => {
      expect(safeLabel(map, null)).toBe("—");
    });

    it("returns default for undefined id", () => {
      expect(safeLabel(map, undefined)).toBe("—");
    });

    it("returns custom fallback", () => {
      expect(safeLabel(map, null, "N/A")).toBe("N/A");
    });
  });
});
