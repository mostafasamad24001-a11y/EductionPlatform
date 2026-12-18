import { useState, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization";
import { useInvitations } from "./useInvitations";
import { useCreateInvitation } from "./useCreateInvitation";
import { useRevokeInvitation } from "./useRevokeInvitation";
import { useReissueInvitation } from "./useReissueInvitation";
import { getInvitationErrorInfo } from "./invitation-errors";
import { ProvisionUserForm } from "./ProvisionUserForm";
import { InvitationList } from "./InvitationList";
import { OneTimeInvitationPanel } from "./OneTimeInvitationPanel";

/**
 * Admin page for user provisioning and invitation management.
 *
 * Tenant-scoped: requires valid session, application identity, and selected institution.
 * Uses tenantApiClient for all API calls.
 *
 * Frontend permission gating:
 * - Page-level: users.manage (handled by PermissionGuard in App.tsx)
 * - Create/Revoke/Reissue: users.manage + memberships.manage
 * - List read: users.manage only
 *
 * Backend remains the sole security boundary.
 */
export function AdminInvitationsPage(): React.JSX.Element {
  const { t } = useTranslation("auth");
  const { selectedInstitutionId } = useInstitution();
  const { canAll, invalidateAuthorization } = useAuthorization();
  const [oneTimeToken, setOneTimeToken] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const canManageActions = canAll(["users.manage", "memberships.manage"]);

  const invitationsQuery = useInvitations(selectedInstitutionId);
  const createInvitation = useCreateInvitation(selectedInstitutionId);
  const revokeInvitation = useRevokeInvitation(selectedInstitutionId);
  const reissueInvitation = useReissueInvitation(selectedInstitutionId);

  // Clear one-time token and reset mutation secrets on institution switch
  useEffect(() => {
    setOneTimeToken(null);
    setPermissionDenied(false);
    createInvitation.reset();
    reissueInvitation.reset();
  }, [selectedInstitutionId]);

  const handleCreate = useCallback(
    (data: { email: string; displayName?: string; roleKeys: string[] }) => {
      setPermissionDenied(false);
      setOneTimeToken(null);
      createInvitation.mutate(data, {
        onSuccess: (result) => {
          const token = result?.invitation?.token;
          if (token) {
            setOneTimeToken(token);
          }
          createInvitation.reset();
        },
        onError: (error) => {
          const code = (error as { code?: string }).code;
          if (code === "PERMISSION_DENIED") {
            setPermissionDenied(true);
            void invalidateAuthorization();
          }
        },
      });
    },
    [createInvitation, invalidateAuthorization],
  );

  const handleRevoke = useCallback(
    (invitationId: string) => {
      revokeInvitation.mutate(invitationId, {
        onError: (error) => {
          const code = (error as { code?: string }).code;
          if (code === "PERMISSION_DENIED") {
            setPermissionDenied(true);
            void invalidateAuthorization();
          }
        },
      });
    },
    [revokeInvitation, invalidateAuthorization],
  );

  const handleReissue = useCallback(
    (invitationId: string) => {
      reissueInvitation.mutate(invitationId, {
        onSuccess: (result) => {
          const token = result?.invitation?.token;
          if (token) {
            setOneTimeToken(token);
          }
          reissueInvitation.reset();
        },
        onError: (error) => {
          const code = (error as { code?: string }).code;
          if (code === "PERMISSION_DENIED") {
            setPermissionDenied(true);
            void invalidateAuthorization();
          }
        },
      });
    },
    [reissueInvitation, invalidateAuthorization],
  );

  const handleDismissToken = useCallback(() => {
    setOneTimeToken(null);
  }, []);

  // Detect permission denied from list query
  useEffect(() => {
    if (
      invitationsQuery.error &&
      (invitationsQuery.error as { code?: string }).code === "PERMISSION_DENIED"
    ) {
      setPermissionDenied(true);
      void invalidateAuthorization();
    }
  }, [invitationsQuery.error, invalidateAuthorization]);

  if (!selectedInstitutionId) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <p className="text-sm text-gray-500">
          {t("invitations.selectInstitution")}
        </p>
      </div>
    );
  }

  if (permissionDenied) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-gray-900">
            {t("invitations.errors.permission.title")}
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            {t("invitations.accessDeniedDescription")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="campus-page batch3-page batch3-invitations">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {t("invitations.pageTitle")}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          {t("invitations.pageDescription")}
        </p>
      </div>

      {/* One-time invitation result */}
      {oneTimeToken && (
        <div className="batch3-token-result">
          <OneTimeInvitationPanel
            token={oneTimeToken}
            onDismiss={handleDismissToken}
          />
        </div>
      )}

      {/* Provision form — hidden when lacking create permissions */}
      {canManageActions && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            {t("invitations.inviteUser")}
          </h2>
          <div className="batch3-invite-form rounded-lg border border-gray-200 bg-white p-4">
            <ProvisionUserForm
              onSubmit={handleCreate}
              isPending={createInvitation.isPending}
              error={
                createInvitation.error
                  ? getInvitationErrorInfo(
                      (createInvitation.error as { code?: string }).code,
                  ).messageKey
                  : null
              }
            />
          </div>
        </section>
      )}

      {/* Invitation list */}
      <section className="batch3-invitation-section">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            {t("invitations.listTitle")}
          </h2>
        {invitationsQuery.isLoading ? (
          <div className="flex items-center justify-center rounded-lg border border-gray-200 bg-white p-8">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            <span className="ms-2 text-sm text-gray-500">
              {t("invitations.loading")}
            </span>
          </div>
        ) : invitationsQuery.isError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-700">
              {t(
                getInvitationErrorInfo(
                  (invitationsQuery.error as { code?: string }).code,
                ).messageKey,
              )}
            </p>
          </div>
        ) : (
          <InvitationList
            invitations={invitationsQuery.data?.invitations ?? []}
            onRevoke={handleRevoke}
            onReissue={handleReissue}
            isRevoking={revokeInvitation.isPending}
            isReissuing={reissueInvitation.isPending}
            canManageActions={canManageActions}
          />
        )}
      </section>
    </div>
  );
}
