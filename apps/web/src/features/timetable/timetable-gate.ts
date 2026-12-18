import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuthorization } from "@/features/authorization/use-authorization";

/**
 * Single source of truth for the timetable identity/tenant/permission scope.
 *
 * Returns every dimension the timetable query hooks need, so hooks never
 * re-derive identity/tenant/permission separately.
 *
 * enabled requires ALL of:
 *   - authenticated
 *   - institution context ready
 *   - selected institution exists (institutionId)
 *   - application user exists (applicationUserId)
 *   - institution membership exists (institutionMembershipId)
 *   - authorization loaded
 *   - authorization not errored
 *   - can("timetable.read")
 *
 * manageScope = enabled && can("timetable.manage").
 *
 * manageScope is NOT frontend authorization logic �?" it exists only because
 * the frozen backend GET scope changes (read-only => caller-scoped; manage =>
 * full same-tenant). The backend still enforces the actual scope on every
 * request; the frontend never re-filters caller scope client-side.
 */
export interface TimetableReadGate {
  institutionId: string | null;
  institutionMembershipId: string | null;
  applicationUserId: string | null;
  manageScope: boolean;
  enabled: boolean;
}

export function useTimetableReadGate(): TimetableReadGate {
  const { isAuthenticated } = useAuth();
  const { selectedInstitutionId, selectedInstitution, isReady } =
    useInstitution();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { isLoading, isError, can } = useAuthorization();

  const applicationUserId = applicationUser?.id ?? null;
  const institutionMembershipId = selectedInstitution?.membershipId ?? null;

  const enabled =
    isAuthenticated &&
    isReady &&
    Boolean(selectedInstitutionId) &&
    Boolean(applicationUserId) &&
    Boolean(institutionMembershipId) &&
    !isLoading &&
    !isError &&
    can("timetable.read");

  const manageScope = enabled && can("timetable.manage");

  return {
    institutionId: selectedInstitutionId,
    institutionMembershipId,
    applicationUserId,
    manageScope,
    enabled,
  };
}
