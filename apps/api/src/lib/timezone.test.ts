import { describe, expect, it } from "vitest";
import { z } from "zod";
import { iso } from "./timezone.js";

describe("ISO timestamps at response boundaries", () => {
  it.each([
    ["2026-11-17 09:45:30.123456+00", "2026-11-17T09:45:30.123Z"],
    ["2026-11-17 12:45:30+03", "2026-11-17T09:45:30.000Z"],
    ["2026-11-17T09:45:30.123Z", "2026-11-17T09:45:30.123Z"],
    [new Date("2026-11-17T09:45:30Z"), "2026-11-17T09:45:30.000Z"],
  ])("normalizes database timestamp %s for strict response schemas", (input, expected) => {
    const value = iso(input);
    expect(value).toBe(expected);
    expect(z.string().datetime().parse(value)).toBe(expected);
  });

  it("preserves a missing timestamp as null, not an invented date", () => {
    expect(iso(null)).toBeNull();
  });

  it("fails explicitly on malformed persisted timestamps", () => {
    expect(() => iso("invalid persisted timestamp")).toThrow(RangeError);
  });
});
