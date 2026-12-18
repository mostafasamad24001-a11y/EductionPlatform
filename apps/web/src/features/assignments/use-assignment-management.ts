import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AssignmentOfferingDiscoveryQuery, AssignmentOfferingSummary, CreateAssignmentRequest,
  ListAssignmentsQuery, ManagerAssignmentDetailResponse, ManagerAssignmentSummary, PatchAssignmentRequest } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { assertAssignmentWriteReady, useAssignmentGate } from "./assignment-gate";
import { assignmentKeys } from "./assignment-keys";
const params = (value: object) => new URLSearchParams(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
interface ListData { assignments: ManagerAssignmentSummary[]; institutionTimezone: string; limit: number; offset: number; hasMore: boolean }
interface DiscoveryData { offerings: AssignmentOfferingSummary[]; institutionTimezone: string; limit: number; offset: number; hasMore: boolean }
export function useManagedAssignments(query: ListAssignmentsQuery) { const gate = useAssignmentGate();
  return useQuery({ queryKey: assignmentKeys.manageList(gate, query), enabled: gate.canManage,
    queryFn: ({ signal }) => tenantApiClient<ListData>(`/assignments?${params(query)}`, gate.institutionId!, { signal }) }); }
export function useManagedAssignment(id: string) { const gate = useAssignmentGate();
  return useQuery({ queryKey: assignmentKeys.manageDetail(gate, id), enabled: gate.canManage && Boolean(id),
    queryFn: ({ signal }) => tenantApiClient<ManagerAssignmentDetailResponse>(`/assignments/${id}`, gate.institutionId!, { signal }) }); }
export function useAssignmentOfferingDiscovery(query: AssignmentOfferingDiscoveryQuery) { const gate = useAssignmentGate();
  return useQuery({ queryKey: assignmentKeys.discovery(gate, query), enabled: gate.canManage,
    queryFn: ({ signal }) => tenantApiClient<DiscoveryData>(`/assignments/discovery/offerings?${params(query)}`, gate.institutionId!, { signal }) }); }
export function useAssignmentMutations() {
  const gate = useAssignmentGate(); const client = useQueryClient();
  const invalidate = (id?: string) => void client.invalidateQueries({ predicate: ({ queryKey }) => Array.isArray(queryKey) &&
    queryKey[0] === "assignments" && queryKey[2] === gate.applicationUserId && queryKey[3] === gate.institutionMembershipId &&
    queryKey[4] === gate.institutionId && queryKey[1] !== "discovery" && (!id || queryKey[1] === "student-list" ||
      queryKey[1] === "manage-list" || queryKey.includes(id)) });
  const create = useMutation({ mutationFn: (input: CreateAssignmentRequest) => { assertAssignmentWriteReady(gate);
    return tenantApiClient<ManagerAssignmentDetailResponse>("/assignments", gate.institutionId!, { method: "POST", body: input }); },
    onSuccess: (data) => invalidate(data.assignment.id) });
  const update = useMutation({ mutationFn: ({ id, input }: { id: string; input: PatchAssignmentRequest }) => {
    assertAssignmentWriteReady(gate); return tenantApiClient<ManagerAssignmentDetailResponse>(`/assignments/${id}`,
      gate.institutionId!, { method: "PATCH", body: input }); }, onSuccess: (data) => invalidate(data.assignment.id) });
  const remove = useMutation({ mutationFn: (id: string) => { assertAssignmentWriteReady(gate);
    return tenantApiClient<void>(`/assignments/${id}`, gate.institutionId!, { method: "DELETE" }); }, onSuccess: (_, id) => invalidate(id) });
  return { create, update, remove };
}
