import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export function useGradeGate() {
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
    canReadOwn: scopeReady && authorization.can("grades.read_own"),
    canReadAuthorized: scopeReady && authorization.can("grades.read_authorized"),
    canManage: scopeReady && authorization.can("grades.manage"),
    broadManageScope:
      scopeReady &&
      authorization.can("grades.manage") &&
      authorization.can("academics.manage"),
    scopeReady,
  };
}

export function assertGradeWriteReady(
  gate: ReturnType<typeof useGradeGate>,
) {
  if (
    !gate.scopeReady ||
    !gate.canManage ||
    !gate.applicationUserId ||
    !gate.institutionMembershipId ||
    !gate.institutionId
  ) {
    throw new Error("Grade write is unavailable");
  }
}