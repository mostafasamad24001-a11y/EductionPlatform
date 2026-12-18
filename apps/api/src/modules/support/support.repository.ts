import { and, asc, count, desc, eq, gte, ilike, inArray, lte, sql } from "drizzle-orm";
import {
  support_cases,
  support_case_number_counters,
  support_case_messages,
  support_case_status_history,
  support_case_attachments,
  institution_memberships,
  application_users,
} from "@education-template/database/schema";
import type {
  NewSupportCase,
  NewSupportCaseMessage,
  NewSupportCaseStatusHistory,
  NewSupportCaseAttachment,
} from "@education-template/database/schema";
import type { SupportCaseStatus } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

/**
 * Support V2 repository (Phase 8, Prompt 7).
 *
 * Projection separation is enforced HERE, at the data layer:
 *  - `listPublicMessages` never reads internal rows (the WHERE clause is part
 *    of the query, not a post-filter), so a requester leak is impossible even
 *    if a service misbehaves;
 *  - staff queries explicitly join requester context only where allowed.
 *
 * Every statement is tenant-anchored by institution_id (server-derived); no
 * caller ever supplies a tenant.
 */

const displayNameSql = sql<string>`COALESCE(
  NULLIF(${application_users.display_name}, ''),
  NULLIF(TRIM(CONCAT(COALESCE(${application_users.first_name}, ''), ' ', COALESCE(${application_users.last_name}, ''))), ''),
  ${application_users.email}
)`;

const timelineDisplayNameSql = sql<string>`COALESCE(
  NULLIF(au.display_name, ''),
  NULLIF(TRIM(CONCAT(COALESCE(au.first_name, ''), ' ', COALESCE(au.last_name, ''))), ''),
  au.email
)`;

const requesterJoin = and(
  eq(institution_memberships.institution_id, support_cases.institution_id),
  eq(institution_memberships.id, support_cases.requester_membership_id),
);

const requesterUserJoin = and(
  eq(application_users.id, institution_memberships.user_id),
);

const caseSummaryColumns = {
  id: support_cases.id,
  caseNumber: support_cases.case_number,
  subject: support_cases.subject,
  status: support_cases.status,
  version: support_cases.version,
  resolvedAt: support_cases.resolved_at,
  closedAt: support_cases.closed_at,
  lastActivityAt: support_cases.last_activity_at,
  createdAt: support_cases.created_at,
  requesterMembershipId: support_cases.requester_membership_id,
} as const;

/**
 * Queue sort allowlist mapped to typed columns (Prompt 8). A sort key is only
 * ever a key of this record — never a string interpolated into SQL — so
 * `sortBy` cannot be used for injection.
 */
const STAFF_CASE_SORT_COLUMNS = {
  lastActivity: support_cases.last_activity_at,
  createdAt: support_cases.created_at,
} as const;

export interface StaffQueueFilters {
  status: SupportCaseStatus | null;
  /** Subject substring term (already bounded by schema). */
  q: string | null;
  /** Case number already normalized to `SC-\d{6,}` (null = no exact match). */
  caseNumber: string | null;
  createdFrom: Date | null;
  createdTo: Date | null;
  activityFrom: Date | null;
  activityTo: Date | null;
  sortBy: "lastActivity" | "createdAt";
  sortOrder: "asc" | "desc";
}

export interface SupportTimelineEventRow extends Record<string, unknown> {
  id: string;
  eventType: "case_created" | "message" | "internal_note" | "status_changed";
  occurredAt: Date | string;
  actorMembershipId: string;
  actorDisplayName: string;
  body: string | null;
  fromStatus: string | null;
  toStatus: string | null;
}

