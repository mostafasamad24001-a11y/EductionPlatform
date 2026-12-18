import { describe, expect, it } from "vitest";
import {
  createScheduledSessionRequestSchema,
  updateScheduledSessionRequestSchema,
} from "@education-template/shared";
import {
  buildScheduledSessionCreateSchema,
  buildScheduledSessionUpdateSchema,
} from "./scheduled-session-form-schema";

const offeringId = "33333333-3333-4333-8333-333333333333";
const teacherId = "aaaaaaaa-0000-4000-8000-000000000001";

const scalars = {
  date: "2026-09-01",
  startTime: "09:00",
  endTime: "10:00",
  location: "Room 1",
  notes: "Bring books",
};

describe("buildScheduledSessionCreateSchema", () => {
  const context = {
    subjectOfferingId: offeringId,
    teacherMembershipIds: [teacherId],
    roomId: null,
    sessionTypeId: null,
  };

  it("emits a payload the shared create schema accepts (parity)", () => {
    const schema = buildScheduledSessionCreateSchema(context);
    const value = schema.parse(scalars);
    expect(() => createScheduledSessionRequestSchema.parse(value)).not.toThrow();
    expect(value).toMatchObject({
      subjectOfferingId: offeringId,
      date: "2026-09-01",
      startTime: "09:00",
      endTime: "10:00",
      teacherMembershipIds: [teacherId],
      location: "Room 1",
      notes: "Bring books",
    });
  });

  it("requires date and times with friendly messages", () => {
    const schema = buildScheduledSessionCreateSchema(context);
    for (const [field, message] of [
      ["date", "Date is required."],
      ["startTime", "Start time is required."],
      ["endTime", "End time is required."],
    ] as const) {
      const result = schema.safeParse({ ...scalars, [field]: "" });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual([field]);
        expect(result.error.issues[0]?.message).toBe(message);
      }
    }
  });

  it("enforces shared date/time format rules", () => {
    const schema = buildScheduledSessionCreateSchema(context);
    const badDate = schema.safeParse({ ...scalars, date: "01/09/2026" });
    expect(badDate.success).toBe(false);
    if (!badDate.success) expect(badDate.error.issues[0]?.path).toEqual(["date"]);

    const badTime = schema.safeParse({ ...scalars, endTime: "25:00" });
    expect(badTime.success).toBe(false);
    if (!badTime.success) expect(badTime.error.issues[0]?.path).toEqual(["endTime"]);

    const impossible = schema.safeParse({ ...scalars, date: "2026-02-30" });
    expect(impossible.success).toBe(false);
    if (!impossible.success) expect(impossible.error.issues[0]?.path).toEqual(["date"]);
  });

  it("skips the shared pipe while no offering is selected (visible guard handles it)", () => {
    const schema = buildScheduledSessionCreateSchema({ ...context, subjectOfferingId: "" });
    const result = schema.safeParse(scalars);
    expect(result.success).toBe(true);
  });

  it("trims location/notes and maps empty to null", () => {
    const schema = buildScheduledSessionCreateSchema(context);
    const value = schema.parse({ ...scalars, location: "  A  ", notes: "   " });
    expect(value.location).toBe("A");
    expect(value.notes).toBeNull();
  });
});

describe("buildScheduledSessionUpdateSchema", () => {
  it("validates scalar edits against the shared update schema", () => {
    const schema = buildScheduledSessionUpdateSchema();
    const value = schema.parse(scalars);
    expect(() => updateScheduledSessionRequestSchema.parse(value)).not.toThrow();

    const bad = schema.safeParse({ ...scalars, startTime: "9am" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]?.path).toEqual(["startTime"]);
  });
});
