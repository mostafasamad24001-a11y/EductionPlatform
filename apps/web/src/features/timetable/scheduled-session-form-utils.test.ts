import { describe, it, expect } from "vitest";
import {
  membershipSetsEqual,
  historicalTeacherIds,
  currentTeacherIds,
  resolveUpdateTeacherIds,
  buildCreatePayload,
  buildUpdatePayload,
} from "./scheduled-session-form-utils";

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";
const C = "cccccccc-0000-0000-0000-000000000003";

describe("membershipSetsEqual", () => {
  it("true for same set in different order", () => {
    expect(membershipSetsEqual([A, B], [B, A])).toBe(true);
  });
  it("false for different lengths", () => {
    expect(membershipSetsEqual([A], [A, B])).toBe(false);
  });
  it("false for different members", () => {
    expect(membershipSetsEqual([A, B], [A, C])).toBe(false);
  });
  it("true for both empty", () => {
    expect(membershipSetsEqual([], [])).toBe(true);
  });
});

describe("historicalTeacherIds / currentTeacherIds (exact-eligibility classification)", () => {
  it("historical = original not in current-eligible", () => {
    expect(historicalTeacherIds([A, B, C], [A, B])).toEqual([C]);
  });
  it("current = selected members that are eligible", () => {
    expect(currentTeacherIds([A, B, C], [A, C])).toEqual([A, C]);
  });
  it("no historical when all original are current", () => {
    expect(historicalTeacherIds([A, B], [A, B, C])).toEqual([]);
  });
});

describe("resolveUpdateTeacherIds", () => {
  it("omits (undefined) when the set is unchanged", () => {
    expect(resolveUpdateTeacherIds([A, B], [B, A])).toBeUndefined();
  });
  it("returns the new selection (retaining historical) when changed", () => {
    expect(resolveUpdateTeacherIds([A, B], [A, B, C])).toEqual([A, B, C]);
  });
});

describe("buildCreatePayload", () => {
  const base = {
    date: "2026-09-01",
    startTime: "09:00",
    endTime: "10:30",
    location: "",
    notes: "",
    teacherMembershipIds: [A, B],
  };
  it("includes subjectOfferingId, date, times, teachers", () => {
    const payload = buildCreatePayload("offering-1", base);
    expect(payload.subjectOfferingId).toBe("offering-1");
    expect(payload.date).toBe("2026-09-01");
    expect(payload.startTime).toBe("09:00");
    expect(payload.endTime).toBe("10:30");
    expect(payload.teacherMembershipIds).toEqual([A, B]);
  });
  it("normalizes empty location/notes to null", () => {
    const payload = buildCreatePayload("offering-1", base);
    expect(payload.location).toBeNull();
    expect(payload.notes).toBeNull();
  });
  it("trims non-empty location/notes", () => {
    const payload = buildCreatePayload("offering-1", {
      ...base,
      location: "  Rm 203  ",
      notes: "  Bring lab coat  ",
    });
    expect(payload.location).toBe("Rm 203");
    expect(payload.notes).toBe("Bring lab coat");
  });
  it("omits teacherMembershipIds when empty", () => {
    const payload = buildCreatePayload("offering-1", { ...base, teacherMembershipIds: [] });
    expect(payload.teacherMembershipIds).toBeUndefined();
  });
});

describe("buildUpdatePayload", () => {
  const base = {
    date: "2026-09-01",
    startTime: "09:00",
    endTime: "10:30",
    location: "",
    notes: "",
    status: "scheduled" as const,
    teacherMembershipIds: [A, B],
  };
  it("omits teacherMembershipIds when unchanged", () => {
    const payload = buildUpdatePayload(
      { ...base, teacherMembershipIds: [B, A] },
      { ...base, teacherMembershipIds: [A, B] },
    );
    expect(payload.teacherMembershipIds).toBeUndefined();
  });
  it("includes teacherMembershipIds when changed (historical retained)", () => {
    const payload = buildUpdatePayload(
      { ...base, teacherMembershipIds: [A] },
      { ...base, teacherMembershipIds: [A, C] },
    );
    expect(payload.teacherMembershipIds).toEqual([A, C]);
  });
  it("returns an empty object when normalized values and teacher set are unchanged", () => {
    const payload = buildUpdatePayload(
      { ...base, location: " Hall A " },
      { ...base, location: "Hall A", notes: "   ", teacherMembershipIds: [B, A] },
    );
    expect(payload).toEqual({});
  });
  it("includes only individually changed scalar fields with null normalization", () => {
    const payload = buildUpdatePayload(base, {
      ...base,
      date: "2026-09-02",
      notes: "  Updated  ",
    });
    expect(payload).toEqual({ date: "2026-09-02", notes: "Updated" });
  });
  it("normalizes a cleared optional field to null without adding unchanged scalars", () => {
    const payload = buildUpdatePayload(
      { ...base, location: "Hall A" },
      { ...base, location: "  " },
    );
    expect(payload).toEqual({ location: null });
  });
});
