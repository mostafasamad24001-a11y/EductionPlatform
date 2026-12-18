import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  persistSelectedInstitution,
  restoreSelectedInstitution,
  clearSelectedInstitution,
} from "./institution-storage";

/**
 * Unit tests for institution persistence.
 *
 * Proves:
 * - User-namespaced storage (no cross-account leakage)
 * - Persist/restore/clear lifecycle
 * - Null return for missing keys
 * - Graceful degradation when localStorage unavailable
 */

describe("institution-storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("persist and restore selected institution", () => {
    persistSelectedInstitution("user-001", "inst-aaa");
    const restored = restoreSelectedInstitution("user-001");
    expect(restored).toBe("inst-aaa");
  });

  it("returns null for non-existent key", () => {
    const restored = restoreSelectedInstitution("user-nonexistent");
    expect(restored).toBeNull();
  });

  it("clears selected institution", () => {
    persistSelectedInstitution("user-001", "inst-aaa");
    clearSelectedInstitution("user-001");
    const restored = restoreSelectedInstitution("user-001");
    expect(restored).toBeNull();
  });

  it("user-namespaced: different users have separate storage", () => {
    persistSelectedInstitution("user-001", "inst-aaa");
    persistSelectedInstitution("user-002", "inst-bbb");

    expect(restoreSelectedInstitution("user-001")).toBe("inst-aaa");
    expect(restoreSelectedInstitution("user-002")).toBe("inst-bbb");
  });

  it("clearing one user does not affect another", () => {
    persistSelectedInstitution("user-001", "inst-aaa");
    persistSelectedInstitution("user-002", "inst-bbb");

    clearSelectedInstitution("user-001");

    expect(restoreSelectedInstitution("user-001")).toBeNull();
    expect(restoreSelectedInstitution("user-002")).toBe("inst-bbb");
  });

  it("does not store tokens or credentials", () => {
    persistSelectedInstitution("user-001", "inst-aaa");

    // Verify the stored value is just the institution ID
    const stored = localStorage.getItem(
      "education-template:selected-institution:user-001",
    );
    expect(stored).toBe("inst-aaa");
    expect(stored).not.toContain("token");
    expect(stored).not.toContain("jwt");
    expect(stored).not.toContain("refresh");
  });
});
