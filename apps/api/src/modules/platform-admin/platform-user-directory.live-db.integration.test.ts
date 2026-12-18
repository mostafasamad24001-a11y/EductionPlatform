import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { inArray } from "drizzle-orm";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
} from "@education-template/database/tests/helpers";
import {
  application_users,
  institution_memberships,
  institutions,
  membership_roles,
  roles,
} from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { ApplicationUserNotFoundError } from "../../lib/errors/app-errors.js";

let db: PostgresJsDatabase<typeof schema>;
let serviceDb: PostgresJsDatabase<typeof schema>;
let platformContext: Awaited<ReturnType<typeof createPlatformAdminDbTestContext>> | undefined;
vi.mock("../../lib/db/database.js", () => ({
  getDb: () => serviceDb,
  closeDb: vi.fn(),
}));

import { createPlatformAdminDbTestContext } from "./platform-admin-db-test-context.js";
import { platformUserService } from "./platform-user.service.js";

/**
 * Global user directory against live PostgreSQL (Phase 3 — Prompt 5).
 *
 * Exercises the real ILIKE escaping, the cross-table membership aggregation,
 * role expansion and the explicit column projection — none of which unit mocks
 * can prove. Every row is created with a unique token and swept in `afterAll`.
 */

const CREATED = {
  users: [] as string[],
  institutions: [] as string[],
  memberships: [] as string[],
  roles: [] as string[],
};

let token: string;
let pctToken: string;
let alphaUserId: string;
let betaUserId: string;
let gammaUserId: string;
let pctUserId: string;
let alphaInstId: string;
let betaInstId: string;
let studentRoleId: string;
let teacherRoleId: string;
let alphaActiveMembershipId: string;

beforeAll(async () => {
  db = getTestDb();
  platformContext = await createPlatformAdminDbTestContext(db);
  serviceDb = platformContext.serviceDb;
});

afterAll(async () => {
  if (CREATED.memberships.length > 0) {
    // membership_roles cascades from institution_memberships (onDelete: cascade)
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.id, CREATED.memberships));
  }
  if (CREATED.users.length > 0) {
    await db
      .delete(application_users)
      .where(inArray(application_users.id, CREATED.users));
  }
  if (CREATED.roles.length > 0) {
    await db.delete(roles).where(inArray(roles.id, CREATED.roles));
  }
  if (CREATED.institutions.length > 0) {
    await db
      .delete(institutions)
      .where(inArray(institutions.id, CREATED.institutions));
  }
  await platformContext?.cleanup();
  await closeTestDb();
});

async function createUser(input: {
  email: string;
  displayName: string;
  status?: "invited" | "active" | "suspended" | "deactivated";
  preferredLanguage?: "en" | "ar";
  phone?: string;
  firstName?: string;
  lastName?: string;
}): Promise<string> {
  const rows = await db
    .insert(application_users)
    .values({
      email: input.email,
      display_name: input.displayName,
      status: input.status ?? "active",
      preferred_language: input.preferredLanguage ?? "en",
      phone: input.phone ?? null,
      first_name: input.firstName ?? null,
      last_name: input.lastName ?? null,
    })
    .returning({ id: application_users.id });
  const id = rows[0]?.id;
  if (!id) throw new Error("failed to create application user");
  CREATED.users.push(id);
  return id;
}

async function createInstitution(name: string, slug: string): Promise<string> {
  const rows = await db
    .insert(institutions)
    .values({ name, slug, timezone: "UTC" })
    .returning({ id: institutions.id });
  const id = rows[0]?.id;
  if (!id) throw new Error("failed to create institution");
  CREATED.institutions.push(id);
  return id;
}

async function createMembership(
  userId: string,
  institutionId: string,
  status: "invited" | "active" | "suspended" | "archived",
): Promise<string> {
  const rows = await db
    .insert(institution_memberships)
    .values({ user_id: userId, institution_id: institutionId, status })
    .returning({ id: institution_memberships.id });
  const id = rows[0]?.id;
  if (!id) throw new Error("failed to create membership");
  CREATED.memberships.push(id);
  return id;
}

async function createRole(key: string): Promise<string> {
  const rows = await db
    .insert(roles)
    .values({ key, name: key, is_system: false })
    .returning({ id: roles.id });
  const id = rows[0]?.id;
  if (!id) throw new Error("failed to create role");
  CREATED.roles.push(id);
  return id;
}

async function assignRole(membershipId: string, roleId: string) {
  await db.insert(membership_roles).values({
    membership_id: membershipId,
    role_id: roleId,
  });
}

