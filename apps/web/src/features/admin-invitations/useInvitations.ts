import { useQuery } from "@tanstack/react-query";
import { invitationKeys } from "./invitation-keys";
import { tenantApiClient } from "@/lib/tenant-request";
import type { InvitationListResponse } from "@education-template/shared";

/**
 * Fetch invitations for the selected institution.
 *
 * Query key includes institutionId for tenant isolation.
 * Refetches automatically when institution changes.
 */
export function useInvitations(institutionId: string | null) {
  return useQuery({
    queryKey: invitationKeys.list(institutionId),
    queryFn: ({ signal }) =>
      tenantApiClient<InvitationListResponse>("/invitations", institutionId!, { signal }),
    enabled: !!institutionId,
  });
}
