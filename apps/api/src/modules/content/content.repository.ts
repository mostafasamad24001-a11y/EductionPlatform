import { and, eq, sql } from "drizzle-orm";
import { content_items, teaching_assignments } from "@education-template/database";
import type { NewContentItem } from "@education-template/database";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { ContentAccessPolicy } from "./content-policy.js";

export interface ContentItemContext extends Record<string, unknown> {
  contentItemId: string;
  subjectOfferingId: string;
  institutionId: string;
  title: string;
  description: string | null;
  contentType: "file" | "url";
  externalUrl: string | null;
  status: "draft" | "published" | "archived";
  createdByMembershipId: string;
  updatedByMembershipId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ContentItemRow extends Record<string, unknown> {
  id: string;
  institutionId: string;
  subjectOfferingId: string;
  title: string;
  description: string | null;
  contentType: "file" | "url";
  externalUrl: string | null;
  status: "draft" | "published" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

export const contentRepository = {
  async lockOffering(db: DbExecutor, institutionId: string, offeringId: string) {
    const rows = await db.execute<{
      subjectOfferingId: string;
      subjectId: string;
      subjectName: string;
      cohortId: string;
      cohortName: string;
      termId: string;
      termName: string;
      yearId: string;
      yearName: string;
      offeringStatus: string;
      subjectStatus: string;
      termStatus: string;
      yearStatus: string;
      cohortStatus: string;
      timezone: string;
    }>(sql`
      SELECT so.id AS "subjectOfferingId", sub.id AS "subjectId", sub.name AS "subjectName",
        c.id AS "cohortId", c.name AS "cohortName", t.id AS "termId", t.name AS "termName",
        y.id AS "yearId", y.name AS "yearName", so.status AS "offeringStatus",
        sub.status AS "subjectStatus", t.status AS "termStatus", y.status AS "yearStatus",
        c.status AS "cohortStatus", i.timezone
      FROM subject_offerings so
      JOIN institutions i ON i.id = so.institution_id
      JOIN subjects sub ON sub.institution_id = so.institution_id AND sub.id = so.subject_id
      JOIN academic_terms t ON t.institution_id = so.institution_id AND t.id = so.academic_term_id
      JOIN academic_years y ON y.institution_id = t.institution_id AND y.id = t.academic_year_id
      JOIN academic_cohorts c ON c.institution_id = so.institution_id AND c.id = so.academic_cohort_id
      WHERE so.institution_id = ${institutionId} AND so.id = ${offeringId}
      FOR UPDATE OF so
    `);
    return rows[0] ?? null;
  },

  async lockTeachingAssignment(
    db: DbExecutor,
    institutionId: string,
    offeringId: string,
    membershipId: string,
  ) {
    const rows = await db
      .select({ id: teaching_assignments.id })
      .from(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.institution_id, institutionId),
          eq(teaching_assignments.subject_offering_id, offeringId),
          eq(teaching_assignments.institution_membership_id, membershipId),
        ),
      )
      .limit(1)
      .for("update");
    return rows[0] ?? null;
  },

  async getContext(
    db: DbExecutor,
    institutionId: string,
    contentItemId: string,
    policy: ContentAccessPolicy,
    lock = false,
  ): Promise<ContentItemContext | null> {
    const lockSql = lock ? sql.raw("FOR UPDATE OF ci") : sql.raw("");
    const rows = await db.execute<ContentItemContext>(sql`
      SELECT ci.id AS "contentItemId", ci.subject_offering_id AS "subjectOfferingId",
        ci.institution_id AS "institutionId", ci.title, ci.description,
        ci.content_type AS "contentType", ci.external_url AS "externalUrl",
        ci.status, ci.created_by_membership_id AS "createdByMembershipId",
        ci.updated_by_membership_id AS "updatedByMembershipId",
        ci.created_at AS "createdAt", ci.updated_at AS "updatedAt"
      FROM content_items ci
      WHERE ci.institution_id = ${institutionId} AND ci.id = ${contentItemId}
        AND (${policy.broad} OR EXISTS (
          SELECT 1 FROM teaching_assignments ta
          WHERE ta.institution_id = ci.institution_id
            AND ta.subject_offering_id = ci.subject_offering_id
            AND ta.institution_membership_id = ${policy.callerMembershipId}
        ))
      ${lockSql}
    `);
    return rows[0] ?? null;
  },

  async create(db: DbExecutor, value: NewContentItem): Promise<string> {
    const rows = await db
      .insert(content_items)
      .values(value)
      .returning({ id: content_items.id });
    return rows[0]!.id;
  },

  async update(
    db: DbExecutor,
    institutionId: string,
    id: string,
    values: Partial<NewContentItem>,
  ): Promise<void> {
    await db
      .update(content_items)
      .set(values)
      .where(and(eq(content_items.institution_id, institutionId), eq(content_items.id, id)));
  },

  async hasItemsForOffering(
    db: DbExecutor,
    institutionId: string,
    offeringId: string,
  ): Promise<boolean> {
    const rows = await db
      .select({ id: content_items.id })
      .from(content_items)
      .where(
        and(
          eq(content_items.institution_id, institutionId),
          eq(content_items.subject_offering_id, offeringId),
        ),
      )
      .limit(1);
    return rows.length > 0;
  },
};

