import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { InvitationListItem } from "@education-template/shared";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import type authResources from "../localization/resources/en/auth.json";

type AuthCopyKey = keyof typeof authResources;

interface InvitationCardProps {
  invitation: InvitationListItem;
  onRevoke: (invitationId: string) => void;
  onReissue: (invitationId: string) => void;
  isRevoking: boolean;
  isReissuing: boolean;
  canManageActions: boolean;
}

function deriveStatusLabel(
  status: InvitationListItem["status"],
  expiresAt: string,
): { label: AuthCopyKey; color: string } {
  if (status === "consumed") {
    return { label: "invitations.status.activated", color: "text-green-700 bg-green-50" };
  }
  if (status === "revoked") {
    return { label: "invitations.status.revoked", color: "text-gray-700 bg-gray-100" };
  }
  if (new Date(expiresAt) < new Date()) {
    return { label: "invitations.status.expired", color: "text-yellow-700 bg-yellow-50" };
  }
  return { label: "invitations.status.pending", color: "text-blue-700 bg-blue-50" };
}

/**
 * Displays a single invitation with status and actions.
 */
export function InvitationCard({
  invitation,
  onRevoke,
  onReissue,
  isRevoking,
  isReissuing,
  canManageActions,
}: InvitationCardProps): React.JSX.Element {
  const { t } = useTranslation("auth");
  const [confirmAction, setConfirmAction] = useState<
    "revoke" | "reissue" | null
  >(null);
  const { formatDate } = useInstitutionDateFormatters();

  const statusInfo = deriveStatusLabel(invitation.status, invitation.expiresAt);
  const isPending =
    invitation.status === "pending" &&
    new Date(invitation.expiresAt) >= new Date();
  const canRevoke = isPending || invitation.status === "revoked";
  const canReissue =
    invitation.status === "pending" ||
    invitation.status === "revoked";

  const handleRevoke = useCallback(() => {
    setConfirmAction("revoke");
  }, []);

  const handleReissue = useCallback(() => {
    setConfirmAction("reissue");
  }, []);

  const handleConfirm = useCallback(() => {
    if (confirmAction === "revoke") {
      onRevoke(invitation.id);
    } else if (confirmAction === "reissue") {
      onReissue(invitation.id);
    }
    setConfirmAction(null);
  }, [confirmAction, invitation.id, onRevoke, onReissue]);

  const handleCancel = useCallback(() => {
    setConfirmAction(null);
  }, []);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-gray-900 truncate">
              <bdi dir="ltr">{invitation.user.email}</bdi>
            </p>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusInfo.color}`}
            >
              {t(statusInfo.label)}
            </span>
          </div>
          {invitation.user.displayName && (
            <p className="mt-0.5 text-xs text-gray-500">
              {invitation.user.displayName}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
            <span>
              {t("invitations.date.created")} {formatDate(invitation.createdAt)}
            </span>
            <span>
              {t("invitations.date.expires")} {formatDate(invitation.expiresAt)}
            </span>
            {invitation.consumedAt && (
              <span>
                {t("invitations.date.activated")}{" "}
                {formatDate(invitation.consumedAt)}
              </span>
            )}
          </div>
        </div>
      </div>

      {confirmAction ? (
        <div className="mt-3 rounded border border-yellow-200 bg-yellow-50 p-3">
          <p className="text-xs text-yellow-800">
            {confirmAction === "revoke"
              ? t("invitations.confirm.revoke")
              : t("invitations.confirm.reissue")}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={isRevoking || isReissuing}
              className="inline-flex items-center rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {isRevoking || isReissuing
                ? t("invitations.action.processing")
                : confirmAction === "revoke"
                  ? t("invitations.action.confirmRevoke")
                  : t("invitations.action.confirmReissue")}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={isRevoking || isReissuing}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {t("invitations.action.cancel")}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          {canRevoke && canManageActions && (
            <button
              type="button"
              onClick={handleRevoke}
              disabled={isRevoking}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {isRevoking
                ? t("invitations.action.revoking")
                : t("invitations.action.revoke")}
            </button>
          )}
          {canReissue && canManageActions && (
            <button
              type="button"
              onClick={handleReissue}
              disabled={isReissuing}
              className="inline-flex items-center rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {isReissuing
                ? t("invitations.action.reissuing")
                : t("invitations.action.reissue")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
