import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ListPlatformUsersQuery } from "@education-template/shared";
import { ApplicationUserNotFoundError } from "../../lib/errors/app-errors.js";

/**
 * Platform user directory service (Phase 3 — Prompt 5).
 *
 * Proves the two properties the live database cannot observe cheaply: the
 * bounded round-trip count (page + count + one grouped aggregate, never one
 * query per row) and that the explicit mapper is the projection boundary —
 * a repository row carrying extra columns still yields a DTO with exactly the
 * declared fields.
 */

const { mockRepo } = vi.hoisted(() => ({
  mockRepo: {
    page: vi.fn(),
    count: vi.fn(),
    membershipCounts: vi.fn(),
    findById: vi.fn(),
    membershipsFor: vi.fn(),
  },
}));

vi.mock("./platform-user.repository.js", () => ({
  platformUserRepository: mockRepo,
}));

import { platformUserService } from "./platform-user.service.js";

const ROW = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  email: "learner@example.com",
  displayName: "Amina Learner",
  status: "active" as const,
  preferredLanguage: "ar" as const,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-02T00:00:00.000Z"),
};

const ROW_B = {
  ...ROW,
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  email: "other@example.com",
  displayName: "Other Person",
  status: "suspended" as const,
  preferredLanguage: "en" as const,
};

