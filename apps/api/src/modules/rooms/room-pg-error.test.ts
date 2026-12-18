import { describe, expect, it } from "vitest";
import { ConflictError } from "../../lib/errors/app-errors.js";
import { RoomCodeDuplicateError, RoomNameDuplicateError } from "./room-errors.js";
import { mapRoomPgError } from "./room-pg-error.js";

describe("room PostgreSQL error mapping", () => {
  it("maps exact name constraint", () => expect(() => mapRoomPgError({ code: "23505", constraint_name: "rooms_name_ci_unique" })).toThrow(RoomNameDuplicateError));
  it("maps exact code constraint", () => expect(() => mapRoomPgError({ code: "23505", constraint_name: "rooms_code_ci_unique" })).toThrow(RoomCodeDuplicateError));
  it("delegates unrelated unique violations", () => {
    try { mapRoomPgError({ code: "23505", constraint_name: "unrelated" }); }
    catch (error) { expect(error).toBeInstanceOf(ConflictError); expect((error as ConflictError).code).toBe("CONFLICT"); }
  });
});
