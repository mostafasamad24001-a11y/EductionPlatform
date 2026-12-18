import type { InvitationListItem } from "@education-template/shared";
import { useTranslation } from "react-i18next";
import { InvitationCard } from "./InvitationCard";

interface InvitationListProps {
  invitations: InvitationListItem[];
  onRevoke: (invitationId: string) => void;
  onReissue: (invitationId: string) => void;
  isRevoking: boolean;
  isReissuing: boolean;
  canManageActions: boolean;
}

/**
 * Renders the list of invitations for the current institution.
 */
export function InvitationList({
  invitations,
  onRevoke,
  onReissue,
  isRevoking,
  isReissuing,
  canManageActions,
}: InvitationListProps): React.JSX.Element {
  const { t } = useTranslation("auth");
  if (invitations.length === 0) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-8 text-center">
        <p className="text-sm text-gray-500">
          {t("invitations.empty")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {invitations.map((invitation) => (
        <InvitationCard
          key={invitation.id}
          invitation={invitation}
          onRevoke={onRevoke}
          onReissue={onReissue}
          isRevoking={isRevoking}
          isReissuing={isReissuing}
          canManageActions={canManageActions}
        />
      ))}
    </div>
  );
}
