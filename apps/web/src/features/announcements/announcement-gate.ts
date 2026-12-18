import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useFeatureEnabled } from "@/features/institution-config";

export interface AnnouncementGate {
  applicationUserId: string | null;
  institutionMembershipId: string | null;
  institutionId: string | null;
  canRead: boolean;
  canManage: boolean;
  featureEnabled: boolean;
  scopeReady: boolean;
}

export function useAnnouncementGate(): AnnouncementGate {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { selectedInstitutionId, selectedInstitution, isReady } = useInstitution();
  const authorization = useAuthorization();
  const { enabled: featureEnabled } = useFeatureEnabled("announcements");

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
    canRead: scopeReady && featureEnabled && authorization.can("announcements.read"),
    canManage: scopeReady && featureEnabled && authorization.can("announcements.manage"),
    featureEnabled,
    scopeReady,
  };
}

export function assertAnnouncementReadReady(gate: AnnouncementGate): void {
  if (!gate.scopeReady || !gate.featureEnabled || !gate.canRead || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Announcement read is unavailable");
  }
}

export function assertAnnouncementManageReady(gate: AnnouncementGate): void {
  if (!gate.scopeReady || !gate.featureEnabled || !gate.canManage || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Announcement management is unavailable");
  }
}
