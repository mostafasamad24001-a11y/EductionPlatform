import { eq, and } from "drizzle-orm";
import { institution_memberships } from "@education-template/database";
import { getDb } from "../../lib/db/database.js";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import * as schema from "@education-template/database/schema";

type DbExecutor =
  | PostgresJsDatabase<typeof schema>
  | PostgresJsTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>;

export interface InstitutionMembershipRecord {
  id: string;
  institutionId: string;
  status: string;
}

export const institutionMembershipRepository = {
  async findByIdForInstitutionForUpdate(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<InstitutionMembershipRecord | null> {
    const rows = await db
      .select({
        id: institution_memberships.id,
        institutionId: institution_memberships.institution_id,
        status: institution_memberships.status,
      })
      .from(institution_memberships)
      .where(and(
        eq(institution_memberships.id, id),
        eq(institution_memberships.institution_id, institutionId),
      ))
      .for("update")
      .limit(1);

    const row = rows[0];
    return row
      ? { id: row.id, institutionId: row.institutionId, status: row.status }
      : null;
  },

  async findByIdForInstitution(
    id: string,
    institutionId: string,
  ): Promise<InstitutionMembershipRecord | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: institution_memberships.id,
        institutionId: institution_memberships.institution_id,
        status: institution_memberships.status,
      })
      .from(institution_memberships)
      .where(
        and(
          eq(institution_memberships.id, id),
          eq(institution_memberships.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      institutionId: row.institutionId,
      status: row.status,
    };
  },
};