function query(overrides: Partial<ListPlatformUsersQuery> = {}) {
  return {
    limit: 20,
    offset: 0,
    status: undefined,
    search: undefined,
    sortBy: "createdAt" as const,
    sortDirection: "desc" as const,
    ...overrides,
  } as ListPlatformUsersQuery;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("platformUserService.list", () => {
  it("S1: exactly three repository calls for any page size (no per-row query)", async () => {
    mockRepo.page.mockResolvedValue([ROW, ROW_B, { ...ROW, id: ROW_B.id }]);
    mockRepo.count.mockResolvedValue(120);
    mockRepo.membershipCounts.mockResolvedValue(
      new Map([
        [ROW.id, { total: 2, active: 1 }],
        [ROW_B.id, { total: 1, active: 1 }],
      ]),
    );

    await platformUserService.list(query({ limit: 3 }));

    expect(mockRepo.page).toHaveBeenCalledTimes(1);
    expect(mockRepo.count).toHaveBeenCalledTimes(1);
    expect(mockRepo.membershipCounts).toHaveBeenCalledTimes(1);
    expect(mockRepo.findById).not.toHaveBeenCalled();
    expect(mockRepo.membershipsFor).not.toHaveBeenCalled();
  });

  it("S2: the aggregate receives only the ids of the returned page", async () => {
    mockRepo.page.mockResolvedValue([ROW, ROW_B]);
    mockRepo.count.mockResolvedValue(2);
    mockRepo.membershipCounts.mockResolvedValue(new Map());

    await platformUserService.list(query());

    expect(mockRepo.membershipCounts).toHaveBeenCalledWith([
      ROW.id,
      ROW_B.id,
    ]);
  });

  it("S3: a user absent from the aggregate reports zero counts", async () => {
    mockRepo.page.mockResolvedValue([ROW]);
    mockRepo.count.mockResolvedValue(1);
    mockRepo.membershipCounts.mockResolvedValue(new Map());

    const result = await platformUserService.list(query());

    expect(result.items[0]!.membershipCount).toBe(0);
    expect(result.items[0]!.activeMembershipCount).toBe(0);
  });

  it("S4: hasMore derives from total, limit and offset", async () => {
    mockRepo.page.mockResolvedValue([ROW]);
    mockRepo.count.mockResolvedValue(41);
    mockRepo.membershipCounts.mockResolvedValue(new Map());

    const firstPage = await platformUserService.list(
      query({ limit: 20, offset: 0 }),
    );
    expect(firstPage.hasMore).toBe(true);

    const lastPage = await platformUserService.list(
      query({ limit: 20, offset: 40 }),
    );
    expect(lastPage.hasMore).toBe(false);
  });

  it("S5: an empty search resolves to no filter", async () => {
    mockRepo.page.mockResolvedValue([]);
    mockRepo.count.mockResolvedValue(0);
    mockRepo.membershipCounts.mockResolvedValue(new Map());

    await platformUserService.list(query({ search: "   " }));

    expect(mockRepo.page).toHaveBeenCalledWith(
      expect.objectContaining({ search: undefined }),
    );
    expect(mockRepo.count).toHaveBeenCalledWith(
      expect.objectContaining({ search: undefined }),
    );
  });

  it("S6: the item mapper drops columns the repository never declares", async () => {
    const bloatedRow = {
      ...ROW,
      phone: "+201000000001",
      authUserId: "raw-auth-subject",
      firstName: "Amina",
      lastName: "Learner",
    } as unknown as typeof ROW;
    mockRepo.page.mockResolvedValue([bloatedRow]);
    mockRepo.count.mockResolvedValue(1);
    mockRepo.membershipCounts.mockResolvedValue(
      new Map([[ROW.id, { total: 1, active: 1 }]]),
    );

    const result = await platformUserService.list(query());
    const item = result.items[0]!;

    expect(Object.keys(item).sort()).toEqual([
      "activeMembershipCount",
      "createdAt",
      "displayName",
      "email",
      "id",
      "membershipCount",
      "preferredLanguage",
      "status",
      "updatedAt",
    ]);
    expect(JSON.stringify(result)).not.toContain("+201000000001");
    expect(JSON.stringify(result)).not.toContain("raw-auth-subject");
    expect(JSON.stringify(result)).not.toContain("firstName");
  });
});

describe("platformUserService.getById", () => {
  it("S7: unknown user rejects with ApplicationUserNotFoundError before any membership read", async () => {
    mockRepo.findById.mockResolvedValue(null);

    await expect(
      platformUserService.getById("22222222-2222-4222-8222-222222222222"),
    ).rejects.toBeInstanceOf(ApplicationUserNotFoundError);
    expect(mockRepo.membershipsFor).not.toHaveBeenCalled();
  });

  it("S8: derives the counts from the membership overview (two calls, no count query)", async () => {
    mockRepo.findById.mockResolvedValue(ROW);
    mockRepo.membershipsFor.mockResolvedValue([
      {
        membershipId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        status: "active",
        joinedAt: new Date("2026-01-01T00:00:00.000Z"),
        roles: ["student"],
        institution: {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          name: "Alpha Academy",
          slug: "alpha",
          status: "active",
        },
      },
      {
        membershipId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        status: "archived",
        joinedAt: new Date("2025-01-01T00:00:00.000Z"),
        roles: ["teacher"],
        institution: {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          name: "Beta College",
          slug: "beta",
          status: "archived",
        },
      },
    ]);

    const detail = await platformUserService.getById(ROW.id);

    expect(mockRepo.findById).toHaveBeenCalledWith(ROW.id);
    expect(mockRepo.membershipsFor).toHaveBeenCalledTimes(1);
    expect(mockRepo.count).not.toHaveBeenCalled();
    expect(mockRepo.membershipCounts).not.toHaveBeenCalled();
    expect(detail.user.membershipCount).toBe(2);
    expect(detail.user.activeMembershipCount).toBe(1);
    expect(detail.user.memberships).toHaveLength(2);
    expect(detail.user.memberships[0]!.roles).toEqual(["student"]);
  });

  it("S9: dates serialize to ISO instants and role arrays are copied, not shared", async () => {
    const memberships = [
      {
        membershipId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        status: "active" as const,
        joinedAt: new Date("2026-01-01T00:00:00.000Z"),
        roles: ["student"],
        institution: {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          name: "Alpha Academy",
          slug: "alpha",
          status: "active" as const,
        },
      },
    ];
    mockRepo.findById.mockResolvedValue(ROW);
    mockRepo.membershipsFor.mockResolvedValue(memberships);

    const detail = await platformUserService.getById(ROW.id);

    expect(detail.user.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(detail.user.memberships[0]!.joinedAt).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    detail.user.memberships[0]!.roles.push("admin");
    expect(memberships[0]!.roles).toEqual(["student"]);
  });
});
