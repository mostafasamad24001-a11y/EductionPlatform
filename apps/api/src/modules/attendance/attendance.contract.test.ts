import { describe, expect, it } from "vitest";
import {
  attendanceRosterResponseSchema, listAttendanceRosterQuerySchema, listMyAttendanceQuerySchema,
  updateAttendanceRequestSchema, updateAttendanceResponseSchema,
} from "@education-template/shared";
import { resolveAttendanceAccessPolicy } from "./attendance.policy.js";
import { AttendanceEnrollmentNotEligibleError, AttendanceSessionCancelledError,
  AttendanceSessionNotFoundError } from "./attendance-errors.js";

describe("Build 3.4 attendance contracts", () => {
  it("strictly bounds roster pagination", () => {
    expect(listAttendanceRosterQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
    expect(() => listAttendanceRosterQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() => listAttendanceRosterQuerySchema.parse({ unknown: true })).toThrow();
  });

  it("accepts 366 inclusive history days and rejects 367 or unpaired dates", () => {
    expect(listMyAttendanceQuerySchema.parse({ dateFrom: "2026-01-01", dateTo: "2027-01-01" })).toBeDefined();
    expect(() => listMyAttendanceQuerySchema.parse({ dateFrom: "2026-01-01", dateTo: "2027-01-02" })).toThrow();
    expect(() => listMyAttendanceQuerySchema.parse({ dateFrom: "2026-01-01" })).toThrow();
  });

  it("rejects duplicate, empty, oversized, and unknown PATCH entries", () => {
    const id = crypto.randomUUID();
    expect(() => updateAttendanceRequestSchema.parse({ entries: [] })).toThrow();
    expect(() => updateAttendanceRequestSchema.parse({ entries: [{ offeringEnrollmentId: id, status: "present" },
      { offeringEnrollmentId: id, status: "absent" }] })).toThrow();
    expect(() => updateAttendanceRequestSchema.parse({ entries: Array.from({ length: 101 }, () => ({ offeringEnrollmentId: crypto.randomUUID(), status: null })) })).toThrow();
    expect(() => updateAttendanceRequestSchema.parse({ entries: [{ offeringEnrollmentId: id, status: null, note: "no" }] })).toThrow();
  });

  it("freezes exact deterministic PATCH acknowledgement shape", () => {
    const id = crypto.randomUUID();
    expect(updateAttendanceResponseSchema.parse({ changed: [{ offeringEnrollmentId: id, status: "late" }],
      clearedOfferingEnrollmentIds: [], unchangedOfferingEnrollmentIds: [] })).toBeDefined();
    expect(() => updateAttendanceResponseSchema.parse({ changed: [], clearedOfferingEnrollmentIds: [] })).toThrow();
  });

  it("freezes privacy-safe nullable recorder roster shape", () => {
    const id = crypto.randomUUID();
    const value = { session: { id, date: "2026-09-01", startTime: "09:00", endTime: "10:00",
      status: "scheduled", subject: { id, name: "Math", code: null }, cohort: { id, name: "A" }, sessionType: null },
      entries: [{ offeringEnrollmentId: id, student: { membershipId: id, displayName: null, avatarUrl: null },
        eligibility: "current", status: null, recordedBy: null, createdAt: null, updatedAt: null }],
      limit: 50, offset: 0, hasMore: false, canWrite: true };
    expect(attendanceRosterResponseSchema.parse(value)).toEqual(value);
    expect(() => attendanceRosterResponseSchema.parse({ ...value, institutionId: id })).toThrow();
  });

  it("derives broad scope only from timetable.manage and never role names", () => {
    const id = crypto.randomUUID();
    expect(resolveAttendanceAccessPolicy(id, new Set(["attendance.record"]))).toEqual({ callerMembershipId: id, broad: false });
    expect(resolveAttendanceAccessPolicy(id, new Set(["attendance.record", "timetable.manage"]))).toEqual({ callerMembershipId: id, broad: true });
  });

  it.each([
    [new AttendanceSessionNotFoundError(), "ATTENDANCE_SESSION_NOT_FOUND", 404],
    [new AttendanceSessionCancelledError(), "ATTENDANCE_SESSION_CANCELLED", 409],
    [new AttendanceEnrollmentNotEligibleError(), "ATTENDANCE_ENROLLMENT_NOT_ELIGIBLE", 409],
  ])("maps attendance domain errors", (error, code, statusCode) => {
    expect(error).toMatchObject({ code, statusCode });
  });
});
