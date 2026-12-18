import { describe, expect, it } from "vitest";
import { formatInstitutionDateTime, resolveInstitutionLocalDateTime } from "./assignment-time";

describe("institution-local assignment deadlines", () => {
  it("resolves UTC and Baghdad independently of browser timezone", () => {
    expect(resolveInstitutionLocalDateTime("2026-09-01", "10:30", "UTC")).toBe("2026-09-01T10:30:00.000Z");
    expect(resolveInstitutionLocalDateTime("2026-09-01", "10:30", "Asia/Baghdad")).toBe("2026-09-01T07:30:00.000Z");
  });
  it("rejects New York DST gaps and folds", () => {
    expect(() => resolveInstitutionLocalDateTime("2026-03-08", "02:30", "America/New_York")).toThrow(/does not exist/);
    expect(() => resolveInstitutionLocalDateTime("2026-11-01", "01:30", "America/New_York")).toThrow(/ambiguous/);
  });
  it("handles half-hour DST zones and round-trip display", () => {
    expect(() => resolveInstitutionLocalDateTime("2026-10-04", "02:15", "Australia/Lord_Howe")).toThrow();
    expect(formatInstitutionDateTime("2026-09-01T07:30:00.000Z", "Asia/Baghdad")).toContain("10:30");
  });
  it("rejects invalid calendar input", () => {
    expect(() => resolveInstitutionLocalDateTime("2026-02-30", "10:00", "UTC")).toThrow();
  });
});
