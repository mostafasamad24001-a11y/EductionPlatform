import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  institutionLifecycleRequestSchema,
  platformInstitutionDetailResponseSchema,
  type PlatformInstitutionDetailResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

export type InstitutionLifecycleAction = "suspend" | "reactivate" | "archive";

export interface InstitutionLifecycleInput {
  institutionId: string;
  action: InstitutionLifecycleAction;
  reason: string;
}

const ACTION_PATHS: Record<InstitutionLifecycleAction, string> = {
  suspend: "suspend",
  reactivate: "reactivate",
  archive: "archive",
};

/**
 * POST /api/v1/platform/institutions/:id/{suspend,reactivate,archive}.
 *
 * A reason is required (server-enforced). On success the institutions list
 * family and the specific institution detail are invalidated, so the row
 * moves between filtered lists and the detail workspace reflects the new
 * status immediately. An invalid transition surfaces as
 * INVALID_INSTITUTION_TRANSITION (409) via the shared error envelope.
 */
export function useInstitutionLifecycle() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const queryClient = useQueryClient();

  return useMutation<
    PlatformInstitutionDetailResponse,
    ApiClientError,
    InstitutionLifecycleInput
  >({
    mutationFn: async (input) => {
      const body = institutionLifecycleRequestSchema.parse({
        reason: input.reason,
      });
      const raw = await apiClient<unknown>(
        `/platform/institutions/${input.institutionId}/${ACTION_PATHS[input.action]}`,
        { method: "POST", body },
      );
      return platformInstitutionDetailResponseSchema.parse(raw);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: platformAdminKeys.institutionsRoot(applicationUserId),
      });
      void queryClient.invalidateQueries({
        queryKey: platformAdminKeys.institutionDetail(
          applicationUserId,
          variables.institutionId,
        ),
      });
    },
  });
}
