import { sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";

/**
 * Institution membership as returned by the discovery endpoint.
 * Derives selectability from institution + membership status.
 */
export interface DiscoveredInstitution {
  id: string;
  name: string;
  slug: string;
  membershipId: string;
  membershipStatus: "invited" | "active" | "suspended" | "archived";
  institutionStatus: "active" | "suspended" | "archived";
  selectable: boolean;
}

/**
 * Discover institutions for the authenticated user.
 *
 * Single joined query: institution_memberships + institutions.
 * No roles, permissions, or platform-admin data.
 * No cross-user access — applicationUserId is the only filter.
 *
 * Returns ALL memberships (including non-active) so the frontend
 * can render appropriate state for unavailable institutions.
 * The `selectable` flag indicates ACTIVE institution + ACTIVE membership.
 */
export async function discoverInstitutions(
  applicationUserId: string,
): Promise<DiscoveredInstitution[]> {
  const db = getDb();

  const rows = await db.execute<{
    mapped_application_user_id: string;
    institution_id: string;
    institution_name: string;
    institution_slug: string;
    institution_status: "active" | "suspended" | "archived";
    membership_id: string;
    membership_status: "invited" | "active" | "suspended" | "archived";
  }>(sql`select * from "app_security"."request_my_institutions"()`);

  return rows
    .filter((row) => row.mapped_application_user_id === applicationUserId)
    .map((row) => ({
    id: row.institution_id,
    name: row.institution_name,
    slug: row.institution_slug,
    membershipId: row.membership_id,
    membershipStatus: row.membership_status,
    institutionStatus: row.institution_status,
      selectable:
        row.institution_status === "active" &&
        row.membership_status === "active",
    }));
}
