import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

/**
 * Shared enable gate for the configuration read query.
 *
 * Fail closed — a query fires only when the user is authenticated, the
 * institution selection is ready, authorization is resolved, and the caller
 * holds `institutions.manage` (the same permission the API enforces).
 */
export function useInstitutionConfigReadGate(): {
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
    can("institutions.manage");

  return { institutionId: selectedInstitutionId, enabled };
}

/**
 * Write gate for the configuration mutation.
 *
 * Fail closed — the mutationFn must check canWrite before HTTP and throw
 * InstitutionConfigWriteUnavailableError instead of calling tenantApiClient
 * when the principal is not allowed.
 */
export function useInstitutionConfigWriteGate(): {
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
    can("institutions.manage");

  return { institutionId: canWrite ? selectedInstitutionId : null, canWrite };
}
