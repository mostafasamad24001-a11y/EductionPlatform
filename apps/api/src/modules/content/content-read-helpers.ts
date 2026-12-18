import { sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import type { ContentAccessPolicy } from "./content-policy.js";
import { ContentOfferingNotFoundError, ContentItemNotFoundError } from "./content-errors.js";
import type { ContentItemRow } from "./content.repository.js";

export async function assertOfferingAccessible(
  institutionId: string,
  offeringId: string,
  policy: ContentAccessPolicy,
): Promise<void> {
  const db = getDb();
  const rows = await db.execute<{ id: string }>(sql`
    SELECT so.id
    FROM subject_offerings so
    WHERE so.institution_id = ${institutionId} AND so.id = ${offeringId}
      AND (${policy.broad} OR EXISTS (
        SELECT 1 FROM teaching_assignments ta
        WHERE ta.institution_id = so.institution_id
          AND ta.subject_offering_id = so.id
          AND ta.institution_membership_id = ${policy.callerMembershipId}
      ))
    LIMIT 1
  `);
  if (rows.length === 0) throw new ContentOfferingNotFoundError();
}

export async function assertStudentEnrolled(
  institutionId: string,
  offeringId: string,
  membershipId: string,
): Promise<void> {
  const db = getDb();
  const rows = await db.execute<{ id: string }>(sql`
    SELECT oe.id
    FROM offering_enrollments oe
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${offeringId}
      AND oe.institution_membership_id = ${membershipId}
      AND oe.status IN ('active', 'completed')
    LIMIT 1
  `);
  if (rows.length === 0) throw new ContentOfferingNotFoundError();
}

export async function loadAccessibleItem(
  institutionId: string,
  contentItemId: string,
  policy: ContentAccessPolicy,
): Promise<ContentItemRow> {
  const db = getDb();
  const rows = await db.execute<ContentItemRow>(sql`
    SELECT ci.id, ci.subject_offering_id AS "subjectOfferingId", ci.title, ci.description,
      ci.content_type AS "contentType", ci.external_url AS "externalUrl",
      ci.status, ci.created_at AS "createdAt", ci.updated_at AS "updatedAt"
    FROM content_items ci
    WHERE ci.institution_id = ${institutionId} AND ci.id = ${contentItemId}
      AND (${policy.broad} OR EXISTS (
        SELECT 1 FROM teaching_assignments ta
        WHERE ta.institution_id = ci.institution_id
          AND ta.subject_offering_id = ci.subject_offering_id
          AND ta.institution_membership_id = ${policy.callerMembershipId}
      ))
  `);
  if (rows[0]) {
    const r = rows[0];
    return {
      ...r,
      createdAt: r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt),
      updatedAt: r.updatedAt instanceof Date ? r.updatedAt : new Date(r.updatedAt),
    };
  }
  throw new ContentItemNotFoundError();
}

export async function loadStudentAccessibleItem(
  institutionId: string,
  contentItemId: string,
  membershipId: string,
): Promise<ContentItemRow> {
  const db = getDb();
  const rows = await db.execute<ContentItemRow>(sql`
    SELECT ci.id, ci.subject_offering_id AS "subjectOfferingId", ci.title, ci.description,
      ci.content_type AS "contentType", ci.external_url AS "externalUrl",
      ci.status, ci.created_at AS "createdAt", ci.updated_at AS "updatedAt"
    FROM content_items ci
    WHERE ci.institution_id = ${institutionId} AND ci.id = ${contentItemId}
      AND ci.status = 'published'
      AND EXISTS (
        SELECT 1 FROM offering_enrollments oe
        WHERE oe.institution_id = ci.institution_id
          AND oe.subject_offering_id = ci.subject_offering_id
          AND oe.institution_membership_id = ${membershipId}
          AND oe.status IN ('active', 'completed')
      )
  `);
  if (rows[0]) {
    const r = rows[0];
    return {
      ...r,
      createdAt: r.createdAt instanceof Date ? r.createdAt : new Date(r.createdAt),
      updatedAt: r.updatedAt instanceof Date ? r.updatedAt : new Date(r.updatedAt),
    };
  }
  throw new ContentItemNotFoundError();
}
