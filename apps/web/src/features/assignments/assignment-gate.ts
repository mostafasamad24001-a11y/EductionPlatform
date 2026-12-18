import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export function useAssignmentGate() {
  const { isAuthenticated } = useAuth(); const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution(); const authorization = useAuthorization();
  const scopeReady = isAuthenticated && isReady && Boolean(applicationUser?.id) && Boolean(selectedInstitutionId) &&
    Boolean(selectedInstitution?.membershipId) && !authorization.isLoading && !authorization.isError;
  return { applicationUserId: applicationUser?.id ?? null,
    institutionMembershipId: selectedInstitution?.membershipId ?? null, institutionId: selectedInstitutionId,
    canRead: scopeReady && authorization.can("assignments.read"),
    canSubmit: scopeReady && authorization.can("assignments.read") && authorization.can("assignments.submit"),
    canManage: scopeReady && authorization.can("assignments.manage"),
    broadManageScope: scopeReady && authorization.can("assignments.manage") && authorization.can("academics.manage"),
    scopeReady };
}
export function assertAssignmentWriteReady(gate: ReturnType<typeof useAssignmentGate>, submission = false) {
  const permitted = submission ? gate.canSubmit : gate.canManage;
  if (!gate.scopeReady || !permitted || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId)
    throw new Error("Assignment write is unavailable");
}
