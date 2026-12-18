import { apiClient, ApiClientError } from "@/lib/api-client";
import {
  notifyInstitutionLifecycle,
  type InstitutionLifecycleCode,
} from "@/lib/tenant-lifecycle";

/** Error codes that mean the institution has left active status. */
const LIFECYCLE_CODES: readonly string[] = [
  "INSTITUTION_SUSPENDED",
  "INSTITUTION_ARCHIVED",
];

function isLifecycleCode(code: string): code is InstitutionLifecycleCode {
  return LIFECYCLE_CODES.includes(code);
}

/**
 * Tenant-scoped API request helper.
 *
 * Thin wrapper around the core apiClient that adds X-Institution-Id.
 * Delegates to the single transport — no separate networking stack.
 *
 * Token freshness: getAccessToken() is called at request time.
 * Institution ID is also resolved at request time from the caller.
 *
 * Fails locally if institutionId is missing or empty.
 * Never sends X-Institution-Id: undefined or empty string.
 *
 * Lifecycle side effect: a 403 carrying INSTITUTION_SUSPENDED or
 * INSTITUTION_ARCHIVED notifies the lifecycle registry before rethrowing,
 * so the InstitutionProvider can clear the stale selection (Phase 3).
 */
export async function tenantApiClient<T>(
  path: string,
  institutionId: string,
  options: { method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT"; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  if (!institutionId || institutionId.trim() === "") {
    throw new Error(
      "tenantApiClient: institutionId is required. No tenant request may occur without a valid selection.",
    );
  }

  try {
    return await apiClient<T>(path, {
      ...options,
      headers: {
        "X-Institution-Id": institutionId,
      },
    });
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      error.status === 403 &&
      isLifecycleCode(error.code)
    ) {
      notifyInstitutionLifecycle(institutionId, error.code);
    }
    throw error;
  }
}
