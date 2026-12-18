import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicSubjectResponse,
  CreateSubjectRequest,
  UpdateSubjectRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface SubjectListPayload {
  subjects: AcademicSubjectResponse[];
}

/** List all subjects for the selected institution (name ASC). */
export function useSubjects() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<SubjectListPayload>({
    queryKey: institutionId
      ? academicKeys.subjects(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<SubjectListPayload>("/subjects", institutionId!, { signal }),
    enabled,
  });
}

/** Fetch a single subject by ID. Disabled when id is absent. */
export function useSubject(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicSubjectResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.subject(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicSubjectResponse>(`/subjects/${id}`, institutionId!, { signal }),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new subject. */
export function useCreateSubject() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicSubjectResponse, Error, CreateSubjectRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicSubjectResponse>(
        "/subjects",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.subjects(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing subject. */
export function useUpdateSubject() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicSubjectResponse,
    Error,
    { id: string; input: UpdateSubjectRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicSubjectResponse>(
        `/subjects/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          academicKeys.subject(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: academicKeys.subjects(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Delete a subject. */
export function useDeleteSubject() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/subjects/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.subject(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.subjects(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
