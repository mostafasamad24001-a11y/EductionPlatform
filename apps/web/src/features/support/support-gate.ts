import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";

/**
 * Support V2 gate (Phase 8, Prompt 7).
 *
 * Support is deliberately NOT feature-flagged: visibility is strictly
 * permission-driven (support.cases.create for requesters, support.cases.manage
 * for support staff). No InstitutionFeatureFlag entry exists for support.
 */
export interface SupportGate {
  applicationUserId: string | null;
  institutionMembershipId: string | null;
  institutionId: string | null;
  canCreate: boolean;
  canManage: boolean;
  scopeReady: boolean;
}

export function supportContextKey(gate: SupportGate): string {
  return JSON.stringify([
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
  ]);
}

export function useSupportGate(): SupportGate {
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
    canCreate: scopeReady && authorization.can("support.cases.create"),
    canManage: scopeReady && authorization.can("support.cases.manage"),
    scopeReady,
  };
}

export function assertSupportCreateReady(gate: SupportGate): void {
  if (!gate.scopeReady || !gate.canCreate || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Creating support cases is unavailable");
  }
}

export function assertSupportManageReady(gate: SupportGate): void {
  if (!gate.scopeReady || !gate.canManage || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Support case management is unavailable");
  }
}
