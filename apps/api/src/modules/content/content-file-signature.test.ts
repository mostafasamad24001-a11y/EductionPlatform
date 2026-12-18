import { describe, expect, it } from "vitest";
import { contentFileSignatureMatches } from "./content-file-signature.js";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("content file signature validation", () => {
  it("accepts allowlisted file signatures", () => {
    expect(contentFileSignatureMatches("application/pdf", bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(true);
    expect(contentFileSignatureMatches("image/png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(contentFileSignatureMatches("image/jpeg", bytes(0xff, 0xd8, 0xff))).toBe(true);
    expect(contentFileSignatureMatches("audio/wav", bytes(
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
    ))).toBe(true);
  });

  it("rejects mismatched or unsupported signatures", () => {
    expect(contentFileSignatureMatches("application/pdf", bytes(0x3c, 0x68, 0x74, 0x6d, 0x6c))).toBe(false);
    expect(contentFileSignatureMatches("image/svg+xml", bytes(0x3c, 0x73, 0x76, 0x67))).toBe(false);
    expect(contentFileSignatureMatches("text/html", bytes(0x3c, 0x68, 0x74, 0x6d, 0x6c))).toBe(false);
  });
});
