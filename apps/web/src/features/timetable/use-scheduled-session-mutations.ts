import { useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  CreateScheduledSessionRequest,
  UpdateScheduledSessionRequest,
  ScheduledSessionResponse,
} from "@education-template/shared";
import { useTimetableManageGate, type TimetableManageGate } from "./timetable-manage-gate";
import { assertTimetableWriteReady } from "./timetable-write-guard";
import { invalidateRecurrenceAfterWrite } from "./recurrences/recurrence-keys";

/**
 * Thrown when a scheduled-session write is attempted while the manage gate is
 * not ready. Guarantees ZERO network calls on any invalid write attempt — the
 * mutation ABORTS locally before ever calling the transport.
 */
export { TimetableWriteUnavailableError } from "./timetable-write-guard";

/**
 * Invalidate every timetable LIST + DETAIL key for the CURRENT scope
 * (both manageScope variants — read-only + full — for the same caller,
 * membership, and institution).
 *
 * The list predicate matches only list keys whose leading positions are
 * ["timetable","list",au,im,inst] — i.e. the exact au/im/inst of the write —
 * regardless of the boolean manageScope slot [5]. This keeps full-tenant data
 * and caller-scoped data both fresh after a write, but NEVER touches any other
 * caller's or any other institution's lists.
 *
 * Discovery caches are intentionally NEVER invalidated by a session write: the
 * offering/teacher discovery results do not depend on scheduled-session rows.
 */
export function invalidateTimetableAfterWrite(
  queryClient: ReturnType<typeof useQueryClient>,
  gate: TimetableManageGate,
): void {
  const au = gate.applicationUserId;
  const im = gate.institutionMembershipId;
  const inst = gate.institutionId;
  if (!au || !im || !inst) return;

  void queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey;
      if (!Array.isArray(key) || key.length < 6) return false;
      return (
        key[0] === "timetable" &&
        key[1] === "list" &&
        key[2] === au &&
        key[3] === im &&
        key[4] === inst &&
        typeof key[5] === "boolean"
      );
    },
  });

  // Detail (both manageScope variants) for the same au/im/inst scope.
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey;
      if (!Array.isArray(key) || key.length < 6) return false;
      return (
        key[0] === "timetable" &&
        key[1] === "detail" &&
        key[2] === au &&
        key[3] === im &&
        key[4] === inst &&
        typeof key[5] === "boolean"
      );
    },
  });
}

export interface ScheduledSessionMutations {
  createSession: {
    mutateAsync: (
      input: CreateScheduledSessionRequest,
    ) => Promise<ScheduledSessionResponse>;
    isPending: boolean;
    error: Error | null;
  };
  updateSession: {
    mutateAsync: (input: {
      id: string;
      input: UpdateScheduledSessionRequest;
    }) => Promise<ScheduledSessionResponse>;
    isPending: boolean;
    error: Error | null;
  };
  cancelSession: {
    mutateAsync: (id: string) => Promise<ScheduledSessionResponse>;
    isPending: boolean;
    error: Error | null;
  };
  reactivateSession: {
    mutateAsync: (id: string) => Promise<ScheduledSessionResponse>;
    isPending: boolean;
    error: Error | null;
  };
  deleteSession: {
    mutateAsync: (id: string) => Promise<void>;
    isPending: boolean;
    error: Error | null;
  };
}

/**
 * All scheduled-session write mutations.
 *
 * SECURITY: every mutation aborts locally (0 network) unless the manage gate
 * is ready. On success, timetable lists + details for the current scope (both
 * manageScope variants) are invalidated so a subsequent read reflects the
 * write. There are NO optimistic writes — the UI always reconciles from the
 * server after invalidation.
 */
export function useScheduledSessionMutations(): ScheduledSessionMutations {
  const gate = useTimetableManageGate();
  const queryClient = useQueryClient();
  const institutionId = gate.institutionId ?? "";
  const onSuccess = () => {
    invalidateTimetableAfterWrite(queryClient, gate);
    invalidateRecurrenceAfterWrite(queryClient, gate);
  };
  const onSessionSuccess = (sessionId: string) => {
    onSuccess();
    const au = gate.applicationUserId;
    const im = gate.institutionMembershipId;
    const inst = gate.institutionId;
    void queryClient.invalidateQueries({ predicate: ({ queryKey: key }) => Array.isArray(key) &&
      key[0] === "attendance" && key[1] === "roster" && key[2] === au && key[3] === im &&
      key[4] === inst && key[5] === sessionId });
    void queryClient.invalidateQueries({ predicate: ({ queryKey: key }) => Array.isArray(key) &&
      key[0] === "attendance" && key[1] === "own" && key[2] === au && key[3] === im && key[4] === inst });
  };

  const create = useMutation<ScheduledSessionResponse, Error, CreateScheduledSessionRequest>({
    mutationFn: async (input) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<ScheduledSessionResponse>(
        "/scheduled-sessions",
        institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess,
  });

  const update = useMutation<
    ScheduledSessionResponse,
    Error,
    { id: string; input: UpdateScheduledSessionRequest }
  >({
    mutationFn: async ({ id, input }) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<ScheduledSessionResponse>(
        `/scheduled-sessions/${id}`,
        institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (_data, variables) => onSessionSuccess(variables.id),
  });

  const cancel = useMutation<ScheduledSessionResponse, Error, string>({
    mutationFn: async (id) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<ScheduledSessionResponse>(
        `/scheduled-sessions/${id}`,
        institutionId,
        { method: "PATCH", body: { status: "cancelled" as const } },
      );
    },
    onSuccess: (_data, id) => onSessionSuccess(id),
  });

  const reactivate = useMutation<ScheduledSessionResponse, Error, string>({
    mutationFn: async (id) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient<ScheduledSessionResponse>(
        `/scheduled-sessions/${id}`,
        institutionId,
        { method: "PATCH", body: { status: "scheduled" as const } },
      );
    },
    onSuccess: (_data, id) => onSessionSuccess(id),
  });

  const remove = useMutation<void, Error, string>({
    mutationFn: async (id) => {
      assertTimetableWriteReady(gate);
      await tenantApiClient<void>(
        `/scheduled-sessions/${id}`,
        institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => onSessionSuccess(id),
  });

  return {
    createSession: {
      mutateAsync: create.mutateAsync,
      isPending: create.isPending,
      error: create.error,
    },
    updateSession: {
      mutateAsync: update.mutateAsync,
      isPending: update.isPending,
      error: update.error,
    },
    cancelSession: {
      mutateAsync: cancel.mutateAsync,
      isPending: cancel.isPending,
      error: cancel.error,
    },
    reactivateSession: {
      mutateAsync: reactivate.mutateAsync,
      isPending: reactivate.isPending,
      error: reactivate.error,
    },
    deleteSession: {
      mutateAsync: remove.mutateAsync,
      isPending: remove.isPending,
      error: remove.error,
    },
  };
}
