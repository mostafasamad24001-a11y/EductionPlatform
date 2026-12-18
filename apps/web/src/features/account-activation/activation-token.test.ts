import { describe, it, expect } from "vitest";
import { parseActivationToken } from "./activation-token";

describe("parseActivationToken", () => {
  it("returns missing when hash is empty string", () => {
    const result = parseActivationToken("");
    expect(result).toEqual({ valid: false, reason: "missing" });
  });

  it("returns missing when hash is only '#'", () => {
    const result = parseActivationToken("#");
    expect(result).toEqual({ valid: false, reason: "missing" });
  });

  it("returns missing when hash has no token param", () => {
    const result = parseActivationToken("#foo=bar");
    expect(result).toEqual({ valid: false, reason: "malformed" });
  });

  it("returns empty when token param exists but is empty", () => {
    const result = parseActivationToken("#token=");
    expect(result).toEqual({ valid: false, reason: "empty" });
  });

  it("returns valid token from standard fragment", () => {
    const result = parseActivationToken("#token=abc123xyz");
    expect(result).toEqual({ valid: true, token: "abc123xyz" });
  });

  it("returns valid token when hash lacks leading #", () => {
    const result = parseActivationToken("token=abc123xyz");
    expect(result).toEqual({ valid: true, token: "abc123xyz" });
  });

  it("returns valid token with base64url characters", () => {
    const token = "abc-123_DEF.456~789";
    const result = parseActivationToken(`#token=${token}`);
    expect(result).toEqual({ valid: true, token });
  });

  it("returns valid token when other params are present", () => {
    const result = parseActivationToken("#token=abc123&other=xyz");
    expect(result).toEqual({ valid: true, token: "abc123" });
  });

  it("returns valid token with very long token string", () => {
    const token = "a".repeat(512);
    const result = parseActivationToken(`#token=${token}`);
    expect(result).toEqual({ valid: true, token });
  });

  it("URLSearchParams correctly parses token from fragment", () => {
    const result = parseActivationToken("#token=eyJhbGciOiJIUzI1NiJ9");
    expect(result).toEqual({ valid: true, token: "eyJhbGciOiJIUzI1NiJ9" });
  });
});
