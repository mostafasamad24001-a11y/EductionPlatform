import { describe, expect, it } from "vitest";
import { roomCreatePayload, roomUpdatePayload } from "./room-form-utils";

const room = { id: crypto.randomUUID(), name: "Room 1", code: null, building: "Main", floor: null,
  status: "active" as const, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
describe("room form payloads", () => {
  it("trims and normalizes optional blanks", () => expect(roomCreatePayload({ name: " Room 2 ", code: " ", building: " A ", floor: "" }))
    .toEqual({ name: "Room 2", code: null, building: "A", floor: null }));
  it("builds a true dirty patch", () => {
    expect(roomUpdatePayload(room, { name: "Room 1", code: "", building: "Main", floor: "" })).toEqual({});
    expect(roomUpdatePayload(room, { name: "Room 1", code: "R1", building: "Main", floor: "" })).toEqual({ code: "R1" });
  });
});
