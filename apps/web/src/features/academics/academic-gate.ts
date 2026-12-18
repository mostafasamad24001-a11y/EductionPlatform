import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

/**
 * Shared enable gate for ALL academic read queries.
 *
 * Fail closed — a query fires only when:
 * - the user is authenticated
 * - institution selection is ready
 * - a selectedInstitutionId exists
 * - authorization context is loaded and grants academics.read
 *
 * A student (no academics.read) therefore triggers ZERO academic requests.
 * With no selected institution, ZERO academic requests occur.
 */
export function useAcademicReadGate(): {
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
 * Write gate for ALL academic mutation hooks.
 *
 * Fail closed — mutationFn must check canWrite before HTTP.
 * When canWrite is false or institutionId is null, the mutation hook
 * must throw AcademicWriteUnavailableError instead of calling tenantApiClient.
 */
export function useAcademicWriteGate(): {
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
