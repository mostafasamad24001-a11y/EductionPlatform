import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invitationKeys } from "./invitation-keys";
import { tenantApiClient } from "@/lib/tenant-request";

/**
 * Reissue an invitation: revoke old pending, create new pending.
 *
 * POST /api/v1/invitations/:invitationId/reissue
 * Returns new raw token (shown once).
 */
interface ReissueInvitationResponse {
  invitation: {
    id: string;
    token: string;
    expiresAt: string;
  };
}

export function useReissueInvitation(institutionId: string | null) {
  const queryClient = useQueryClient();

  return useMutation<ReissueInvitationResponse, Error, string>({
    mutationFn: (invitationId) =>
      tenantApiClient<ReissueInvitationResponse>(
        `/invitations/${invitationId}/reissue`,
        institutionId!,
        { method: "POST" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: invitationKeys.list(institutionId),
      });
    },
  });
}
