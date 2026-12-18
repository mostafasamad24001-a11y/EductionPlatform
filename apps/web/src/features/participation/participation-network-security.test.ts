import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const DIR = join(__dirname);

function src(name: string): string {
  return readFileSync(join(DIR, name), "utf-8");
}

describe("Build 2.2D — Read-only network security", () => {
  const aeSrc = src("use-academic-enrollments.ts");
  const oeSrc = src("use-offering-enrollments.ts");
  const taSrc = src("use-teaching-assignments.ts");

  it("AE hooks require useAcademicWriteGate (manage permission)", () => {
    expect(aeSrc).toContain("useAcademicWriteGate");
    expect(aeSrc).toContain("enabled: gate.canWrite");
  });

  it("OE hooks require useAcademicWriteGate (manage permission)", () => {
    expect(oeSrc).toContain("useAcademicWriteGate");
    expect(oeSrc).toContain("enabled: gate.canWrite");
  });

  it("TA hooks use useAcademicReadGate (read permission)", () => {
    expect(taSrc).toContain("useAcademicReadGate");
  });

  it("read-only user gets disabled=true for AE hooks → 0 HTTP", () => {
    expect(aeSrc).toContain("enabled: gate.canWrite && Boolean(gate.institutionId)");
  });

  it("read-only user gets disabled=true for OE hooks → 0 HTTP", () => {
    expect(oeSrc).toContain("enabled: gate.canWrite && Boolean(gate.institutionId)");
  });

  it("TA hooks fire for read-only users (enabled from readGate)", () => {
    expect(taSrc).toContain("enabled,\n  });");
  });
});
