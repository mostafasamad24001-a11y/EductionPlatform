import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

/**
 * Shared enable gate for ALL calendar read queries.
 *
 * Fail closed — a query fires only when:
 * - the user is authenticated
 * - institution selection is ready
 * - a selectedInstitutionId exists
 * - authorization context is loaded and grants academics.read
 *
 * (Calendar reads use academics.read, same as academic read endpoints)
 */
export function useCalendarReadGate(): {
  institutionId: string | null;
  enabled: boolean;
} {
  const { isAuthenticated } = useAuth();
  const { selectedInstitutionId, isReady } = useInstitution();
  const { isLoading, isError, can } = useAuthorization();

  const enabled =
    isAuthenticated &&
    isReady &&
    Boolean(selectedInstitutionId) &&
    !isLoading &&
    !isError &&
    can("academics.read");

  return {
    institutionId: selectedInstitutionId,
    enabled,
  };
}

/**
 * Write gate for ALL calendar mutation hooks.
 *
 * Fail closed — mutationFn must check canWrite before HTTP.
 * When canWrite is false or institutionId is null, the mutation hook
 * must throw CalendarWriteUnavailableError instead of calling tenantApiClient.
 *
 * Calendar writes use academics.manage, same as academic write endpoints.
 */
export function useCalendarWriteGate(): {
  institutionId: string | null;
  canWrite: boolean;
} {
  const { isAuthenticated } = useAuth();
  const { selectedInstitutionId, isReady } = useInstitution();
  const { isLoading, isError, can } = useAuthorization();

  const canWrite =
    isAuthenticated &&
    isReady &&
    Boolean(selectedInstitutionId) &&
    !isLoading &&
    !isError &&
    can("academics.manage");

  return {
    institutionId: canWrite ? selectedInstitutionId : null,
    canWrite,
  };
}