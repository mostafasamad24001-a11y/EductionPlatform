import { describe, it, expect } from "vitest";
import {
  generateInvitationToken,
  hashInvitationToken,
  verifyInvitationToken,
} from "./invitation-token.js";

describe("invitation-token", () => {
  describe("generateInvitationToken", () => {
    it("generates a base64url-encoded string", () => {
      const token = generateInvitationToken();
      // base64url characters: A-Z, a-z, 0-9, -, _
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it("generates tokens of approximately 43 characters (32 bytes base64url)", () => {
      const token = generateInvitationToken();
      // 32 bytes = 256 bits, base64url encoding = ceil(256/6) ≈ 43 chars
      expect(token.length).toBeGreaterThanOrEqual(40);
      expect(token.length).toBeLessThanOrEqual(44);
    });

    it("generates unique tokens on each call", () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 100; i++) {
        tokens.add(generateInvitationToken());
      }
      // 100 unique tokens out of 100 attempts
      expect(tokens.size).toBe(100);
    });
  });

  describe("hashInvitationToken", () => {
    it("returns a hex-encoded SHA-256 hash", () => {
      const token = generateInvitationToken();
      const hash = hashInvitationToken(token);
      // SHA-256 hex = 64 characters
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it("produces consistent hashes for the same input", () => {
      const token = "test-token-for-consistency";
      const hash1 = hashInvitationToken(token);
      const hash2 = hashInvitationToken(token);
      expect(hash1).toBe(hash2);
    });

    it("produces different hashes for different inputs", () => {
      const hash1 = hashInvitationToken("token-a");
      const hash2 = hashInvitationToken("token-b");
      expect(hash1).not.toBe(hash2);
    });
  });

  describe("verifyInvitationToken", () => {
    it("returns true for matching token and hash", () => {
      const token = generateInvitationToken();
      const hash = hashInvitationToken(token);
      expect(verifyInvitationToken(token, hash)).toBe(true);
    });

    it("returns false for non-matching token", () => {
      const token = generateInvitationToken();
      const hash = hashInvitationToken(token);
      const wrongToken = generateInvitationToken();
      expect(verifyInvitationToken(wrongToken, hash)).toBe(false);
    });

    it("returns false for empty token", () => {
      const hash = hashInvitationToken("real-token");
      expect(verifyInvitationToken("", hash)).toBe(false);
    });

    it.each(["", "abc", "g".repeat(64), "a".repeat(62)])(
      "returns false for a malformed stored digest",
      (storedHash) => {
        expect(verifyInvitationToken("token", storedHash)).toBe(false);
      },
    );

    it("raw token is never equal to its hash", () => {
      const token = generateInvitationToken();
      const hash = hashInvitationToken(token);
      expect(token).not.toBe(hash);
    });
  });
});
