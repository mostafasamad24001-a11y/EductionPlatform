import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { grade_entries, offering_enrollments } from "@education-template/database/schema";
import type { NewGradeEntry } from "@education-template/database/schema";
import { mapPgError } from "../../lib/errors/map-pg-error.js";

export interface GradeEntryRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  grade_item_id: string;
  offering_enrollment_id: string;
  points: string | null;
  source_attempt_id: string | null;
  feedback: string | null;
  created_by_membership_id: string;
  updated_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface OfferingEnrollmentLockRow extends Record<string, unknown> {
  id: string;
  status: "active" | "completed" | "withdrawn";
}

/**
 * Lock the requested offering enrollments FOR UPDATE in deterministic
 * (oe id ASC) order so concurrent writers serialize on the same key sequence —
 * eliminating deadlock windows while preserving submission order.
 */
export async function lockOfferingEnrollmentsForUpdate(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  offeringEnrollmentIds: string[],
): Promise<OfferingEnrollmentLockRow[]> {
  if (offeringEnrollmentIds.length === 0) return [];
  const rows = await db.execute<OfferingEnrollmentLockRow>(sql`
    SELECT id, status FROM ${offering_enrollments}
    WHERE institution_id = ${institutionId}
      AND subject_offering_id = ${offeringId}
      AND id IN (${sql.join(offeringEnrollmentIds.map((id) => sql`${id}`), sql`, `)})
    ORDER BY id ASC
    FOR UPDATE
  `);
  return rows;
}

/** Lock existing entries for an item/enrollment scope in deterministic order. */
export async function lockEntriesForItemAndEnrollments(
  db: DbExecutor,
  institutionId: string,
  itemId: string,
  offeringEnrollmentIds: string[],
): Promise<GradeEntryRow[]> {
  if (offeringEnrollmentIds.length === 0) return [];
  const rows = await db.execute<GradeEntryRow>(sql`
    SELECT * FROM ${grade_entries}
    WHERE institution_id = ${institutionId}
      AND grade_item_id = ${itemId}
      AND offering_enrollment_id IN (${sql.join(offeringEnrollmentIds.map((id) => sql`${id}`), sql`, `)})
    ORDER BY id ASC
    FOR UPDATE
  `);
  return rows;
}

export async function findEntriesForItemAndEnrollments(
  db: DbExecutor,
  institutionId: string,
  itemId: string,
  offeringEnrollmentIds: string[],
): Promise<GradeEntryRow[]> {
  if (offeringEnrollmentIds.length === 0) return [];
  const rows = await db
    .select()
    .from(grade_entries)
    .where(
      and(
        eq(grade_entries.institution_id, institutionId),
        eq(grade_entries.grade_item_id, itemId),
        inArray(grade_entries.offering_enrollment_id, offeringEnrollmentIds),
      ),
    );
  return rows as unknown as GradeEntryRow[];
}

export async function insertGradeEntry(db: DbExecutor, values: NewGradeEntry): Promise<GradeEntryRow> {
  try {
    const rows = await db.insert(grade_entries).values({
      ...values,
      feedback: values.feedback ?? null,
    }).returning();
    return rows[0] as unknown as GradeEntryRow;
  } catch (error) {
    mapPgError(error);
  }
}

export async function updateGradeEntryPoints(
  db: DbExecutor,
  institutionId: string,
  entryId: string,
  patch: {
    points: string | null;
    source_attempt_id: string | null;
    feedback: string | null;
    updated_by_membership_id: string;
  },
): Promise<GradeEntryRow> {
  const rows = await db
    .update(grade_entries)
    .set({
      points: patch.points,
      source_attempt_id: patch.source_attempt_id,
      feedback: patch.feedback,
      updated_by_membership_id: patch.updated_by_membership_id,
      updated_at: new Date(),
    })
    .where(and(eq(grade_entries.institution_id, institutionId), eq(grade_entries.id, entryId)))
    .returning();
  return rows[0] as unknown as GradeEntryRow;
}

/** Delete-guard: an offering enrollment may not be deleted while holding entries. */
export async function existsEntriesForOfferingEnrollment(
  db: DbExecutor,
  institutionId: string,
  offeringEnrollmentId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: grade_entries.id })
    .from(grade_entries)
    .where(
      and(
        eq(grade_entries.institution_id, institutionId),
        eq(grade_entries.offering_enrollment_id, offeringEnrollmentId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function listEntriesForItem(
  db: DbExecutor,
  institutionId: string,
  itemId: string,
): Promise<GradeEntryRow[]> {
  const rows = await db
    .select()
    .from(grade_entries)
    .where(and(eq(grade_entries.institution_id, institutionId), eq(grade_entries.grade_item_id, itemId)))
    .orderBy(asc(grade_entries.offering_enrollment_id), asc(grade_entries.id));
  return rows as unknown as GradeEntryRow[];
}
