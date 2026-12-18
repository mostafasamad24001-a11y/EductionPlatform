import { describe, it, expect } from "vitest";
import { participationKeys, type NormalizedAEFilters, type NormalizedOEFilters, type NormalizedTAFilters } from "./participation-keys";

describe("participationKeys", () => {
  const INST = "11111111-1111-1111-1111-111111111111";
  const INST2 = "22222222-2222-2222-2222-222222222222";
  const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

  describe("frozen 2.2C keys", () => {
    it("should produce tenant-scoped identity key with sorted IDs", () => {
      const key1 = participationKeys.identities("inst-1", ["m2", "m1"]);
      const key2 = participationKeys.identities("inst-1", ["m1", "m2"]);
      expect(key1).toEqual(["participation", "identities", "inst-1", "m1", "m2"]);
      expect(key1).toEqual(key2);
    });

    it("Tenant A identity key ≠ Tenant B identity key", () => {
      const keyA = participationKeys.identities("inst-A", ["m1"]);
      const keyB = participationKeys.identities("inst-B", ["m1"]);
      expect(keyA).not.toEqual(keyB);
    });

    it("should produce tenant-scoped candidate key", () => {
      const filters = { role: "student" as const, limit: 50, offset: 0 };
      const key = participationKeys.candidates("inst-1", filters);
      expect(key[0]).toBe("participation");
      expect(key[1]).toBe("candidates");
      expect(key[2]).toBe("inst-1");
      expect(key[3]).toEqual(filters);
    });

    it("candidate role changes key", () => {
      const key1 = participationKeys.candidates("inst-1", { role: "student", limit: 50, offset: 0 });
      const key2 = participationKeys.candidates("inst-1", { role: "teacher", limit: 50, offset: 0 });
      expect(key1).not.toEqual(key2);
    });
  });

  describe("academicEnrollments", () => {
    it("root key includes institutionId and 'list' suffix", () => {
      const root = participationKeys.academicEnrollmentsRoot(INST);
      expect(root).toEqual(["participation", "academicEnrollments", INST, "list"]);
    });

    it("filtered key extends root with filters", () => {
      const root = participationKeys.academicEnrollmentsRoot(INST);
      const filters: NormalizedAEFilters = { academicCohortId: ID, status: "active" };
      const filtered = participationKeys.academicEnrollments(INST, filters);
      expect(filtered).toEqual([...root, filters]);
    });

    it("empty filters produces valid key", () => {
      const filtered = participationKeys.academicEnrollments(INST, {});
      expect(filtered).toEqual([...participationKeys.academicEnrollmentsRoot(INST), {}]);
    });

    it("detail key is structurally separate from list keys", () => {
      const detail = participationKeys.academicEnrollment(INST, ID);
      expect(detail).toEqual(["participation", "academicEnrollments", INST, "detail", ID]);
      expect(detail).not.toEqual(participationKeys.academicEnrollmentsRoot(INST));
    });

    it("institution switch produces distinct root key", () => {
      const rootA = participationKeys.academicEnrollmentsRoot(INST);
      const rootB = participationKeys.academicEnrollmentsRoot(INST2);
      expect(rootA).not.toEqual(rootB);
    });

    it("different filters produce different keys", () => {
      const k1 = participationKeys.academicEnrollments(INST, { status: "active" });
      const k2 = participationKeys.academicEnrollments(INST, { status: "withdrawn" });
      expect(k1).not.toEqual(k2);
    });
  });

  describe("offeringEnrollments", () => {
    it("root key includes institutionId and 'list' suffix", () => {
      const root = participationKeys.offeringEnrollmentsRoot(INST);
      expect(root).toEqual(["participation", "offeringEnrollments", INST, "list"]);
    });

    it("filtered key extends root with filters", () => {
      const filters: NormalizedOEFilters = { subjectOfferingId: ID, status: "active" };
      const filtered = participationKeys.offeringEnrollments(INST, filters);
      expect(filtered).toEqual([...participationKeys.offeringEnrollmentsRoot(INST), filters]);
    });

    it("detail key is structurally separate from list keys", () => {
      const detail = participationKeys.offeringEnrollment(INST, ID);
      expect(detail).toEqual(["participation", "offeringEnrollments", INST, "detail", ID]);
      expect(detail).not.toEqual(participationKeys.offeringEnrollmentsRoot(INST));
    });

    it("institution switch produces distinct root key", () => {
      const rootA = participationKeys.offeringEnrollmentsRoot(INST);
      const rootB = participationKeys.offeringEnrollmentsRoot(INST2);
      expect(rootA).not.toEqual(rootB);
    });
  });

  describe("teachingAssignments", () => {
    it("root key includes institutionId and 'list' suffix", () => {
      const root = participationKeys.teachingAssignmentsRoot(INST);
      expect(root).toEqual(["participation", "teachingAssignments", INST, "list"]);
    });

    it("filtered key extends root with filters", () => {
      const filters: NormalizedTAFilters = { subjectOfferingId: ID };
      const filtered = participationKeys.teachingAssignments(INST, filters);
      expect(filtered).toEqual([...participationKeys.teachingAssignmentsRoot(INST), filters]);
    });

    it("detail key is structurally separate from list keys", () => {
      const detail = participationKeys.teachingAssignment(INST, ID);
      expect(detail).toEqual(["participation", "teachingAssignments", INST, "detail", ID]);
      expect(detail).not.toEqual(participationKeys.teachingAssignmentsRoot(INST));
    });

    it("institution switch produces distinct root key", () => {
      const rootA = participationKeys.teachingAssignmentsRoot(INST);
      const rootB = participationKeys.teachingAssignmentsRoot(INST2);
      expect(rootA).not.toEqual(rootB);
    });
  });

  describe("cross-resource non-collision", () => {
    it("AE, OE, TA root keys do not collide", () => {
      const ae = participationKeys.academicEnrollmentsRoot(INST);
      const oe = participationKeys.offeringEnrollmentsRoot(INST);
      const ta = participationKeys.teachingAssignmentsRoot(INST);
      expect(new Set([ae.join("/"), oe.join("/"), ta.join("/")]).size).toBe(3);
    });

    it("frozen identity/candidate keys do not collide with new keys", () => {
      const idKey = participationKeys.identities(INST, [ID]).join("/");
      const candKey = participationKeys.candidates(INST, { limit: 50, offset: 0 }).join("/");
      const aeKey = participationKeys.academicEnrollmentsRoot(INST).join("/");
      expect(new Set([idKey, candKey, aeKey]).size).toBe(3);
    });
  });

  describe("prefix invalidation support", () => {
    it("list root key is a prefix of filtered key", () => {
      const root = participationKeys.academicEnrollmentsRoot(INST);
      const filtered = participationKeys.academicEnrollments(INST, { status: "active" });
      const rootStr = root.join("/");
      const filteredStr = filtered.join("/");
      expect(filteredStr.startsWith(rootStr + "/")).toBe(true);
    });

    it("detail key is NOT a prefix match of list root", () => {
      const root = participationKeys.academicEnrollmentsRoot(INST);
      const detail = participationKeys.academicEnrollment(INST, ID);
      const rootStr = root.join("/");
      const detailStr = detail.join("/");
      expect(detailStr.startsWith(rootStr)).toBe(false);
    });
  });
});
