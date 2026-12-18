import { describe, it, expect } from "vitest";
import { academicKeys } from "./academic-keys";

describe("academicKeys", () => {
  const INST = "11111111-1111-1111-1111-111111111111";
  const INST2 = "22222222-2222-2222-2222-222222222222";
  const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

  it("all is the academics root", () => {
    expect(academicKeys.all).toEqual(["academics"]);
  });

  it("every institution-scoped key includes institutionId as tenant dimension", () => {
    expect(academicKeys.years(INST)).toContain(INST);
    expect(academicKeys.year(INST, ID)).toContain(INST);
    expect(academicKeys.terms(INST)).toContain(INST);
    expect(academicKeys.term(INST, ID)).toContain(INST);
    expect(academicKeys.programs(INST)).toContain(INST);
    expect(academicKeys.program(INST, ID)).toContain(INST);
    expect(academicKeys.levels(INST)).toContain(INST);
    expect(academicKeys.level(INST, ID)).toContain(INST);
    expect(academicKeys.cohorts(INST)).toContain(INST);
    expect(academicKeys.cohort(INST, ID)).toContain(INST);
    expect(academicKeys.subjects(INST)).toContain(INST);
    expect(academicKeys.subject(INST, ID)).toContain(INST);
    expect(academicKeys.offerings(INST)).toContain(INST);
    expect(academicKeys.offering(INST, ID)).toContain(INST);
    expect(academicKeys.institution(INST)).toContain(INST);
    expect(academicKeys.rolloverHistory(INST)).toContain(INST);
  });

  it("institution switch produces a distinct academic key for every resource", () => {
    expect(academicKeys.years(INST)).not.toEqual(academicKeys.years(INST2));
    expect(academicKeys.terms(INST)).not.toEqual(academicKeys.terms(INST2));
    expect(academicKeys.programs(INST)).not.toEqual(academicKeys.programs(INST2));
    expect(academicKeys.levels(INST)).not.toEqual(academicKeys.levels(INST2));
    expect(academicKeys.cohorts(INST)).not.toEqual(academicKeys.cohorts(INST2));
    expect(academicKeys.subjects(INST)).not.toEqual(academicKeys.subjects(INST2));
    expect(academicKeys.offerings(INST)).not.toEqual(academicKeys.offerings(INST2));
    expect(academicKeys.rolloverHistory(INST)).not.toEqual(academicKeys.rolloverHistory(INST2));
  });

  it("filtered terms key differs from unfiltered terms key", () => {
    const unfiltered = academicKeys.terms(INST);
    const filtered = academicKeys.termsByYear(INST, ID);
    expect(filtered).not.toEqual(unfiltered);
    expect(filtered).toEqual([...unfiltered, "filtered", ID]);
  });

  it("filtered levels key differs from unfiltered levels key", () => {
    const unfiltered = academicKeys.levels(INST);
    const filtered = academicKeys.levelsByProgram(INST, ID);
    expect(filtered).not.toEqual(unfiltered);
    expect(filtered).toEqual([...unfiltered, "filtered", ID]);
  });

  it("detail keys are distinct from list keys for every resource", () => {
    expect(academicKeys.year(INST, ID)).not.toEqual(academicKeys.years(INST));
    expect(academicKeys.term(INST, ID)).not.toEqual(academicKeys.terms(INST));
    expect(academicKeys.term(INST, ID)).not.toEqual(academicKeys.termsByYear(INST, ID));
    expect(academicKeys.program(INST, ID)).not.toEqual(academicKeys.programs(INST));
    expect(academicKeys.level(INST, ID)).not.toEqual(academicKeys.levels(INST));
    expect(academicKeys.level(INST, ID)).not.toEqual(academicKeys.levelsByProgram(INST, ID));
    expect(academicKeys.cohort(INST, ID)).not.toEqual(academicKeys.cohorts(INST));
    expect(academicKeys.subject(INST, ID)).not.toEqual(academicKeys.subjects(INST));
    expect(academicKeys.offering(INST, ID)).not.toEqual(academicKeys.offerings(INST));
  });

  it("detail keys do not collide across resources sharing an id value", () => {
    expect(academicKeys.year(INST, ID)[2]).toBe("years");
    expect(academicKeys.term(INST, ID)[2]).toBe("terms");
    expect(academicKeys.program(INST, ID)[2]).toBe("programs");
    expect(academicKeys.level(INST, ID)[2]).toBe("levels");
    expect(academicKeys.cohort(INST, ID)[2]).toBe("cohorts");
    expect(academicKeys.subject(INST, ID)[2]).toBe("subjects");
    expect(academicKeys.offering(INST, ID)[2]).toBe("offerings");
  });
});
