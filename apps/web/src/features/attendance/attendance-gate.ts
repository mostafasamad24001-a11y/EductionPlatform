import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export function useAttendanceGate() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution();
  const authorization = useAuthorization();
  const scopeReady = isAuthenticated && isReady && Boolean(applicationUser?.id) &&
    Boolean(selectedInstitutionId) && Boolean(selectedInstitution?.membershipId) &&
    !authorization.isLoading && !authorization.isError;
  return {
    applicationUserId: applicationUser?.id ?? null,
    institutionMembershipId: selectedInstitution?.membershipId ?? null,
    institutionId: selectedInstitutionId,
    canReadOwn: scopeReady && authorization.can("attendance.read"),
    canRecord: scopeReady && authorization.can("attendance.record"),
    scopeReady,
  };
}
