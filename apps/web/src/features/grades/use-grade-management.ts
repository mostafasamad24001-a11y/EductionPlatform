import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ListManagerGradesQuery,
  ListManagerRosterQuery,
  ListGradeHistoryQuery,
  ManagerGradeOfferingSummary,
  ManagerGradebookDetail,
  CreateGradeItemRequest,
  PatchGradeItemRequest,
  SaveSingleGradeRequest,
  SingleGradeSaveResult,
  BulkSaveGradeRequest,
  BulkGradeSaveResult,
  GradeSyncResult,
  GradeHistoryResponse,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useGradeGate, assertGradeWriteReady } from "./grade-gate";
import { gradeKeys } from "./grade-keys";

const params = (value: object) =>
  new URLSearchParams(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export function useManagerGradeOfferings(query: ListManagerGradesQuery) {
  const gate = useGradeGate();
  return useQuery({
    queryKey: gradeKeys.manageList(gate, query),
    enabled: gate.canReadAuthorized,
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerGradeOfferingSummary[]>(
        `/grades/offerings?${params(query)}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useManagerGradebook(
  offeringId: string,
  query: ListManagerRosterQuery,
) {
  const gate = useGradeGate();
  return useQuery({
    queryKey: gradeKeys.gradebook(gate, offeringId, query),
    enabled: gate.canReadAuthorized && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerGradebookDetail>(
        `/grades/offerings/${offeringId}?${params(query)}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useCreateGradeItem(offeringId: string) {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateGradeItemRequest) => {
      assertGradeWriteReady(gate);
      return tenantApiClient<unknown>(
        `/grades/offerings/${offeringId}/items`,
        gate.institutionId!,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function usePatchGradeItem() {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      gradeItemId,
      body,
    }: {
      gradeItemId: string;
      body: PatchGradeItemRequest;
    }) => {
      assertGradeWriteReady(gate);
      return tenantApiClient<unknown>(
        `/grades/items/${gradeItemId}`,
        gate.institutionId!,
        { method: "PATCH", body },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function useDeleteGradeItem() {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (gradeItemId: string) => {
      assertGradeWriteReady(gate);
      return tenantApiClient<void>(
        `/grades/items/${gradeItemId}`,
        gate.institutionId!,
        { method: "DELETE" },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function useSaveSingleGradeEntry(gradeItemId: string) {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      offeringEnrollmentId,
      body,
    }: {
      offeringEnrollmentId: string;
      body: SaveSingleGradeRequest;
    }) => {
      assertGradeWriteReady(gate);
      return tenantApiClient<SingleGradeSaveResult>(
        `/grades/items/${gradeItemId}/entries/${offeringEnrollmentId}`,
        gate.institutionId!,
        { method: "PATCH", body },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function useBulkSaveGradeEntries(gradeItemId: string) {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkSaveGradeRequest) => {
      assertGradeWriteReady(gate);
      return tenantApiClient<BulkGradeSaveResult>(
        `/grades/items/${gradeItemId}/entries`,
        gate.institutionId!,
        { method: "PUT", body },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function useSyncGradeItem(gradeItemId: string) {
  const gate = useGradeGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      assertGradeWriteReady(gate);
      return tenantApiClient<GradeSyncResult>(
        `/grades/items/${gradeItemId}/sync-from-assessment`,
        gate.institutionId!,
        { method: "POST", body: {} },
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gradeKeys.all });
    },
  });
}

export function useGradeItemHistory(
  gradeItemId: string,
  query: ListGradeHistoryQuery,
) {
  const gate = useGradeGate();
  return useQuery({
    queryKey: gradeKeys.history(gate, gradeItemId, query),
    enabled: gate.canReadAuthorized && Boolean(gradeItemId),
    queryFn: ({ signal }) =>
      tenantApiClient<GradeHistoryResponse>(
        `/grades/items/${gradeItemId}/history?${params(query)}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

