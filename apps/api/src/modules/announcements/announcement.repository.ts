import { and, eq, desc, inArray, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { announcements, institution_memberships, application_users } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AnnouncementRow {
  id: string;
  authorMembershipId: string;
  institutionId: string;
  title: string;
  body: string;
  status: "draft" | "published" | "archived";
  visibility: "all" | "students" | "teachers" | "parents";
  pinned: boolean;
  authorFirstName: string | null;
  authorLastName: string | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function mapRow(row: {
  id: string;
  author_id: string;
  institution_id: string;
  title: string;
  body: string;
  status: string;
  visibility: string;
  pinned: boolean;
  author_first_name: string | null;
  author_last_name: string | null;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
}): AnnouncementRow {
  return {
    id: row.id,
    authorMembershipId: row.author_id,
    institutionId: row.institution_id,
    title: row.title,
    body: row.body,
    status: row.status as AnnouncementRow["status"],
    visibility: row.visibility as AnnouncementRow["visibility"],
    pinned: row.pinned,
    authorFirstName: row.author_first_name,
    authorLastName: row.author_last_name,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const baseSelect = {
  id: announcements.id,
  author_id: announcements.author_id,
  institution_id: announcements.institution_id,
  title: announcements.title,
  body: announcements.body,
  status: announcements.status,
  visibility: announcements.visibility,
  pinned: announcements.pinned,
  author_first_name: application_users.first_name,
  author_last_name: application_users.last_name,
  published_at: announcements.published_at,
  created_at: announcements.created_at,
  updated_at: announcements.updated_at,
} as const;

export const announcementRepository = {
  async findById(
    db: DbExecutor,
    institutionId: string,
    id: string,
    visibleAudiences?: readonly AnnouncementRow["visibility"][],
  ): Promise<AnnouncementRow | null> {
    const rows = await db
      .select(baseSelect)
      .from(announcements)
      .innerJoin(
        institution_memberships,
        eq(announcements.author_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
          visibleAudiences
            ? inArray(announcements.visibility, [...visibleAudiences])
            : undefined,
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findByIdForUpdate(
    db: DbExecutor,
    institutionId: string,
    id: string,
  ): Promise<AnnouncementRow | null> {
    const rows = await db
      .select(baseSelect)
      .from(announcements)
      .innerJoin(
        institution_memberships,
        eq(announcements.author_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
        ),
      )
      .for("update")
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async listManage(
    db: DbExecutor,
    institutionId: string,
    limit: number,
    offset: number,
  ): Promise<{ items: AnnouncementRow[]; hasMore: boolean }> {
    const rows = await db
      .select(baseSelect)
      .from(announcements)
      .innerJoin(
        institution_memberships,
        eq(announcements.author_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(eq(announcements.institution_id, institutionId))
      .orderBy(desc(announcements.created_at), desc(announcements.id))
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(mapRow);

    return { items, hasMore };
  },

  async listPublished(
    db: DbExecutor,
    institutionId: string,
    visibleAudiences: readonly AnnouncementRow["visibility"][],
    limit: number,
    offset: number,
  ): Promise<{ items: AnnouncementRow[]; hasMore: boolean }> {
    const rows = await db
      .select(baseSelect)
      .from(announcements)
      .innerJoin(
        institution_memberships,
        eq(announcements.author_id, institution_memberships.id),
      )
      .innerJoin(
        application_users,
        eq(institution_memberships.user_id, application_users.id),
      )
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.status, "published"),
          inArray(announcements.visibility, [...visibleAudiences]),
        ),
      )
      .orderBy(desc(announcements.published_at), desc(announcements.id))
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(mapRow);

    return { items, hasMore };
  },

  async create(
    db: DbExecutor,
    data: {
      institution_id: string;
      author_id: string;
      title: string;
      body: string;
      status: string;
      visibility: string;
      pinned: boolean;
      created_at: Date;
      updated_at: Date;
    },
  ): Promise<string> {
    const rows = await db
      .insert(announcements)
      .values(data)
      .returning({ id: announcements.id });

    return rows[0]!.id;
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    id: string,
    data: {
      title?: string;
      body?: string;
      visibility?: string;
      updated_at: Date;
    },
  ): Promise<void> {
    await db
      .update(announcements)
      .set(data)
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
        ),
      );
  },

  async publish(
    db: DbExecutor,
    institutionId: string,
    id: string,
    data: {
      published_at: Date;
      updated_at: Date;
    },
  ): Promise<void> {
    await db
      .update(announcements)
      .set({
        status: "published",
        published_at: data.published_at,
        updated_at: data.updated_at,
      })
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
        ),
      );
  },

  async archive(
    db: DbExecutor,
    institutionId: string,
    id: string,
    data: {
      updated_at: Date;
    },
  ): Promise<void> {
    await db
      .update(announcements)
      .set({
        status: "archived",
        updated_at: data.updated_at,
      })
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
        ),
      );
  },

  async delete(
    db: DbExecutor,
    institutionId: string,
    id: string,
  ): Promise<void> {
    await db
      .delete(announcements)
      .where(
        and(
          eq(announcements.institution_id, institutionId),
          eq(announcements.id, id),
        ),
      );
  },
};
