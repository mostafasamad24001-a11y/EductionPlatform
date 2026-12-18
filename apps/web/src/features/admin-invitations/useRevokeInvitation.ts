import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invitationKeys } from "./invitation-keys";
import { tenantApiClient } from "@/lib/tenant-request";

/**
 * Revoke a pending invitation.
 *
 * DELETE /api/v1/invitations/:invitationId
 * Only pending invitations can be revoked.
 */
export function useRevokeInvitation(institutionId: string | null) {
  const queryClient = useQueryClient();

  return useMutation<{ revoked: true }, Error, string>({
    mutationFn: (invitationId) =>
      tenantApiClient<{ revoked: true }>(
        `/invitations/${invitationId}`,
        institutionId!,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: invitationKeys.list(institutionId),
      });
    },
  });
}
