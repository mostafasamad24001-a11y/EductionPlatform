import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  NAVIGATION_DEFINITIONS,
  NAVIGATION_GROUP_LABELS,
} from "../../app/navigation-model";

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

describe("Build 2.2D — Navigation audit", () => {
  it("the canonical navigation model has exactly ONE participation destination", () => {
    const matches = NAVIGATION_DEFINITIONS.filter(
      (item) => item.id === "participation",
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]?.targets[0]?.to).toBe("/academic/participation");
  });

  it("Participation remains within the academic group", () => {
    const item = NAVIGATION_DEFINITIONS.find(
      (candidate) => candidate.id === "participation",
    );
    expect(item?.group).toBe("academic");
  });

  it("does not create a separate Participation navigation group", () => {
    expect(Object.keys(NAVIGATION_GROUP_LABELS)).not.toContain("participation");
  });
});

describe("Build 2.2D — Route audit", () => {
  const appTsx = src("../../app/App.tsx");

  it("has exactly 10 new participation route path strings", () => {
    const participationPaths = [
      '"participation"',
      '"participation/enrollments"',
      '"participation/enrollments/new"',
      '"participation/enrollments/:enrollmentId"',
      '"participation/offerings"',
      '"participation/offerings/new"',
      '"participation/offerings/:enrollmentId"',
      '"participation/assignments"',
      '"participation/assignments/new"',
      '"participation/assignments/:assignmentId"',
    ];
    for (const path of participationPaths) {
      expect(appTsx).toContain(path);
    }
  });

  it("does NOT use old route segments", () => {
    expect(appTsx).not.toContain('"offering-enrollments"');
    expect(appTsx).not.toContain('"teaching-assignments"');
  });

  it("participation routes are nested inside the academic Route block", () => {
    const academicOpen = appTsx.indexOf('path="academic"');
    const participationIndex = appTsx.indexOf("participation/enrollments");
    expect(participationIndex).toBeGreaterThan(academicOpen);
  });

  it("TA new route has PermissionGuard(academics.manage)", () => {
    const assignmentsNewIdx = appTsx.indexOf('"participation/assignments/new"');
    const surrounding = appTsx.substring(assignmentsNewIdx, assignmentsNewIdx + 300);
    expect(surrounding).toContain("academics.manage");
  });
});
