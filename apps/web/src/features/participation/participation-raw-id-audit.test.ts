import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

describe("Build 2.2D — Raw UUID display audit", () => {
  const allSources = [
    src("AcademicEnrollmentsPage.tsx"),
    src("AcademicEnrollmentDetailPage.tsx"),
    src("OfferingEnrollmentsPage.tsx"),
    src("OfferingEnrollmentDetailPage.tsx"),
    src("TeachingAssignmentsPage.tsx"),
    src("TeachingAssignmentDetailPage.tsx"),
    src("ParticipationOverviewPage.tsx"),
  ];

  it("no page directly renders membershipId in JSX text", () => {
    for (const s of allSources) {
      expect(s).not.toContain(".institutionMembershipId}");
    }
  });

  it("AE list uses identity Map for student names", () => {
    expect(allSources[0]).toContain("identities.get(enrollment.institutionMembershipId)");
  });

  it("OE list uses identity Map for student names", () => {
    expect(allSources[2]).toContain("identities.get(enrollment.institutionMembershipId)");
  });

  it("TA list uses identity Map for teacher names", () => {
    expect(allSources[4]).toContain("identities.get(assignment.institutionMembershipId)");
  });

  it("overview page uses PermissionGuard to hide AE/OE from read-only", () => {
    expect(allSources[6]).toContain('permission="academics.manage"');
  });

  it("overview TA card uses academics.read (visible to read-only)", () => {
    expect(allSources[6]).toContain('permission="academics.read"');
  });
});
