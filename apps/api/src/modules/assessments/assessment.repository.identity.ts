import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { institution_memberships, application_users } from "@education-template/database/schema";
import type { IdentitySummaryRow } from "./assessment.repository.types.js";

export async function findIdentitySummaries(
  db: DbExecutor,
  institutionId: string,
  membershipIds: string[],
): Promise<Map<string, IdentitySummaryRow>> {
  const map = new Map<string, IdentitySummaryRow>();
  if (membershipIds.length === 0) return map;
  const idsClause = sql.join(membershipIds.map((id) => sql`${id}`), sql`, `);
  const rows = await db.execute<IdentitySummaryRow>(sql`
    SELECT im.id as membership_id, au.display_name, au.avatar_url
    FROM ${institution_memberships} im
    LEFT JOIN ${application_users} au ON au.id = im.user_id
    WHERE im.institution_id = ${institutionId} AND im.id IN (${idsClause})
  `);
  for (const r of rows) {
    map.set(r.membership_id, r);
  }
  return map;
}

