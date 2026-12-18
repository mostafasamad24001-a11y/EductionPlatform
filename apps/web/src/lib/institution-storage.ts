const STORAGE_PREFIX = "education-template:selected-institution";

/**
 * User-namespaced localStorage key for selected institution.
 *
 * Format: `education-template:selected-institution:<applicationUserId>`
 * This prevents cross-account preference leakage when User B logs in
 * after User A in the same browser.
 *
 * The stored value is an institution ID (UUID) — not a credential.
 * JWT, access tokens, refresh tokens are NEVER stored here.
 */

function storageKey(applicationUserId: string): string {
  return `${STORAGE_PREFIX}:${applicationUserId}`;
}

/**
 * Persist the selected institution ID for the given user.
 * Stores in localStorage under a namespaced key.
 */
export function persistSelectedInstitution(
  applicationUserId: string,
  institutionId: string,
): void {
  try {
    localStorage.setItem(storageKey(applicationUserId), institutionId);
  } catch {
    // localStorage full or unavailable — silently degrade
  }
}

/**
 * Restore the persisted selected institution ID for the given user.
 * Returns null if nothing stored or if localStorage is unavailable.
 */
export function restoreSelectedInstitution(
  applicationUserId: string,
): string | null {
  try {
    return localStorage.getItem(storageKey(applicationUserId));
  } catch {
    return null;
  }
}

/**
 * Clear the persisted selected institution for the given user.
 * Called on logout or when selection becomes invalid.
 */
export function clearSelectedInstitution(applicationUserId: string): void {
  try {
    localStorage.removeItem(storageKey(applicationUserId));
  } catch {
    // Silently degrade
  }
}
