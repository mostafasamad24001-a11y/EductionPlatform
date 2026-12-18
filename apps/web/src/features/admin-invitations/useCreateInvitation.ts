import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invitationKeys } from "./invitation-keys";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  CreateInvitationRequest,
  CreateInvitationResponse,
} from "@education-template/shared";

/**
 * Create a new invitation (provision a user).
 *
 * POST /api/v1/invitations
 * Tenant comes from selected institution context.
 */
export function useCreateInvitation(institutionId: string | null) {
  const queryClient = useQueryClient();

  return useMutation<
    CreateInvitationResponse,
    Error,
    CreateInvitationRequest
  >({
    mutationFn: (data) =>
      tenantApiClient<CreateInvitationResponse>(
        "/invitations",
        institutionId!,
        { method: "POST", body: data },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: invitationKeys.list(institutionId),
      });
    },
  });
}
