import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import { apiBaseUrl } from "@/lib/api-client";
import { csrfHeaders } from "@/lib/csrf";
import type {
  InstitutionConfigResponse,
  ReserveInstitutionLogoUploadResponse,
  UpdateInstitutionConfigRequest,
} from "@education-template/shared";
import { institutionConfigKeys } from "./institution-config-keys";
import { authorizationKeys } from "@/features/authorization/authorization-keys";
import {
  useInstitutionConfigReadGate,
  useInstitutionConfigWriteGate,
} from "./institution-config-gate";

export class BrandLogoUploadError extends Error {
  readonly code: string | null;
  readonly status: number | null;

  constructor(message: string, options?: { code?: string; status?: number }) {
    super(message);
    this.name = "BrandLogoUploadError";
    this.code = options?.code ?? null;
    this.status = options?.status ?? null;
  }
}

/** Upload bytes straight at the local API's dev-storage signer. */
async function uploadLogoBytesToCapability(
  uploadUrl: string,
  file: File,
): Promise<void> {
  const absolute = uploadUrl.startsWith("http")
    ? uploadUrl
    : `${apiBaseUrl.replace(/\/api\/v1$/, "")}${uploadUrl}`;

  const response = await fetch(absolute, {
    method: "POST",
    // The server already knows the capability-declared type, but being
    // explicit keeps local provider behaviour deterministic.
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      ...csrfHeaders(),
    },
    body: file,
  });

  if (!response.ok) {
    let code = "UPLOAD_FAILED";
    try {
      const body = (await response.json()) as { error?: { code?: string } };
      if (body.error?.code) code = body.error.code;
    } catch {
      // Keep the safe default code.
    }
    throw new BrandLogoUploadError("Logo upload failed", {
      code,
      status: response.status,
    });
  }
}

/** Mutation that uploads a new logo through reserve → byte upload → confirm. */
export function useReplaceBrandLogo() {
  const queryClient = useQueryClient();
  const gate = useInstitutionConfigWriteGate();

  return useMutation<
    InstitutionConfigResponse,
    Error,
    { file: File; expectedVersion: number }
  >({
    mutationFn: async ({ file, expectedVersion }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new InstitutionConfigWriteUnavailableError();
      }

      const reservation = await tenantApiClient<ReserveInstitutionLogoUploadResponse>(
        "/institution-config/branding/logo/reservations",
        gate.institutionId,
        {
          method: "POST",
          body: {
            expectedVersion,
            contentType: file.type,
            byteSize: file.size,
          },
        },
      );

      await uploadLogoBytesToCapability(reservation.uploadUrl, file);

      return tenantApiClient<InstitutionConfigResponse>(
        "/institution-config/branding/logo/confirm",
        gate.institutionId,
        {
          method: "POST",
          body: { expectedVersion, objectKey: reservation.objectKey },
        },
      );
    },
    onSuccess: (data) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          institutionConfigKeys.current(gate.institutionId),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: institutionConfigKeys.current(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Mutation that clears the current brand logo. */
export function useRemoveBrandLogo() {
  const queryClient = useQueryClient();
  const gate = useInstitutionConfigWriteGate();

  return useMutation<InstitutionConfigResponse, Error, { expectedVersion: number }>({
    mutationFn: async ({ expectedVersion }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new InstitutionConfigWriteUnavailableError();
      }
      return tenantApiClient<InstitutionConfigResponse>(
        "/institution-config/branding/logo/remove",
        gate.institutionId,
        {
          method: "POST",
          body: { expectedVersion },
        },
      );
    },
    onSuccess: (data) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          institutionConfigKeys.current(gate.institutionId),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: institutionConfigKeys.current(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Thrown when a mutation is attempted without write permission. */
export class InstitutionConfigWriteUnavailableError extends Error {
  constructor() {
    super("Institution configuration is not editable by this account");
    this.name = "InstitutionConfigWriteUnavailableError";
  }
}

/** Read the configuration aggregate for the selected institution. */
export function useInstitutionConfig() {
  const { institutionId, enabled } = useInstitutionConfigReadGate();

  return useQuery<InstitutionConfigResponse>({
    queryKey: institutionId
      ? institutionConfigKeys.current(institutionId)
      : institutionConfigKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<InstitutionConfigResponse>(
        "/institution-config",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/**
 * Partially update the configuration. On success the cache for THIS tenant
 * only is updated and invalidated — never other tenants, never unrelated
 * feature caches, never the global root.
 *
 * The authorization context cache is also invalidated because it carries
 * the institution's enabled feature flags (capabilities derive from it),
 * so nav/route feature gates reflect the toggle without a stale window.
 */
export function useUpdateInstitutionConfig() {
  const queryClient = useQueryClient();
  const gate = useInstitutionConfigWriteGate();

  return useMutation<
    InstitutionConfigResponse,
    Error,
    UpdateInstitutionConfigRequest
  >({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new InstitutionConfigWriteUnavailableError();
      }
      return tenantApiClient<InstitutionConfigResponse>(
        "/institution-config",
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          institutionConfigKeys.current(gate.institutionId),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: institutionConfigKeys.current(gate.institutionId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: authorizationKeys.all,
        });
        // The member-safe effective view mirrors the localization, academic
        // and communication sections this mutation owns — refresh it too, or
        // the shell keeps rendering the previous timezone/week start/contact
        // until an unrelated refetch.
        void queryClient.invalidateQueries({
          queryKey: institutionConfigKeys.effective(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
