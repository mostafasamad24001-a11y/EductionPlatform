import { sql } from "drizzle-orm";
import type {
  PlatformMembershipStatus,
  PlatformUserSortBy,
  PlatformUserSortDirection,
  PlatformUserStatus,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";

export type PlatformUserRow = {
  id: string;
  email: string;
  displayName: string | null;
  status: PlatformUserStatus;
  preferredLanguage: "en" | "ar";
  createdAt: Date;
  updatedAt: Date;
};

export type ListPlatformUsersFilter = {
  readonly limit: number;
  readonly offset: number;
  readonly status?: PlatformUserStatus;
  readonly search?: string;
  readonly sortBy: PlatformUserSortBy;
  readonly sortDirection: PlatformUserSortDirection;
};

export type PlatformUserMembershipCounts = Readonly<{
  total: number;
  active: number;
}>;

export type PlatformUserMembershipRow = {
  membershipId: string;
  status: PlatformMembershipStatus;
  joinedAt: Date;
  roles: string[];
  institution: {
    id: string;
    name: string;
    slug: string;
    status: "active" | "suspended" | "archived";
  };
};

type RawUserRow = {
  id: string;
  email: string;
  display_name: string | null;
  status: PlatformUserStatus;
  preferred_language: string;
  created_at: Date | string;
  updated_at: Date | string;
};

function rowsOf<T>(value: unknown): T[] {
  return value as T[];
}

function toUserRecord(row: RawUserRow): PlatformUserRow {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    status: row.status,
    // The database CHECK constraint allows only these values.
    preferredLanguage: row.preferred_language === "ar" ? "ar" : "en",
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

export const platformUserRepository = {
  async page(filter: ListPlatformUsersFilter): Promise<PlatformUserRow[]> {
    const rows = rowsOf<RawUserRow>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_user_page"(
          ${filter.status ?? null},
          ${filter.search?.trim() || null},
          ${filter.sortBy},
          ${filter.sortDirection},
          ${filter.limit},
          ${filter.offset}
        )
      `),
    );
    return rows.map(toUserRecord);
  },

  async count(filter: {
    readonly status?: PlatformUserStatus;
    readonly search?: string;
  }): Promise<number> {
    const rows = rowsOf<{ value: string | number }>(
      await getDb().execute(sql`
        SELECT "app_security"."platform_user_count"(
          ${filter.status ?? null}, ${filter.search?.trim() || null}
        ) AS "value"
      `),
    );
    return Number(rows[0]?.value ?? 0);
  },

  async membershipCounts(
    userIds: readonly string[],
  ): Promise<Map<string, PlatformUserMembershipCounts>> {
    const counts = new Map<string, PlatformUserMembershipCounts>();
    if (userIds.length === 0) return counts;
    const ids = sql`ARRAY[${sql.join(
      userIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )}]::uuid[]`;
    const rows = rowsOf<{ user_id: string; total: string | number; active: string | number }>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_user_membership_counts"(${ids})
      `),
    );
    for (const row of rows) {
      counts.set(row.user_id, {
        total: Number(row.total),
        active: Number(row.active),
      });
    }
    return counts;
  },

  async findById(id: string): Promise<PlatformUserRow | null> {
    const rows = rowsOf<RawUserRow>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_user_find"(${id}::uuid)
      `),
    );
    return rows[0] ? toUserRecord(rows[0]) : null;
  },

  async membershipsFor(userId: string): Promise<PlatformUserMembershipRow[]> {
    const rows = rowsOf<{
      membership_id: string;
      status: PlatformMembershipStatus;
      joined_at: Date | string;
      institution_id: string;
      institution_name: string;
      institution_slug: string;
      institution_status: "active" | "suspended" | "archived";
      roles: string[];
    }>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_user_memberships"(${userId}::uuid)
      `),
    );
    return rows.map((row) => ({
      membershipId: row.membership_id,
      status: row.status,
      joinedAt: row.joined_at instanceof Date ? row.joined_at : new Date(row.joined_at),
      roles: row.roles ?? [],
      institution: {
        id: row.institution_id,
        name: row.institution_name,
        slug: row.institution_slug,
        status: row.institution_status,
      },
    }));
  },
};
