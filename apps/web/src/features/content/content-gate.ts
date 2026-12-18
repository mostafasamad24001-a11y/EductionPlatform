import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useFeatureEnabled } from "@/features/institution-config";

export function useContentGate() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution();
  const authorization = useAuthorization();
  const { enabled: featureEnabled } = useFeatureEnabled("content");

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
    canRead: scopeReady && featureEnabled && authorization.can("content.read"),
    canManage: scopeReady && featureEnabled && authorization.can("content.manage"),
    broadManageScope:
      scopeReady &&
      featureEnabled &&
      authorization.can("content.manage") &&
      authorization.can("academics.manage"),
    featureEnabled,
    scopeReady,
  };
}

export function assertContentWriteReady(gate: ReturnType<typeof useContentGate>) {
  if (
    !gate.scopeReady ||
    !gate.featureEnabled ||
    !gate.canManage ||
    !gate.applicationUserId ||
    !gate.institutionMembershipId ||
    !gate.institutionId
  )
    throw new Error("Content write is unavailable");
}
