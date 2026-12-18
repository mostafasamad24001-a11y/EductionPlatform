import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export interface NotificationGate {
  applicationUserId: string | null;
  institutionMembershipId: string | null;
  institutionId: string | null;
  canRead: boolean;
  scopeReady: boolean;
}

export function useNotificationGate(): NotificationGate {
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
    canRead: scopeReady && authorization.can("notifications.read"),
    scopeReady,
  };
}

export function assertNotificationWriteReady(gate: NotificationGate): void {
  if (!gate.scopeReady || !gate.canRead || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Notification write is unavailable");
  }
}
