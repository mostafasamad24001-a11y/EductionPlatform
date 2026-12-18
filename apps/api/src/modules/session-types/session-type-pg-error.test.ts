import { describe, expect, it } from "vitest";
import { ConflictError } from "../../lib/errors/app-errors.js";
import { SessionTypeCodeDuplicateError, SessionTypeNameDuplicateError } from "./session-type-errors.js";
import { mapSessionTypePgError } from "./session-type-pg-error.js";

describe("session type PostgreSQL error mapping", () => {
  it("maps the exact name constraint", () => expect(() => mapSessionTypePgError({ code: "23505", constraint_name: "session_types_name_ci_unique" })).toThrow(SessionTypeNameDuplicateError));
  it("maps the exact code constraint", () => expect(() => mapSessionTypePgError({ code: "23505", constraint_name: "session_types_code_ci_unique" })).toThrow(SessionTypeCodeDuplicateError));
  it("delegates unrelated unique violations", () => {
    try { mapSessionTypePgError({ code: "23505", constraint_name: "unrelated" }); }
    catch (error) { expect(error).toBeInstanceOf(ConflictError); expect((error as ConflictError).code).toBe("CONFLICT"); }
  });
});
