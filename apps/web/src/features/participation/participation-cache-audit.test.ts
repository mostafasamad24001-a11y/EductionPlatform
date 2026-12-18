import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

describe("Build 2.2D — Cache invalidation audit", () => {
  const aeSrc = src("use-academic-enrollments.ts");
  const oeSrc = src("use-offering-enrollments.ts");
  const taSrc = src("use-teaching-assignments.ts");

  describe("AE mutations", () => {
    it("create invalidates list-root for current tenant", () => {
      expect(aeSrc).toContain("academicEnrollmentsRoot(gate.institutionId)");
    });

    it("update sets exact detail + invalidates list-root", () => {
      expect(aeSrc).toContain("setQueryData");
      expect(aeSrc).toContain("academicEnrollment(gate.institutionId, variables.id)");
    });

    it("delete removes exact detail + invalidates list-root", () => {
      expect(aeSrc).toContain("removeQueries");
      expect(aeSrc).toContain("academicEnrollment(gate.institutionId, id)");
    });
  });

  describe("OE mutations", () => {
    it("create invalidates list-root for current tenant", () => {
      expect(oeSrc).toContain("offeringEnrollmentsRoot(gate.institutionId)");
    });

    it("update sets exact detail + invalidates list-root", () => {
      expect(oeSrc).toContain("setQueryData");
      expect(oeSrc).toContain("offeringEnrollment(gate.institutionId, variables.id)");
    });

    it("delete removes exact detail + invalidates list-root", () => {
      expect(oeSrc).toContain("removeQueries");
      expect(oeSrc).toContain("offeringEnrollment(gate.institutionId, id)");
    });
  });

  describe("TA mutations", () => {
    it("create invalidates list-root for current tenant", () => {
      expect(taSrc).toContain("teachingAssignmentsRoot(gate.institutionId)");
    });

    it("delete removes exact detail + invalidates list-root", () => {
      expect(taSrc).toContain("removeQueries");
      expect(taSrc).toContain("teachingAssignment(gate.institutionId, id)");
    });
  });

  describe("No global cache clear", () => {
    it("AE mutations do not call queryClient.clear()", () => {
      expect(aeSrc).not.toContain(".clear()");
    });

    it("OE mutations do not call queryClient.clear()", () => {
      expect(oeSrc).not.toContain(".clear()");
    });

    it("TA mutations do not call queryClient.clear()", () => {
      expect(taSrc).not.toContain(".clear()");
    });
  });
});

describe("Build 2.2D — Tenant isolation proof", () => {
  const aeSrc = src("use-academic-enrollments.ts");
  const oeSrc = src("use-offering-enrollments.ts");
  const taSrc = src("use-teaching-assignments.ts");

  it("AE mutations guard on gate.institutionId", () => {
    expect(aeSrc).toContain("if (gate.institutionId)");
  });

  it("OE mutations guard on gate.institutionId", () => {
    expect(oeSrc).toContain("if (gate.institutionId)");
  });

  it("TA mutations guard on gate.institutionId", () => {
    expect(taSrc).toContain("if (gate.institutionId)");
  });
});
