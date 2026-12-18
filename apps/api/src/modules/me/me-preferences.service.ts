import { eq } from "drizzle-orm";
import { application_users } from "@education-template/database";
import { getDb } from "../../lib/db/database.js";
import { NotFoundError } from "../../lib/errors/app-errors.js";

/**
 * Updates the authenticated user's preferred language.
 * Returns the updated preferred language.
 * Throws NotFoundError if the user row is missing (should not happen in practice
 * because requireIdentity ensures the user exists, but kept for completeness).
 */
export async function updateUserPreferredLanguage(
  userId: string,
  preferredLanguage: "en" | "ar",
): Promise<{ preferredLanguage: string }> {
  const db = getDb();
  const result = await db
    .update(application_users)
    .set({
      preferred_language: preferredLanguage,
      updated_at: new Date(),
    })
    .where(eq(application_users.id, userId))
    .returning({ preferred_language: application_users.preferred_language });

  if (result.length === 0) {
    throw new NotFoundError("User not found", "USER_NOT_FOUND");
  }

  return { preferredLanguage: result[0]!.preferred_language };
}