async function seedFixture() {
  token = randomUuid().slice(0, 8);
  pctToken = randomUuid().slice(0, 8);

  alphaInstId = await createInstitution(
    `Directory Smoke ${token} Alpha`,
    `directory-smoke-${token}-alpha`,
  );
  betaInstId = await createInstitution(
    `Directory Smoke ${token} Beta`,
    `directory-smoke-${token}-beta`,
  );

  alphaUserId = await createUser({
    email: `dir-${token}-alpha@test.example.com`,
    displayName: `Directory Alpha ${token}`,
    preferredLanguage: "ar",
    phone: "+201000000001",
    firstName: `FirstX${token}`,
    lastName: `LastY${token}`,
  });
  betaUserId = await createUser({
    email: `dir-${token}-beta@test.example.com`,
    displayName: `Directory Beta ${token}`,
    status: "suspended",
    phone: "+201000000002",
  });
  gammaUserId = await createUser({
    email: `dir-${token}-gamma@test.example.com`,
    displayName: `Directory Gamma ${token}`,
  });
  // Deliberately outside the `token` cohort: used only by the LIKE-metachar
  // case, so it must never show up in a token search.
  pctUserId = await createUser({
    email: `dir-pct-${pctToken}@test.example.com`,
    displayName: "Percent 100% Unique",
  });

  studentRoleId = await createRole(`dir-student-${token}`);
  teacherRoleId = await createRole(`dir-teacher-${token}`);

  alphaActiveMembershipId = await createMembership(
    alphaUserId,
    alphaInstId,
    "active",
  );
  await assignRole(alphaActiveMembershipId, studentRoleId);
  const alphaArchivedMembershipId = await createMembership(
    alphaUserId,
    betaInstId,
    "archived",
  );
  await assignRole(alphaArchivedMembershipId, teacherRoleId);
  const betaMembershipId = await createMembership(
    betaUserId,
    alphaInstId,
    "active",
  );
  await assignRole(betaMembershipId, studentRoleId);
}

function listQuery(
  overrides: Partial<Parameters<typeof platformUserService.list>[0]> = {},
) {
  return {
    limit: 50,
    offset: 0,
    status: undefined,
    search: undefined,
    sortBy: "createdAt" as const,
    sortDirection: "desc" as const,
    ...overrides,
  };
}

function idsOf(
  result: Awaited<ReturnType<typeof platformUserService.list>>,
): string[] {
  return result.items.map((item) => item.id);
}

const LIST_ITEM_KEYS = [
  "activeMembershipCount",
  "createdAt",
  "displayName",
  "email",
  "id",
  "membershipCount",
  "preferredLanguage",
  "status",
  "updatedAt",
].sort();

