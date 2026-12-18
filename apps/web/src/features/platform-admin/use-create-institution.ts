import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createInstitutionRequestSchema,
  platformInstitutionDetailResponseSchema,
  type CreateInstitutionRequest,
  type PlatformInstitutionDetailResponse,
} from "@education-template/shared";
import { apiClient, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { platformAdminKeys } from "./platform-admin-keys";

export type CreateInstitutionInput = Omit<
  CreateInstitutionRequest,
  "defaultLanguage" | "timezone"
> & {
  defaultLanguage?: "en" | "ar";
  timezone?: string;
};

/**
 * POST /api/v1/platform/institutions — create a new institution (201).
 *
 * The institution starts `active`. A duplicate slug is surfaced as
 * INSTITUTION_SLUG_CONFLICT (409) via the shared error envelope. On success
 * the institutions list family is invalidated so the new row appears
 * immediately; other identities are not touched (their keys are unenumerable).
 */
export function useCreateInstitution() {
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const applicationUserId = applicationUser?.id ?? "";
  const queryClient = useQueryClient();

  return useMutation<
    PlatformInstitutionDetailResponse,
    ApiClientError,
    CreateInstitutionInput
  >({
    mutationFn: async (input) => {
      const parsed = createInstitutionRequestSchema.parse({
        name: input.name,
        slug: input.slug,
        defaultLanguage: input.defaultLanguage ?? "en",
        timezone: input.timezone ?? "UTC",
      });
      const raw = await apiClient<unknown>("/platform/institutions", {
        method: "POST",
        body: parsed,
      });
      return platformInstitutionDetailResponseSchema.parse(raw);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: platformAdminKeys.institutionsRoot(applicationUserId),
      });
    },
  });
}
