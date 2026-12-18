import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { platformAdminKeys } from "./platform-admin-keys";
import { platformAuthorizationKeys } from "@/features/platform-authorization/platform-authorization-keys";
import {
  persistSelectedInstitution,
  clearSelectedInstitution,
} from "@/lib/institution-storage";

const USER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const INST_1 = "11111111-1111-1111-1111-111111111111";
const INST_2 = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe("platformAdminKeys — shape", () => {
  it("1. administrators key shape stable: [platform-admin, userId, administrators, filters]", () => {
    const filters = { status: "active" as const, limit: 20, offset: 0 };
    const key = platformAdminKeys.administrators(USER_A, filters);

    expect(key[0]).toBe("platform-admin");
    expect(key[1]).toBe(USER_A);
    expect(key[2]).toBe("administrators");
    expect(key[3]).toEqual(filters);
    expect(key).toHaveLength(4);
  });

  it("2. institutions key shape stable: [platform-admin, userId, institutions, filters]", () => {
    const filters = { status: "suspended" as const, limit: 20, offset: 20 };
    const key = platformAdminKeys.institutions(USER_A, filters);

    expect(key[0]).toBe("platform-admin");
    expect(key[1]).toBe(USER_A);
    expect(key[2]).toBe("institutions");
    expect(key[3]).toEqual(filters);
    expect(key).toHaveLength(4);
  });

  it("3. detail key includes institutionId: [platform-admin, userId, institution, id]", () => {
    const key = platformAdminKeys.institutionDetail(USER_A, INST_1);

    expect(key[0]).toBe("platform-admin");
    expect(key[1]).toBe(USER_A);
    expect(key[2]).toBe("institution");
    expect(key[3]).toBe(INST_1);
    expect(key).toHaveLength(4);
  });

  it("4. users key shape stable: [platform-admin, userId, users, filters]", () => {
    const filters = { status: "active" as const, limit: 20, offset: 0 };
    const key = platformAdminKeys.users(USER_A, filters);

    expect(key[0]).toBe("platform-admin");
    expect(key[1]).toBe(USER_A);
    expect(key[2]).toBe("users");
    expect(key[3]).toEqual(filters);
    expect(key).toHaveLength(4);
  });

  it("5. user detail key is [platform-admin, userId, user, targetId] and has no tenant dimension", () => {
    const key = platformAdminKeys.userDetail(USER_A, USER_B);

    expect(key).toEqual([
      "platform-admin",
      USER_A,
      "user",
      USER_B,
    ]);
    expect(key).toHaveLength(4);
    expect(JSON.stringify(platformAdminKeys.usersRoot(USER_A))).toBe(
      JSON.stringify(["platform-admin", USER_A, "users"]),
    );
  });
});

describe("platformAdminKeys — isolation contract", () => {
  it("6. no tenant membership field anywhere in any builder", () => {
    const serialized = JSON.stringify([
      platformAdminKeys.all,
      platformAdminKeys.scope(USER_A),
      platformAdminKeys.administrators(USER_A),
      platformAdminKeys.administrators(USER_A, {
        status: "revoked",
        limit: 10,
        offset: 30,
      }),
      platformAdminKeys.institutions(USER_A),
      platformAdminKeys.institutions(USER_A, {
        status: "archived",
        limit: 5,
        offset: 0,
      }),
      platformAdminKeys.institutionDetail(USER_A, INST_1),
      platformAdminKeys.users(USER_A),
      platformAdminKeys.users(USER_A, {
        status: "suspended",
        limit: 10,
        offset: 20,
      }),
      platformAdminKeys.usersRoot(USER_A),
      platformAdminKeys.userDetail(USER_A, USER_B),
    ]);

    expect(serialized).not.toContain("institutionMembershipId");
    expect(serialized).not.toContain("membershipId");
    expect(serialized).not.toContain("institutionId");
    expect(serialized).not.toContain("X-Institution-Id");
    expect(serialized).not.toContain("tenant");
  });

  it("7. every list/detail key embeds the given applicationUserId", () => {
    const keys = [
      platformAdminKeys.scope(USER_A),
      platformAdminKeys.administrators(USER_A),
      platformAdminKeys.administrators(USER_A, { status: "active" }),
      platformAdminKeys.institutions(USER_A),
      platformAdminKeys.institutions(USER_A, { status: "active" }),
      platformAdminKeys.institutionDetail(USER_A, INST_1),
      platformAdminKeys.users(USER_A),
      platformAdminKeys.users(USER_A, { status: "active" }),
      platformAdminKeys.userDetail(USER_A, USER_B),
    ];

    for (const key of keys) {
      expect(key).toContain(USER_A);
      expect(key[1]).toBe(USER_A);
    }
  });

  it("8. distinct key family from platformAuthorizationKeys", () => {
    expect(platformAdminKeys.all).toEqual(["platform-admin"]);
    expect(platformAuthorizationKeys.all).toEqual(["platform-authorization"]);
    expect(platformAdminKeys.all[0]).not.toBe(platformAuthorizationKeys.all[0]);

    const adminKey = JSON.stringify(
      platformAdminKeys.administrators(USER_A),
    );
    const authzKey = JSON.stringify(
      platformAuthorizationKeys.context(USER_A),
    );
    expect(adminKey).not.toBe(authzKey);
    expect(platformAdminKeys.scope(USER_A)[0]).not.toBe(
      platformAuthorizationKeys.context(USER_A)[0],
    );
  });

  it("9. tenant switch is irrelevant — identical keys for the same applicationUserId", () => {
    const before = [
      platformAdminKeys.administrators(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutions(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutionDetail(USER_A, INST_1),
      platformAdminKeys.users(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.userDetail(USER_A, USER_B),
    ];

    // Switch the selected tenant institution twice.
    persistSelectedInstitution(USER_A, INST_1);
    const afterFirst = [
      platformAdminKeys.administrators(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutions(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutionDetail(USER_A, INST_1),
      platformAdminKeys.users(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.userDetail(USER_A, USER_B),
    ];
    persistSelectedInstitution(USER_A, INST_2);
    const afterSecond = [
      platformAdminKeys.administrators(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutions(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.institutionDetail(USER_A, INST_1),
      platformAdminKeys.users(USER_A, { limit: 20, offset: 0 }),
      platformAdminKeys.userDetail(USER_A, USER_B),
    ];
    clearSelectedInstitution(USER_A);

    expect(afterFirst).toEqual(before);
    expect(afterSecond).toEqual(before);
  });

  it("10. identity switch is relevant — different applicationUserId yields different keys", () => {
    const a = platformAdminKeys.administrators(USER_A, { limit: 20, offset: 0 });
    const b = platformAdminKeys.administrators(USER_B, { limit: 20, offset: 0 });
    expect(a).not.toEqual(b);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));

    const aDetail = platformAdminKeys.institutionDetail(USER_A, INST_1);
    const bDetail = platformAdminKeys.institutionDetail(USER_B, INST_1);
    expect(aDetail).not.toEqual(bDetail);

    expect(platformAdminKeys.scope(USER_A)).not.toEqual(
      platformAdminKeys.scope(USER_B),
    );
  });
});