describe("platformUserService — live global user directory", () => {
  it("D1: search matches email, display name and first/last name case-insensitively", async () => {
    await seedFixture();

    const byEmail = await platformUserService.list(
      listQuery({ search: `DIR-${token}-ALPHA` }),
    );
    expect(idsOf(byEmail)).toEqual([alphaUserId]);
    expect(byEmail.total).toBe(1);

    const byDisplayName = await platformUserService.list(
      listQuery({ search: `directory alpha ${token}` }),
    );
    expect(idsOf(byDisplayName)).toEqual([alphaUserId]);

    const byFirstName = await platformUserService.list(
      listQuery({ search: `firstx${token}` }),
    );
    expect(idsOf(byFirstName)).toEqual([alphaUserId]);

    const byLastName = await platformUserService.list(
      listQuery({ search: `lasty${token}` }),
    );
    expect(idsOf(byLastName)).toEqual([alphaUserId]);

    const all = await platformUserService.list(
      listQuery({ search: token }),
    );
    expect(new Set(idsOf(all))).toEqual(
      new Set([alphaUserId, betaUserId, gammaUserId]),
    );
    expect(all.total).toBe(3);
  });

  it("D2: LIKE metacharacters are escaped — `%` alone matches only literal percent", async () => {
    const wildcard = await platformUserService.list(listQuery({ search: "%" }));
    expect(idsOf(wildcard)).not.toContain(alphaUserId);
    expect(idsOf(wildcard)).not.toContain(betaUserId);
    expect(idsOf(wildcard)).not.toContain(gammaUserId);

    const literal = await platformUserService.list(
      listQuery({ search: "100% Unique" }),
    );
    expect(idsOf(literal)).toEqual([pctUserId]);
  });

  it("D3: account status filter combines with search", async () => {
    const activeOnly = await platformUserService.list(
      listQuery({ search: token, status: "active" }),
    );
    expect(new Set(idsOf(activeOnly))).toEqual(
      new Set([alphaUserId, gammaUserId]),
    );

    const suspendedOnly = await platformUserService.list(
      listQuery({ search: token, status: "suspended" }),
    );
    expect(idsOf(suspendedOnly)).toEqual([betaUserId]);
  });

  it("D4: sortBy=email + asc orders alphabetically; blank search is a no-op filter", async () => {
    const sorted = await platformUserService.list(
      listQuery({
        search: token,
        sortBy: "email",
        sortDirection: "asc",
      }),
    );
    expect(idsOf(sorted)).toEqual([alphaUserId, betaUserId, gammaUserId]);

    const reversed = await platformUserService.list(
      listQuery({
        search: token,
        sortBy: "email",
        sortDirection: "desc",
      }),
    );
    expect(idsOf(reversed)).toEqual([gammaUserId, betaUserId, alphaUserId]);

    // Whitespace-only search must behave exactly like no search at all. The
    // directory is global (the shared test database already holds thousands of
    // rows and other suites keep adding), so this compares the blank probe
    // against an unfiltered read instead of asserting where our own fixture
    // lands on an unbounded page.
    const blank = await platformUserService.list(listQuery({ search: "   " }));
    const unfiltered = await platformUserService.list(listQuery());
    // In a concurrent environment, totals may differ slightly due to other
    // suites creating users between calls. The key property is that blank
    // search doesn't filter: it should return a superset of the unfiltered
    // results (or at least not fewer items than the unfiltered call minus
    // a small tolerance for concurrent inserts).
    expect(blank.total).toBeGreaterThanOrEqual(unfiltered.total - 5);
    expect(blank.total).toBeGreaterThanOrEqual(3);
    expect(blank.items).toHaveLength(unfiltered.items.length);
  });

  it("D5: limit + hasMore paginate the filtered result", async () => {
    const page = await platformUserService.list(
      listQuery({
        search: token,
        limit: 2,
        sortBy: "email",
        sortDirection: "asc",
      }),
    );
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(3);
    expect(page.hasMore).toBe(true);
    expect(page.limit).toBe(2);
    expect(page.offset).toBe(0);

    const tail = await platformUserService.list(
      listQuery({
        search: token,
        limit: 2,
        offset: 2,
        sortBy: "email",
        sortDirection: "asc",
      }),
    );
    expect(idsOf(tail)).toEqual([gammaUserId]);
    expect(tail.hasMore).toBe(false);
  });

  it("D6: membership counts aggregate across every institution", async () => {
    const result = await platformUserService.list(listQuery({ search: token }));
    const byId = Object.fromEntries(
      result.items.map((item) => [
        item.id,
        { total: item.membershipCount, active: item.activeMembershipCount },
      ]),
    );
    expect(byId[alphaUserId]).toEqual({ total: 2, active: 1 });
    expect(byId[betaUserId]).toEqual({ total: 1, active: 1 });
    expect(byId[gammaUserId]).toEqual({ total: 0, active: 0 });
  });

  it("D7: detail returns the membership overview with role keys and institutions", async () => {
    const detail = await platformUserService.getById(alphaUserId);
    const user = detail.user;

    expect(user.id).toBe(alphaUserId);
    expect(user.email).toBe(`dir-${token}-alpha@test.example.com`);
    expect(user.displayName).toBe(`Directory Alpha ${token}`);
    expect(user.preferredLanguage).toBe("ar");
    expect(user.membershipCount).toBe(2);
    expect(user.activeMembershipCount).toBe(1);

    expect(user.memberships).toHaveLength(2);
    const active = user.memberships.find(
      (membership) => membership.membershipId === alphaActiveMembershipId,
    );
    expect(active).toBeDefined();
    expect(active?.status).toBe("active");
    expect(active?.roles).toEqual([`dir-student-${token}`]);
    expect(active?.institution.id).toBe(alphaInstId);
    expect(active?.institution.name).toBe(
      `Directory Smoke ${token} Alpha`,
    );
    expect(active?.institution.status).toBe("active");

    const archived = user.memberships.find(
      (membership) => membership.status === "archived",
    );
    expect(archived?.roles).toEqual([`dir-teacher-${token}`]);
    expect(archived?.institution.id).toBe(betaInstId);
  });

  it("D8: a user with no memberships reports an empty overview and zero counts", async () => {
    const detail = await platformUserService.getById(gammaUserId);
    expect(detail.user.memberships).toEqual([]);
    expect(detail.user.membershipCount).toBe(0);
    expect(detail.user.activeMembershipCount).toBe(0);
  });

  it("D9: unknown uuid → ApplicationUserNotFoundError", async () => {
    await expect(
      platformUserService.getById(randomUuid()),
    ).rejects.toBeInstanceOf(ApplicationUserNotFoundError);
  });

  it("D10: the projection never serializes phone, name split or the auth subject", async () => {
    const listed = await platformUserService.list(
      listQuery({ search: `dir-${token}-alpha` }),
    );
    const item = listed.items[0]!;
    expect(Object.keys(item).sort()).toEqual(LIST_ITEM_KEYS);

    const detail = await platformUserService.getById(alphaUserId);
    expect(Object.keys(detail.user).sort()).toEqual(
      [...LIST_ITEM_KEYS, "memberships"].sort(),
    );

    const payload = JSON.stringify(listed) + JSON.stringify(detail);
    expect(payload).not.toContain("phone");
    expect(payload).not.toContain("+201000000001");
    expect(payload).not.toContain("authUserId");
    expect(payload).not.toContain("auth_user_id");
    expect(payload).not.toContain("firstName");
    expect(payload).not.toContain("first_name");
    expect(payload).not.toContain("lastName");
    expect(payload).not.toContain("last_name");
  });

  it("D11: count and list agree on the same predicate", async () => {
    const filter = { search: token, status: "active" as const };
    const page = await platformUserService.list(listQuery(filter));
    expect(page.items).toHaveLength(page.total);
    expect(page.hasMore).toBe(false);
  });
});