/** Escape LIKE/ILIKE metacharacters so a search term is matched literally. */
function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export const supportRepository = {
  // -------------------------------------------------------------------------
  // Case number (per-tenant atomic counter; no COUNT(*), no global exposure)
  // -------------------------------------------------------------------------

  async nextCaseNumber(tx: DbExecutor, institutionId: string): Promise<string> {
    const rows = await tx
      .insert(support_case_number_counters)
      .values({ institution_id: institutionId, last_number: 1 })
      .onConflictDoUpdate({
        target: support_case_number_counters.institution_id,
        set: { last_number: sql`${support_case_number_counters.last_number} + 1` },
      })
      .returning({ last_number: support_case_number_counters.last_number });
    const row = rows[0];
    if (!row) {
      // Prompt-6 lesson: a builder insert must return rows; zero rows is a
      // programming error, never a retryable state.
      throw new Error("support case number counter update returned no row");
    }
    return `SC-${String(row.last_number).padStart(6, "0")}`;
  },

  // -------------------------------------------------------------------------
  // Cases
  // -------------------------------------------------------------------------

  async insertCase(tx: DbExecutor, values: NewSupportCase): Promise<string> {
    const rows = await tx
      .insert(support_cases)
      .values(values)
      .returning({ id: support_cases.id });
    const row = rows[0];
    if (!row) throw new Error("support case insert returned no row");
    return row.id;
  },

  /** Case row with requester display context (staff + own-case projections). */
  async findCaseWithRequester(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
  ) {
    const rows = await tx
      .select({
        ...caseSummaryColumns,
        requesterDisplayName: displayNameSql,
      })
      .from(support_cases)
      .innerJoin(institution_memberships, requesterJoin)
      .innerJoin(application_users, requesterUserJoin)
      .where(
        and(eq(support_cases.institution_id, institutionId), eq(support_cases.id, caseId)),
      )
      .limit(1);
    return rows[0] ?? null;
  },

  /** Row-locked case read for status CAS commands. */
  async findCaseForUpdate(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
  ) {
    const rows = await tx
      .select({
        id: support_cases.id,
        caseNumber: support_cases.case_number,
        status: support_cases.status,
        version: support_cases.version,
        requesterMembershipId: support_cases.requester_membership_id,
      })
      .from(support_cases)
      .where(
        and(eq(support_cases.institution_id, institutionId), eq(support_cases.id, caseId)),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  },

  async listOwnCases(
    tx: DbExecutor,
    institutionId: string,
    requesterMembershipId: string,
    status: SupportCaseStatus | null,
    limit: number,
    offset: number,
  ) {
    const where = status
      ? and(
          eq(support_cases.institution_id, institutionId),
          eq(support_cases.requester_membership_id, requesterMembershipId),
          eq(support_cases.status, status),
        )
      : and(
          eq(support_cases.institution_id, institutionId),
          eq(support_cases.requester_membership_id, requesterMembershipId),
        );
    return tx
      .select({
        id: support_cases.id,
        caseNumber: support_cases.case_number,
        subject: support_cases.subject,
        status: support_cases.status,
        version: support_cases.version,
        lastActivityAt: support_cases.last_activity_at,
        createdAt: support_cases.created_at,
      })
      .from(support_cases)
      .where(where)
      .orderBy(desc(support_cases.last_activity_at), desc(support_cases.id))
      .limit(limit + 1)
      .offset(offset);
  },

  async listStaffCases(
    tx: DbExecutor,
    institutionId: string,
    filters: StaffQueueFilters,
    limit: number,
    offset: number,
  ) {
    const conditions = [eq(support_cases.institution_id, institutionId)];
    if (filters.status) conditions.push(eq(support_cases.status, filters.status));
    if (filters.q) {
      conditions.push(
        ilike(support_cases.subject, `%${escapeLikePattern(filters.q)}%`),
      );
    }
    if (filters.caseNumber) {
      conditions.push(eq(support_cases.case_number, filters.caseNumber));
    }
    if (filters.createdFrom) {
      conditions.push(gte(support_cases.created_at, filters.createdFrom));
    }
    if (filters.createdTo) {
      conditions.push(lte(support_cases.created_at, filters.createdTo));
    }
    if (filters.activityFrom) {
      conditions.push(gte(support_cases.last_activity_at, filters.activityFrom));
    }
    if (filters.activityTo) {
      conditions.push(lte(support_cases.last_activity_at, filters.activityTo));
    }
    const where = and(...conditions);
    const sortColumn = STAFF_CASE_SORT_COLUMNS[filters.sortBy];
    const order = filters.sortOrder === "asc" ? asc : desc;
    return tx
      .select({
        ...caseSummaryColumns,
        requesterDisplayName: displayNameSql,
      })
      .from(support_cases)
      .innerJoin(institution_memberships, requesterJoin)
      .innerJoin(application_users, requesterUserJoin)
      .where(where)
      .orderBy(order(sortColumn), order(support_cases.id))
      .limit(limit + 1)
      .offset(offset);
  },

  /** Server-computed queue counts (GROUP BY status; same authorization as queue). */
  async countStaffCasesByStatus(
    tx: DbExecutor,
    institutionId: string,
  ): Promise<{ status: SupportCaseStatus; count: number }[]> {
    const rows = await tx
      .select({ status: support_cases.status, count: count() })
      .from(support_cases)
      .where(eq(support_cases.institution_id, institutionId))
      .groupBy(support_cases.status);
    return rows.map((row) => ({
      status: row.status as SupportCaseStatus,
      count: row.count,
    }));
  },

  /** Optimistic-concurrency status write; true only when the CAS matched. */
  async casUpdateStatus(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
    expectedVersion: number,
    patch: {
      status: SupportCaseStatus;
      resolved_at?: Date | null;
      closed_at?: Date | null;
      updated_at: Date;
    },
  ): Promise<boolean> {
    const updated = await tx
      .update(support_cases)
      .set({ ...patch, version: sql`${support_cases.version} + 1` })
      .where(
        and(
          eq(support_cases.institution_id, institutionId),
          eq(support_cases.id, caseId),
          eq(support_cases.version, expectedVersion),
        ),
      )
      .returning({ id: support_cases.id });
    return updated.length === 1;
  },

  async touchLastActivity(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
    at: Date,
  ): Promise<void> {
    await tx
      .update(support_cases)
      .set({ last_activity_at: at })
      .where(
        and(eq(support_cases.institution_id, institutionId), eq(support_cases.id, caseId)),
      );
  },

  // -------------------------------------------------------------------------
  // Messages (public replies + internal notes; server-owned visibility)
  // -------------------------------------------------------------------------

  async insertMessage(tx: DbExecutor, values: NewSupportCaseMessage): Promise<string> {
    const rows = await tx
      .insert(support_case_messages)
      .values(values)
      .returning({ id: support_case_messages.id });
    const row = rows[0];
    if (!row) throw new Error("support case message insert returned no row");
    return row.id;
  },

  /**
   * Requester projection: the WHERE clause hard-codes visibility='public';
   * internal rows are never read for requester queries.
   */
  async listPublicMessages(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
  ) {
    return tx
      .select({
        id: support_case_messages.id,
        authorMembershipId: support_case_messages.author_membership_id,
        authorDisplayName: displayNameSql,
        body: support_case_messages.body,
        createdAt: support_case_messages.created_at,
      })
      .from(support_case_messages)
      .innerJoin(institution_memberships, and(
        eq(institution_memberships.institution_id, support_case_messages.institution_id),
        eq(institution_memberships.id, support_case_messages.author_membership_id),
      ))
      .innerJoin(application_users, eq(application_users.id, institution_memberships.user_id))
      .where(
        and(
          eq(support_case_messages.institution_id, institutionId),
          eq(support_case_messages.case_id, caseId),
          eq(support_case_messages.visibility, "public"),
        ),
      )
      .orderBy(support_case_messages.created_at, support_case_messages.id);
  },

  /** Staff projection: every message, visibility carried explicitly. */
  async listAllMessages(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
  ) {
    return tx
      .select({
        id: support_case_messages.id,
        authorMembershipId: support_case_messages.author_membership_id,
        authorDisplayName: displayNameSql,
        visibility: support_case_messages.visibility,
        body: support_case_messages.body,
        createdAt: support_case_messages.created_at,
      })
      .from(support_case_messages)
      .innerJoin(institution_memberships, and(
        eq(institution_memberships.institution_id, support_case_messages.institution_id),
        eq(institution_memberships.id, support_case_messages.author_membership_id),
      ))
      .innerJoin(application_users, eq(application_users.id, institution_memberships.user_id))
      .where(
        and(
          eq(support_case_messages.institution_id, institutionId),
          eq(support_case_messages.case_id, caseId),
        ),
      )
      .orderBy(support_case_messages.created_at, support_case_messages.id);
  },

  // -------------------------------------------------------------------------
  // Status history (requester-safe lifecycle record)
  // -------------------------------------------------------------------------

  async insertStatusHistory(
    tx: DbExecutor,
    values: NewSupportCaseStatusHistory,
  ): Promise<string> {
    const rows = await tx
      .insert(support_case_status_history)
      .values(values)
      .returning({ id: support_case_status_history.id });
    const row = rows[0];
    if (!row) throw new Error("support case status history insert returned no row");
    return row.id;
  },

  async listStatusHistory(tx: DbExecutor, institutionId: string, caseId: string) {
    return tx
      .select({
        id: support_case_status_history.id,
        fromStatus: support_case_status_history.from_status,
        toStatus: support_case_status_history.to_status,
        actorMembershipId: support_case_status_history.actor_membership_id,
        actorDisplayName: displayNameSql,
        occurredAt: support_case_status_history.occurred_at,
      })
      .from(support_case_status_history)
      .innerJoin(institution_memberships, and(
        eq(institution_memberships.institution_id, support_case_status_history.institution_id),
        eq(institution_memberships.id, support_case_status_history.actor_membership_id),
      ))
      .innerJoin(application_users, eq(application_users.id, institution_memberships.user_id))
      .where(
        and(
          eq(support_case_status_history.institution_id, institutionId),
          eq(support_case_status_history.case_id, caseId),
        ),
      )
      .orderBy(support_case_status_history.occurred_at, support_case_status_history.id);
  },

  // -------------------------------------------------------------------------
  // Attachments (Phase-5 generalized private storage relation)
  // -------------------------------------------------------------------------

  async insertAttachments(
    tx: DbExecutor,
    rows: readonly NewSupportCaseAttachment[],
  ): Promise<void> {
    if (rows.length === 0) return;
    await tx.insert(support_case_attachments).values([...rows]);
  },

  /** Attachments for a set of messages, grouped by message (safe metadata only). */
  async listAttachmentsForMessages(
    tx: DbExecutor,
    institutionId: string,
    messageIds: readonly string[],
  ) {
    if (messageIds.length === 0) return [];
    return tx
      .select({
        id: support_case_attachments.id,
        messageId: support_case_attachments.message_id,
        objectKey: support_case_attachments.object_key,
        originalFilename: support_case_attachments.original_filename,
        contentType: support_case_attachments.content_type,
        byteSize: support_case_attachments.byte_size,
        contentSha256: support_case_attachments.content_sha256,
        createdAt: support_case_attachments.created_at,
      })
      .from(support_case_attachments)
      .where(
        and(
          eq(support_case_attachments.institution_id, institutionId),
          inArray(support_case_attachments.message_id, [...messageIds]),
        ),
      );
  },

  /**
   * Read one bounded timeline page in the database. Requester callers exclude
   * internal notes in the SQL predicate; neither projection materializes the
   * entire message/history table before applying offset pagination.
   */
  async listTimelinePage(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
    includeInternal: boolean,
    limit: number,
    offset: number,
  ): Promise<SupportTimelineEventRow[]> {
    return tx.execute<SupportTimelineEventRow>(sql`
      WITH timeline_events AS (
        SELECT
          sc.id,
          'case_created'::text AS event_type,
          sc.created_at AS occurred_at,
          sc.requester_membership_id AS actor_membership_id,
          ${timelineDisplayNameSql} AS actor_display_name,
          NULL::text AS body,
          NULL::text AS from_status,
          NULL::text AS to_status
        FROM support_cases sc
        INNER JOIN institution_memberships im
          ON im.institution_id = sc.institution_id
          AND im.id = sc.requester_membership_id
        INNER JOIN application_users au ON au.id = im.user_id
        WHERE sc.institution_id = ${institutionId}
          AND sc.id = ${caseId}

        UNION ALL

        SELECT
          scm.id,
          CASE WHEN scm.visibility = 'internal' THEN 'internal_note' ELSE 'message' END::text,
          scm.created_at,
          scm.author_membership_id,
          ${timelineDisplayNameSql},
          scm.body,
          NULL::text,
          NULL::text
        FROM support_case_messages scm
        INNER JOIN institution_memberships im
          ON im.institution_id = scm.institution_id
          AND im.id = scm.author_membership_id
        INNER JOIN application_users au ON au.id = im.user_id
        WHERE scm.institution_id = ${institutionId}
          AND scm.case_id = ${caseId}
          AND (${includeInternal} OR scm.visibility = 'public')

        UNION ALL

        SELECT
          sh.id,
          'status_changed'::text,
          sh.occurred_at,
          sh.actor_membership_id,
          ${timelineDisplayNameSql},
          NULL::text,
          sh.from_status::text,
          sh.to_status::text
        FROM support_case_status_history sh
        INNER JOIN institution_memberships im
          ON im.institution_id = sh.institution_id
          AND im.id = sh.actor_membership_id
        INNER JOIN application_users au ON au.id = im.user_id
        WHERE sh.institution_id = ${institutionId}
          AND sh.case_id = ${caseId}
          AND NOT (sh.from_status IS NULL AND sh.to_status = 'open')
      )
      SELECT
        id,
        event_type AS "eventType",
        occurred_at AS "occurredAt",
        actor_membership_id AS "actorMembershipId",
        actor_display_name AS "actorDisplayName",
        body,
        from_status AS "fromStatus",
        to_status AS "toStatus"
      FROM timeline_events
      ORDER BY occurred_at DESC, id DESC
      LIMIT ${limit + 1}
      OFFSET ${offset}
    `);
  },

  async findAttachmentForMessage(
    tx: DbExecutor,
    institutionId: string,
    caseId: string,
    messageId: string,
    attachmentId: string,
    visibility?: "public",
  ) {
    const rows = await tx
      .select({
        id: support_case_attachments.id,
        messageId: support_case_attachments.message_id,
        objectKey: support_case_attachments.object_key,
        originalFilename: support_case_attachments.original_filename,
        contentType: support_case_attachments.content_type,
        byteSize: support_case_attachments.byte_size,
        contentSha256: support_case_attachments.content_sha256,
        createdAt: support_case_attachments.created_at,
      })
      .from(support_case_attachments)
      .innerJoin(
        support_case_messages,
        and(
          eq(support_case_messages.institution_id, support_case_attachments.institution_id),
          eq(support_case_messages.id, support_case_attachments.message_id),
        ),
      )
      .where(
        and(
          eq(support_case_attachments.institution_id, institutionId),
          eq(support_case_messages.case_id, caseId),
          eq(support_case_attachments.message_id, messageId),
          eq(support_case_attachments.id, attachmentId),
          visibility === "public"
            ? eq(support_case_messages.visibility, "public")
            : undefined,
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  },
};
