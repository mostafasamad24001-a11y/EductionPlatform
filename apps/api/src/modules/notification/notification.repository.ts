import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import {
  application_users,
  institution_memberships,
  notifications,
} from "@education-template/database/schema";

type DatabaseSchema = typeof import("@education-template/database/schema");
export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

// ---------------------------------------------------------------------------
// Read queries (no transaction)
// ---------------------------------------------------------------------------

export async function listNotifications(
  db: DbExecutor,
  institutionId: string,
  membershipId: string,
  limit: number,
  offset: number,
  unreadOnly: boolean,
) {
  const limitPlusOne = limit + 1;

  const rows = await db.execute<{
    id: string;
    event_type: string;
    title: string;
    body: string;
    target_path: string;
    created_at: string;
    read_at: string | null;
  }>(sql`
    SELECT
      n.id,
      n.event_type,
      n.title,
      n.body,
      n.target_path,
      nr.created_at,
      nr.read_at
    FROM notification_recipients nr
    INNER JOIN notifications n ON n.institution_id = nr.institution_id AND n.id = nr.notification_id
    WHERE nr.institution_id = ${institutionId}
      AND nr.membership_id = ${membershipId}
      ${unreadOnly ? sql`AND nr.read_at IS NULL` : sql``}
    ORDER BY nr.created_at DESC, nr.id DESC
    LIMIT ${limitPlusOne}
    OFFSET ${offset}
  `);

  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);

  return {
    notifications: items.map((r) => ({
      id: r.id,
      eventType: r.event_type,
      title: r.title,
      body: r.body,
      targetPath: r.target_path,
      createdAt: r.created_at,
      readAt: r.read_at,
    })),
    limit,
    offset,
    hasMore,
  };
}

export async function getUnreadCount(
  db: DbExecutor,
  institutionId: string,
  membershipId: string,
) {
  const rows = await db.execute<{ count: string }>(sql`
    SELECT COUNT(*)::text AS count
    FROM notification_recipients
    WHERE institution_id = ${institutionId}
      AND membership_id = ${membershipId}
      AND read_at IS NULL
  `);

  return { count: Number(rows[0]?.count ?? "0") };
}

// ---------------------------------------------------------------------------
// Mark-read queries (transaction required)
// ---------------------------------------------------------------------------

export async function markOneRead(
  tx: DbExecutor,
  institutionId: string,
  membershipId: string,
  notificationId: string,
) {
  // Attempt UPDATE first (idempotent — returns existing readAt if already read)
  const updated = await tx.execute<{ read_at: string }>(sql`
    UPDATE notification_recipients
    SET read_at = now()
    WHERE institution_id = ${institutionId}
      AND membership_id = ${membershipId}
      AND notification_id = ${notificationId}
      AND read_at IS NULL
    RETURNING read_at
  `);

  if (updated.length > 0) {
    return { readAt: updated[0]!.read_at, changed: true };
  }

  // Fallback: check if the row exists at all (already read or doesn't exist)
  const existing = await tx.execute<{ read_at: string | null }>(sql`
    SELECT read_at
    FROM notification_recipients
    WHERE institution_id = ${institutionId}
      AND membership_id = ${membershipId}
      AND notification_id = ${notificationId}
    LIMIT 1
  `);

  if (existing.length === 0) {
    return null; // NOT FOUND
  }

  // Already read — return existing readAt (idempotent)
  return { readAt: existing[0]!.read_at!, changed: false };
}

export async function markAllRead(
  tx: DbExecutor,
  institutionId: string,
  membershipId: string,
) {
  const updated = await tx.execute<{ read_at: string }>(sql`
    UPDATE notification_recipients
    SET read_at = now()
    WHERE institution_id = ${institutionId}
      AND membership_id = ${membershipId}
      AND read_at IS NULL
    RETURNING read_at
  `);

  return { updatedCount: updated.length };
}

// ---------------------------------------------------------------------------
// Notification creation queries (transaction required)
// ---------------------------------------------------------------------------

export async function resolveEligibleRecipients(
  tx: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
) {
  const rows = await tx.execute<{ institution_membership_id: string }>(sql`
    SELECT DISTINCT oe.institution_membership_id
    FROM offering_enrollments oe
    JOIN institution_memberships im
      ON im.institution_id = oe.institution_id
      AND im.id = oe.institution_membership_id
    JOIN application_users au
      ON au.id = im.user_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${subjectOfferingId}
      AND oe.status IN ('active', 'completed')
      AND im.status = 'active'
      AND au.status = 'active'
  `);

  return rows.map((r) => r.institution_membership_id);
}

/**
 * Resolve every ACTIVE membership of the institution that holds the given
 * permission (via its system-role mapping). Recipient resolution stays a
 * Notifications-owned concern: source domains pass a permission key, never a
 * hand-built recipient list, and a role-name shortcut is never used.
 */
export async function resolvePermissionRecipients(
  tx: DbExecutor,
  institutionId: string,
  permissionKey: string,
): Promise<string[]> {
  const rows = await tx.execute<{ membership_id: string }>(sql`
    SELECT DISTINCT im.id AS membership_id
    FROM institution_memberships im
    JOIN membership_roles mr ON mr.membership_id = im.id
    JOIN role_permissions rp ON rp.role_id = mr.role_id
    JOIN permissions p ON p.id = rp.permission_id
    JOIN application_users au ON au.id = im.user_id
    WHERE im.institution_id = ${institutionId}
      AND im.status = 'active'
      AND au.status = 'active'
      AND p.key = ${permissionKey}
  `);

  return rows.map((r) => r.membership_id);
}

export async function resolveActiveMembershipRecipients(
  tx: DbExecutor,
  institutionId: string,
  membershipIds: readonly string[],
): Promise<string[]> {
  if (membershipIds.length === 0) return [];
  const rows = await tx
    .select({ membershipId: institution_memberships.id })
    .from(institution_memberships)
    .innerJoin(
      application_users,
      eq(application_users.id, institution_memberships.user_id),
    )
    .where(
      and(
        eq(institution_memberships.institution_id, institutionId),
        inArray(institution_memberships.id, [...membershipIds]),
        eq(institution_memberships.status, "active"),
        eq(application_users.status, "active"),
      ),
    );
  return rows.map((row) => row.membershipId);
}

export async function insertNotification(
  tx: DbExecutor,
  institutionId: string,
  eventType: string,
  title: string,
  body: string,
  targetPath: string,
  actorMembershipId: string | null,
  sourceEntityType: string,
  sourceEntityId: string,
) {
  const inserted = await tx
    .insert(notifications)
    .values({
      institution_id: institutionId,
      event_type: eventType,
      title,
      body,
      target_path: targetPath,
      actor_membership_id: actorMembershipId,
      source_entity_type: sourceEntityType,
      source_entity_id: sourceEntityId,
    })
    .onConflictDoNothing({
      target: [
        notifications.institution_id,
        notifications.source_entity_type,
        notifications.source_entity_id,
        notifications.event_type,
      ],
    })
    .returning({ id: notifications.id });

  return inserted.length > 0 ? inserted[0]!.id : null;
}

export async function insertRecipients(
  tx: DbExecutor,
  institutionId: string,
  notificationId: string,
  membershipIds: string[],
) {
  if (membershipIds.length === 0) return;

  for (const mid of membershipIds) {
    await tx.execute(sql`
      INSERT INTO notification_recipients (institution_id, notification_id, membership_id)
      VALUES (${institutionId}::uuid, ${notificationId}::uuid, ${mid}::uuid)
      ON CONFLICT (notification_id, membership_id)
      DO NOTHING
    `);
  }
}
