import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export function useAssessmentGate() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution();
  const authorization = useAuthorization();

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
    canRead: scopeReady && authorization.can("assessments.read"),
    canTake: scopeReady && authorization.can("assessments.read") && authorization.can("assessments.take"),
    canManage: scopeReady && authorization.can("assessments.manage"),
    broadManageScope:
      scopeReady &&
      authorization.can("assessments.manage") &&
      authorization.can("academics.manage"),
    scopeReady,
  };
}

export function assertAssessmentWriteReady(
  gate: ReturnType<typeof useAssessmentGate>,
  take = false,
) {
  const permitted = take ? gate.canTake : gate.canManage;
  if (
    !gate.scopeReady ||
    !permitted ||
    !gate.applicationUserId ||
    !gate.institutionMembershipId ||
    !gate.institutionId
  ) {
    throw new Error("Assessment write is unavailable");
  }
}
