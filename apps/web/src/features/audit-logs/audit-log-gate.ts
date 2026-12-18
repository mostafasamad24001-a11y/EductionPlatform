import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

export interface AuditLogGate {
  applicationUserId: string | null;
  institutionMembershipId: string | null;
  institutionId: string | null;
  canRead: boolean;
  scopeReady: boolean;
}

export function useAuditLogGate(): AuditLogGate {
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
    canRead: scopeReady && authorization.can("audit.read"),
    scopeReady,
  };
}

export function assertAuditLogReadReady(gate: AuditLogGate): void {
  if (
    !gate.scopeReady ||
    !gate.canRead ||
    !gate.applicationUserId ||
    !gate.institutionMembershipId ||
    !gate.institutionId
  ) {
    throw new Error("Audit log read is unavailable");
  }
}
