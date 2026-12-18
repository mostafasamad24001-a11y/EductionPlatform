import { describe, expect, it } from "vitest";
import type { SessionTypeResponse } from "@education-template/shared";
import { sessionTypeCreatePayload, sessionTypeUpdatePayload } from "./session-type-form-utils";

const current: SessionTypeResponse = { id: "11111111-1111-4111-8111-111111111111", name: "Lecture", code: null, status: "active", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };

describe("session type form payloads", () => {
  it("trims names and normalizes blank code to null", () => expect(sessionTypeCreatePayload({ name: " Lecture ", code: "  " })).toEqual({ name: "Lecture", code: null }));
  it("builds a semantic dirty PATCH and omits normalized no-ops", () => {
    expect(sessionTypeUpdatePayload(current, { name: "Lecture", code: "" })).toEqual({});
    expect(sessionTypeUpdatePayload(current, { name: " Seminar ", code: "SEM" })).toEqual({ name: "Seminar", code: "SEM" });
  });
});
