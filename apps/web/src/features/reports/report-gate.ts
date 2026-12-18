import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useFeatureEnabled } from "@/features/institution-config";

export function useReportGate() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution();
  const authorization = useAuthorization();
  const { enabled: featureEnabled } = useFeatureEnabled("reports");

  const scopeReady =
    isAuthenticated &&
    isReady &&
    Boolean(applicationUser?.id) &&
    Boolean(selectedInstitutionId) &&
    Boolean(selectedInstitution?.membershipId) &&
    !authorization.isLoading &&
    !authorization.isError;

  return {
    applicationUserId: applicationUser?.id ?? null,
    institutionMembershipId: selectedInstitution?.membershipId ?? null,
    institutionId: selectedInstitutionId,
    persona: [...authorization.roles].sort().join("+") || "unresolved",
    reportsRead: scopeReady && featureEnabled && authorization.can("reports.read"),
    ownAttendanceRead:
      scopeReady &&
      featureEnabled &&
      authorization.roles.includes("student") &&
      authorization.can("attendance.read"),
    featureEnabled,
    scopeReady,
  };
}
