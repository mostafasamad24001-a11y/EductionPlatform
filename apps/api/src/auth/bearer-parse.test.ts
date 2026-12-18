import { describe, it, expect } from "vitest";
import { parseBearerToken } from "./bearer-parse.js";
import { MissingTokenError, InvalidTokenError } from "../lib/errors/app-errors.js";

describe("parseBearerToken", () => {
  it("extracts token from valid Bearer header", () => {
    const token = parseBearerToken("Bearer abc123");
    expect(token).toBe("abc123");
  });

  it("trims surrounding whitespace", () => {
    const token = parseBearerToken("  Bearer abc123  ");
    expect(token).toBe("abc123");
  });

  it("throws MissingTokenError for undefined header", () => {
    expect(() => parseBearerToken(undefined)).toThrow(MissingTokenError);
  });

  it("throws MissingTokenError for empty string", () => {
    expect(() => parseBearerToken("")).toThrow(MissingTokenError);
  });

  it("throws MissingTokenError for whitespace-only string", () => {
    expect(() => parseBearerToken("   ")).toThrow(MissingTokenError);
  });

  it("throws InvalidTokenError for missing scheme", () => {
    expect(() => parseBearerToken("abc123")).toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for wrong scheme", () => {
    expect(() => parseBearerToken("Basic abc123")).toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for missing token after scheme", () => {
    expect(() => parseBearerToken("Bearer ")).toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for Bearer with no space", () => {
    expect(() => parseBearerToken("Bearerabc123")).toThrow(InvalidTokenError);
  });

  it("handles token with dots (JWT format)", () => {
    const jwt = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature";
    const token = parseBearerToken(`Bearer ${jwt}`);
    expect(token).toBe(jwt);
  });
});
