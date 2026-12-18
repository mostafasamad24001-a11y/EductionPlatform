import { describe, expect, it } from "vitest";
import {
  createAcademicTermRequestSchema,
  createAcademicYearRequestSchema,
  updateAcademicYearRequestSchema,
} from "@education-template/shared";

describe("academic structure date schemas", () => {
  it("accepts valid leap-day year boundaries", () => {
    expect(createAcademicYearRequestSchema.safeParse({
      name: "2024-2025",
      startDate: "2024-02-29",
      endDate: "2025-02-28",
    }).success).toBe(true);
  });

  it("rejects impossible civil dates and years with no duration", () => {
    expect(createAcademicYearRequestSchema.safeParse({
      name: "invalid",
      startDate: "2025-02-29",
      endDate: "2025-06-30",
    }).success).toBe(false);
    expect(createAcademicYearRequestSchema.safeParse({
      name: "empty",
      startDate: "2025-09-01",
      endDate: "2025-09-01",
    }).success).toBe(false);
  });

  it("checks update date order when both boundaries are provided", () => {
    expect(updateAcademicYearRequestSchema.safeParse({
      startDate: "2026-09-01",
      endDate: "2025-06-30",
    }).success).toBe(false);
    expect(updateAcademicYearRequestSchema.safeParse({
      startDate: "2026-09-01",
    }).success).toBe(true);
  });

  it("rejects reversed or impossible term dates", () => {
    expect(createAcademicTermRequestSchema.safeParse({
      academicYearId: "00000000-0000-4000-8000-000000000001",
      sequence: 1,
      name: "Term 1",
      startDate: "2025-09-02",
      endDate: "2025-09-01",
    }).success).toBe(false);
    expect(createAcademicTermRequestSchema.safeParse({
      academicYearId: "00000000-0000-4000-8000-000000000001",
      sequence: 1,
      name: "Term 1",
      startDate: "2025-02-30",
      endDate: "2025-06-30",
    }).success).toBe(false);
  });
});
