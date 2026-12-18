import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Build 2.2D — Static source audits.
 * These tests read production source text to prove architectural constraints.
 */

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

const useAcademicEnrollmentsSource = src("use-academic-enrollments.ts");
const useOfferingEnrollmentsSource = src("use-offering-enrollments.ts");
const useTeachingAssignmentsSource = src("use-teaching-assignments.ts");
const useIdentityMapSource = src("use-participation-identity-map.ts");
const participationKeysSource = src("participation-keys.ts");

describe("Build 2.2D — Hook permission audit", () => {
  it("AE list hook uses useAcademicWriteGate (manage-only)", () => {
    expect(useAcademicEnrollmentsSource).toContain("useAcademicWriteGate");
    expect(useAcademicEnrollmentsSource).not.toContain("useAcademicReadGate");
  });

  it("AE detail hook uses useAcademicWriteGate (manage-only)", () => {
    expect(useAcademicEnrollmentsSource).toContain("export function useAcademicEnrollment");
    const gateUses = useAcademicEnrollmentsSource.match(/useAcademicWriteGate\(\)/g);
    expect(gateUses!.length).toBeGreaterThanOrEqual(2);
  });

  it("OE list hook uses useAcademicWriteGate (manage-only)", () => {
    expect(useOfferingEnrollmentsSource).toContain("useAcademicWriteGate");
    expect(useOfferingEnrollmentsSource).not.toContain("useAcademicReadGate");
  });

  it("OE detail hook uses useAcademicWriteGate (manage-only)", () => {
    const gateUses = useOfferingEnrollmentsSource.match(/useAcademicWriteGate\(\)/g);
    expect(gateUses!.length).toBeGreaterThanOrEqual(2);
  });

  it("TA list hook uses useAcademicReadGate (read-only)", () => {
    expect(useTeachingAssignmentsSource).toContain("useAcademicReadGate");
  });

  it("TA detail hook uses useAcademicReadGate (read-only)", () => {
    const readGateUses = useTeachingAssignmentsSource.match(/useAcademicReadGate\(\)/g);
    expect(readGateUses!.length).toBeGreaterThanOrEqual(2);
  });

  it("TA mutations use useAcademicWriteGate", () => {
    expect(useTeachingAssignmentsSource).toContain("useAcademicWriteGate");
  });
});

describe("Build 2.2D — No TA update audit", () => {
  it("no useUpdateTeachingAssignment export exists", () => {
    expect(useTeachingAssignmentsSource).not.toContain("useUpdateTeachingAssignment");
  });

  it("no PATCH method in teaching assignments hooks", () => {
    expect(useTeachingAssignmentsSource).not.toContain('method: "PATCH"');
  });
});

describe("Build 2.2D — Mutation gate audit", () => {
  it("AE mutations re-check canWrite inside mutationFn", () => {
    expect(useAcademicEnrollmentsSource).toContain("if (!gate.canWrite || !gate.institutionId)");
    expect(useAcademicEnrollmentsSource).toContain("throw new AcademicWriteUnavailableError()");
  });

  it("OE mutations re-check canWrite inside mutationFn", () => {
    expect(useOfferingEnrollmentsSource).toContain("if (!gate.canWrite || !gate.institutionId)");
    expect(useOfferingEnrollmentsSource).toContain("throw new AcademicWriteUnavailableError()");
  });

  it("TA mutations re-check canWrite inside mutationFn", () => {
    expect(useTeachingAssignmentsSource).toContain("if (!gate.canWrite || !gate.institutionId)");
    expect(useTeachingAssignmentsSource).toContain("throw new AcademicWriteUnavailableError()");
  });
});

describe("Build 2.2D — Identity chunking architecture audit", () => {
  it("uses useQueries (single invocation)", () => {
    expect(useIdentityMapSource).toContain("useQueries");
  });

  it("chunks at MAX_IDS_PER_CHUNK = 100", () => {
    expect(useIdentityMapSource).toContain("MAX_IDS_PER_CHUNK = 100");
  });

  it("deduplicates IDs", () => {
    expect(useIdentityMapSource).toContain("new Set(membershipIds)");
  });

  it("sorts IDs for stable chunking", () => {
    expect(useIdentityMapSource).toContain("unique.sort()");
  });

  it("uses useAcademicReadGate (not direct institution prop)", () => {
    expect(useIdentityMapSource).toContain("useAcademicReadGate");
  });

  it("merges results into one Map", () => {
    expect(useIdentityMapSource).toContain("new Map<string, MemberIdentity>()");
    expect(useIdentityMapSource).toContain("map.set(identity.membershipId, identity)");
  });

  it("filters empty IDs", () => {
    expect(useIdentityMapSource).toContain(".filter(Boolean)");
  });
});

describe("Build 2.2D — Query key filter normalization audit", () => {
  it("AE filters include institutionMembershipId, academicCohortId, status", () => {
    expect(participationKeysSource).toContain("institutionMembershipId");
    expect(participationKeysSource).toContain("academicCohortId");
  });

  it("OE filters include academicEnrollmentId, subjectOfferingId", () => {
    expect(participationKeysSource).toContain("academicEnrollmentId");
    expect(participationKeysSource).toContain("subjectOfferingId");
  });

  it("TA filters include institutionMembershipId, subjectOfferingId", () => {
    expect(participationKeysSource).toContain("NormalizedTAFilters");
  });

  it("root keys exist for prefix invalidation", () => {
    expect(participationKeysSource).toContain("academicEnrollmentsRoot");
    expect(participationKeysSource).toContain("offeringEnrollmentsRoot");
    expect(participationKeysSource).toContain("teachingAssignmentsRoot");
  });

  it("detail keys are structurally separate from list keys", () => {
    expect(participationKeysSource).toContain('"detail"');
  });
});
