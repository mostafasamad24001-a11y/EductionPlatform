import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supportKeys } from "./support-keys";
import {
  assertSupportCreateReady,
  assertSupportManageReady,
  useSupportGate,
} from "./support-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import { apiBaseUrl } from "@/lib/api-client";
import type {
  AddSupportInternalNoteRequest,
  AddSupportReplyRequest,
  CreateSupportCaseRequest,
  StaffSupportCaseDetail,
  StaffSupportMessage,
  SupportAttachmentAccessResponse,
  SupportCaseDetail,
  SupportCaseStatusAction,
  SupportMessage,
} from "@education-template/shared";

export function useCreateSupportCase() {
  const gate = useSupportGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSupportCaseRequest) => {
      assertSupportCreateReady(gate);
      return tenantApiClient<SupportCaseDetail>("/support/cases", gate.institutionId!, {
        method: "POST",
        body,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
  });
}

export function useAddSupportReply(caseId: string) {
  const gate = useSupportGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AddSupportReplyRequest) => {
      assertSupportCreateReady(gate);
      return tenantApiClient<SupportMessage>(
        `/support/cases/${encodeURIComponent(caseId)}/replies`,
        gate.institutionId!,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
  });
}

export function useAddStaffReply(caseId: string) {
  const gate = useSupportGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AddSupportReplyRequest) => {
      assertSupportManageReady(gate);
      return tenantApiClient<StaffSupportMessage>(
        `/support/manage/${encodeURIComponent(caseId)}/replies`,
        gate.institutionId!,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
  });
}

export function useAddSupportInternalNote(caseId: string) {
  const gate = useSupportGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AddSupportInternalNoteRequest) => {
      assertSupportManageReady(gate);
      return tenantApiClient<StaffSupportMessage>(
        `/support/manage/${encodeURIComponent(caseId)}/internal-notes`,
        gate.institutionId!,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
  });
}

/**
 * Server-authoritative status transition. The CAS `expectedVersion` is the
 * version the UI rendered — a concurrent change surfaces as a 409
 * SUPPORT_STALE_VERSION, which refetches the authoritative row.
 */
export function useApplySupportStatusAction(caseId: string) {
  const gate = useSupportGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ action, expectedVersion }: {
      action: SupportCaseStatusAction;
      expectedVersion: number;
    }) => {
      assertSupportManageReady(gate);
      return tenantApiClient<StaffSupportCaseDetail>(
        `/support/manage/${encodeURIComponent(caseId)}/status-actions`,
        gate.institutionId!,
        { method: "POST", body: { action, expectedVersion } },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
    onError: () => {
      // Stale-version and closed-case conflicts both resolve by re-reading.
      queryClient.invalidateQueries({ queryKey: supportKeys.all });
    },
  });
}

/**
 * Mints a short-lived signed access URL for one attachment (Prompt 8).
 *
 * The caller's plane decides the endpoint — the requester route only ever
 * resolves attachments on PUBLIC messages, the staff route on any message —
 * so authorization stays server-side and the client only ever holds a
 * capability scoped to a single object.
 */
export function useSupportAttachmentAccess(plane: "own" | "staff") {
  const gate = useSupportGate();
  return async (
    caseId: string,
    messageId: string,
    attachmentId: string,
  ): Promise<string> => {
    const base = plane === "own" ? "/support/cases" : "/support/manage";
    const access = await tenantApiClient<SupportAttachmentAccessResponse>(
      `${base}/${encodeURIComponent(caseId)}/messages/${encodeURIComponent(
        messageId,
      )}/attachments/${encodeURIComponent(attachmentId)}/access`,
      gate.institutionId!,
    );
    return access.url.startsWith("http")
      ? access.url
      : `${apiBaseUrl.replace(/\/api\/v1$/, "")}${access.url}`;
  };
}
