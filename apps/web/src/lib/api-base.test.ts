import { describe, expect, it } from "vitest";
import { resolveApiRequestUrl } from "./api-base";

describe("resolveApiRequestUrl", () => {
  it("keeps paths relative to the configured API version", () => {
    expect(
      resolveApiRequestUrl("/reports/attendance", "https://api.example.test/api/v1"),
    ).toBe("https://api.example.test/api/v1/reports/attendance");
  });

  it("allows an explicitly versioned API path on the same origin", () => {
    expect(
      resolveApiRequestUrl("/api/v2/reports/catalog", "https://api.example.test/api/v1"),
    ).toBe("https://api.example.test/api/v2/reports/catalog");
  });

  it("keeps explicitly versioned API paths same-origin with a relative base", () => {
    expect(
      resolveApiRequestUrl("/api/v2/reports/catalog", "/api/v1"),
    ).toBe("/api/v2/reports/catalog");
  });
});
