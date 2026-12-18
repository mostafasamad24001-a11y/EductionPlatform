import { useQuery } from "@tanstack/react-query";
import type {
  AcademicTermResponse,
  AcademicYearResponse,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate } from "./academic-gate";
import { ApiClientError } from "@/lib/api-client";
import { tenantApiClient } from "@/lib/tenant-request";

interface AcademicYearListPayload {
  academicYears: AcademicYearResponse[];
}

interface AcademicTermListPayload {
  academicTerms: AcademicTermResponse[];
}

async function loadCurrentResource<T>(
  path: string,
  institutionId: string,
  signal: AbortSignal,
  missingCode: "NO_CURRENT_YEAR" | "NO_CURRENT_TERM",
): Promise<T | null> {
  try {
    return await tenantApiClient<T>(path, institutionId, { signal });
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      error.status === 404 &&
      error.code === missingCode
    ) {
      return null;
    }
    throw error;
  }
}

/**
 * Resolves the current academic year for the selected institution.
 * Returns the year with lifecycle_status = 'current'.
 */
export function useCurrentAcademicYear() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicYearResponse | null>({
    queryKey: institutionId
      ? academicKeys.currentYear(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      loadCurrentResource<AcademicYearResponse>(
        "/academic-years/current",
        institutionId!,
        signal,
        "NO_CURRENT_YEAR",
      ),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * Resolves the current academic term for the selected institution.
 * Returns the term in the current academic year that contains the current date
 * (in institution timezone).
 */
export function useCurrentAcademicTerm() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicTermResponse | null>({
    queryKey: institutionId
      ? academicKeys.currentTerm(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      loadCurrentResource<AcademicTermResponse>(
        "/academic-terms/current",
        institutionId!,
        signal,
        "NO_CURRENT_TERM",
      ),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * Hook for viewed academic year (explicit user selection).
 * This is separate from current academic year - it's a UI filter.
 */
export function useViewedAcademicYear() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicYearResponse[]>({
    queryKey: institutionId
      ? academicKeys.viewedYear(institutionId)
      : academicKeys.all,
    queryFn: async ({ signal }) => {
      const response = await tenantApiClient<AcademicYearListPayload>(
        "/academic-years",
        institutionId!,
        { signal },
      );
      return response.academicYears ?? [];
    },
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Hook for viewed academic term (filtered by viewed year).
 * This is a UI filter - does not affect current academic context.
 */
export function useViewedAcademicTerms(viewedYearId?: string) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicTermResponse[]>({
    queryKey: institutionId
      ? academicKeys.viewedTerms(institutionId, viewedYearId)
      : academicKeys.all,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (viewedYearId) params.set("academicYearId", viewedYearId);
      const serializedParams = params.toString();
      const query = serializedParams ? `?${serializedParams}` : "";
      const response = await tenantApiClient<AcademicTermListPayload>(
        `/academic-terms${query}`,
        institutionId!,
        { signal },
      );
      return response.academicTerms ?? [];
    },
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Convenience hook that provides both current and viewed academic context.
 * Use this in components that need both contexts clearly separated.
 */
export function useAcademicContext() {
  const { enabled } = useAcademicReadGate();
  const currentYear = useCurrentAcademicYear();
  const currentTerm = useCurrentAcademicTerm();
  const viewedYears = useViewedAcademicYear();

  return {
    currentYear: currentYear.data ?? null,
    currentTerm: currentTerm.data ?? null,
    currentYearLoading: currentYear.isLoading,
    currentTermLoading: currentTerm.isLoading,
    viewedYears: viewedYears.data ?? [],
    viewedYearsLoading: viewedYears.isLoading,
    isReady: enabled,
  };
}