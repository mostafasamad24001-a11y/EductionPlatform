import { eq } from "drizzle-orm";
import { application_users } from "@education-template/database";
import { getDb } from "../lib/db/database.js";
import {
  AccountNotLinkedError,
  AccountInvitedError,
  AccountSuspendedError,
  AccountDeactivatedError,
} from "../lib/errors/app-errors.js";

type PreferredLanguage = "ar" | "en";
type AccountStatus = "invited" | "active" | "suspended" | "deactivated";

const VALID_LANGUAGES: readonly string[] = ["ar", "en"];
const VALID_STATUSES: readonly string[] = [
  "invited",
  "active",
  "suspended",
  "deactivated",
];

function isPreferredLanguage(value: string): value is PreferredLanguage {
  return VALID_LANGUAGES.includes(value);
}

function isAccountStatus(value: string): value is AccountStatus {
  return VALID_STATUSES.includes(value);
}

/**
 * Resolved application user — minimal identity context for authenticated requests.
 * Excludes sensitive fields (password hashes are not stored, but raw JWT is excluded).
 */
export interface ResolvedApplicationUser {
  applicationUserId: string;
  authUserId: string;
  email: string;
  displayName: string | null;
  preferredLanguage: PreferredLanguage;
  status: AccountStatus;
}

/**
 * Resolve application user by Supabase auth_user_id.
 *
 * Lookup is ONLY by auth_user_id. No email fallback. No mutation.
 *
 * Throws specific errors for each non-active status:
 * - ACCOUNT_NOT_LINKED: no application user with this auth_user_id
 * - ACCOUNT_INVITED: user exists but status is 'invited'
 * - ACCOUNT_SUSPENDED: user exists but status is 'suspended'
 * - ACCOUNT_DEACTIVATED: user exists but status is 'deactivated'
 */
export async function resolveApplicationUser(
  authUserId: string,
): Promise<ResolvedApplicationUser> {
  const db = getDb();

  const rows = await db
    .select({
      id: application_users.id,
      authUserId: application_users.auth_user_id,
      email: application_users.email,
      displayName: application_users.display_name,
      preferredLanguage: application_users.preferred_language,
      status: application_users.status,
    })
    .from(application_users)
    .where(eq(application_users.auth_user_id, authUserId))
    .limit(1);

  const user = rows[0];
  if (!user) {
    throw new AccountNotLinkedError();
  }

  if (user.status === "invited") {
    throw new AccountInvitedError();
  }
  if (user.status === "suspended") {
    throw new AccountSuspendedError();
  }
  if (user.status === "deactivated") {
    throw new AccountDeactivatedError();
  }

  // At this point status must be "active" (only remaining CHECK-validated value).
  // preferredLanguage is validated by PostgreSQL CHECK constraint IN ('ar', 'en').
  // These type assertions are safe because:
  // 1. The CHECK constraints guarantee valid values at the database level
  // 2. The runtime checks above eliminate all non-"active" status branches
  // 3. Drizzle infers text() as string, but the DB constrains the domain
  const lang = user.preferredLanguage;
  const st = user.status;
  if (!isPreferredLanguage(lang) || !isAccountStatus(st)) {
    throw new AccountNotLinkedError();
  }

  return {
    applicationUserId: user.id,
    authUserId: authUserId,
    email: user.email,
    displayName: user.displayName,
    preferredLanguage: lang,
    status: st,
  };
}
