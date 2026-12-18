import { and, asc, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { grade_items, subject_offerings } from "@education-template/database/schema";
import type { NewGradeItem } from "@education-template/database/schema";

export interface GradeItemRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  name: string;
  source_type: "manual" | "assessment";
  source_assessment_id: string | null;
  max_points: string;
  status: "draft" | "released" | "archived";
  created_by_membership_id: string;
  updated_by_membership_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface OfferingLockRow extends Record<string, unknown> {
  id: string;
  status: "active" | "archived";
}

export const gradeItemRepository = {
  /**
   * Subject offering FOR UPDATE lock. Every scoped Grades material write
   * acquires this FIRST and re-checks `status = 'active'` inside the txn to
   * prevent a stale active→archive→write sequence.
   */
  async lockOfferingForUpdate(db: DbExecutor, institutionId: string, offeringId: string): Promise<OfferingLockRow | null> {
    const rows = await db.execute<OfferingLockRow>(sql`
      SELECT id, status FROM ${subject_offerings}
      WHERE institution_id = ${institutionId} AND id = ${offeringId}
      FOR UPDATE
    `);
    return rows[0] ?? null;
  },

  /** Grade item SELECT FOR UPDATE without an offering pre-filter. */
  async lockGradeItemForUpdate(db: DbExecutor, institutionId: string, itemId: string): Promise<GradeItemRow | null> {
    const rows = await db.execute<GradeItemRow>(sql`
      SELECT * FROM ${grade_items}
      WHERE institution_id = ${institutionId} AND id = ${itemId}
      FOR UPDATE
    `);
    return rows[0] ?? null;
  },

  /** Current teaching assignment FOR UPDATE (role-agnostic), scoped lock. */
  async lockCurrentTaForUpdate(
    db: DbExecutor,
    institutionId: string,
    offeringId: string,
    membershipId: string,
  ): Promise<boolean> {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT id FROM teaching_assignments
      WHERE institution_id = ${institutionId}
        AND subject_offering_id = ${offeringId}
        AND institution_membership_id = ${membershipId}
      FOR UPDATE
    `);
    return rows.length > 0;
  },

  /** Read-only current-TA existence check (read paths, no row lock). */
  async existsCurrentTaAssignment(
    db: DbExecutor,
    institutionId: string,
    offeringId: string,
    membershipId: string,
  ): Promise<boolean> {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT id FROM teaching_assignments
      WHERE institution_id = ${institutionId}
        AND subject_offering_id = ${offeringId}
        AND institution_membership_id = ${membershipId}
      LIMIT 1
    `);
    return rows.length > 0;
  },

  async findById(db: DbExecutor, institutionId: string, itemId: string): Promise<GradeItemRow | null> {
    const rows = await db.execute<GradeItemRow>(sql`
      SELECT * FROM ${grade_items}
      WHERE institution_id = ${institutionId} AND id = ${itemId}
    `);
    return rows[0] ?? null;
  },

  /** Delete-guard: subject offering has grade items. */
  async existsItemsForOffering(db: DbExecutor, institutionId: string, offeringId: string): Promise<boolean> {
    const rows = await db
      .select({ id: grade_items.id })
      .from(grade_items)
      .where(and(eq(grade_items.institution_id, institutionId), eq(grade_items.subject_offering_id, offeringId)))
      .limit(1);
    return rows.length > 0;
  },

  /** Item LIMIT guard: a subject offering may hold at most 100 grade items. */
  async countItemsForOffering(db: DbExecutor, institutionId: string, offeringId: string): Promise<number> {
    const rows = await db.execute<{ count: string }>(sql`
      SELECT COUNT(*)::text AS count FROM ${grade_items}
      WHERE institution_id = ${institutionId} AND subject_offering_id = ${offeringId}
    `);
    return Number(rows[0]?.count ?? 0);
  },

  /** Delete-guard: a grade item may not be deleted while it owns entries. */
  async hasEntries(db: DbExecutor, institutionId: string, itemId: string): Promise<boolean> {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT id FROM grade_entries
      WHERE institution_id = ${institutionId} AND grade_item_id = ${itemId}
      LIMIT 1
    `);
    return rows.length > 0;
  },

  async insert(db: DbExecutor, values: NewGradeItem): Promise<GradeItemRow> {
    const rows = await db.insert(grade_items).values(values).returning();
    return rows[0] as unknown as GradeItemRow;
  },

  async update(db: DbExecutor, institutionId: string, itemId: string, patch: { name?: string; status?: "draft" | "released" | "archived"; updated_by_membership_id?: string }) {
    const updates: Record<string, unknown> = { updated_at: new Date() };
    if (patch.name !== undefined) updates["name"] = patch.name;
    if (patch.status !== undefined) updates["status"] = patch.status;
    if (patch.updated_by_membership_id !== undefined) updates["updated_by_membership_id"] = patch.updated_by_membership_id;
    const rows = await db
      .update(grade_items)
      .set(updates as Partial<typeof grade_items.$inferInsert>)
      .where(and(eq(grade_items.institution_id, institutionId), eq(grade_items.id, itemId)))
      .returning();
    return rows[0] as unknown as GradeItemRow | undefined;
  },

  async remove(db: DbExecutor, institutionId: string, itemId: string): Promise<boolean> {
    const rows = await db
      .delete(grade_items)
      .where(and(eq(grade_items.institution_id, institutionId), eq(grade_items.id, itemId)))
      .returning({ id: grade_items.id });
    return rows.length > 0;
  },

  async listForOffering(db: DbExecutor, institutionId: string, offeringId: string): Promise<GradeItemRow[]> {
    const rows = await db
      .select()
      .from(grade_items)
      .where(and(eq(grade_items.institution_id, institutionId), eq(grade_items.subject_offering_id, offeringId)))
      .orderBy(asc(grade_items.created_at), asc(grade_items.id));
    return rows as unknown as GradeItemRow[];
  },
};
