import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-adapter";
import { useInstitutions, type InstitutionMembership } from "./useInstitutions";
import {
  persistSelectedInstitution,
  restoreSelectedInstitution,
  clearSelectedInstitution,
} from "@/lib/institution-storage";
import { onInstitutionLifecycleEvent } from "@/lib/tenant-lifecycle";
import { meKeys } from "@/features/auth/me-keys";

/**
 * Institution selection state.
 *
 * Authentication (Supabase session) and institution selection are
 * separate concerns. This provider manages only selection state.
 *
 * Selected institution is UX state — NOT authorization proof.
 * Backend validates membership on every tenant request.
 */
interface InstitutionState {
  /** All memberships (including non-selectable) */
  institutions: InstitutionMembership[];
  /** Only selectable memberships (active institution + active membership) */
  selectableInstitutions: InstitutionMembership[];
  /** Currently selected institution (null if none selected) */
  selectedInstitution: InstitutionMembership | null;
  /** Currently selected institution ID (null if none selected) */
  selectedInstitutionId: string | null;
  /** True while memberships are loading */
  isLoading: boolean;
  /** Error loading memberships */
  error: Error | null;
  /** True if selection has been validated against memberships */
  isReady: boolean;
  /** Select an institution by ID */
  selectInstitution: (institutionId: string) => void;
  /** Clear the current selection */
  clearSelection: () => void;
}

const InstitutionContext = createContext<InstitutionState | null>(null);

/**
 * InstitutionProvider — manages institution selection state.
 *
 * Responsibilities:
 * - Fetch memberships via useInstitutions
 * - Restore persisted selection on mount
 * - Validate persisted selection against current memberships
 * - Auto-select if exactly one selectable institution
 * - Persist selection changes
 * - Clear selection on logout
 *
 * Does NOT:
 * - Handle authentication
 * - Make tenant-scoped requests
 * - Store tokens or credentials
 */
export function InstitutionProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const { isAuthenticated, supabaseUser } = useAuth();
  const queryClient = useQueryClient();
  const {
    institutions,
    selectableInstitutions,
    isLoading,
    error,
  } = useInstitutions(isAuthenticated);

  const [selectedInstitutionId, setSelectedInstitutionId] = useState<
    string | null
  >(null);
  const [isReady, setIsReady] = useState(false);

  // Derive selected institution from selection ID + institutions list
  const selectedInstitution = useMemo(
    () =>
      selectedInstitutionId
        ? institutions.find((i) => i.id === selectedInstitutionId) ?? null
        : null,
    [selectedInstitutionId, institutions],
  );

  // Get application user ID for namespacing
  // Use a stable identifier — the supabase user ID is available from useAuth
  const applicationUserId = supabaseUser?.id ?? "";

  // Restore / validate selection when memberships load
  useEffect(() => {
    if (isLoading || !isAuthenticated || !applicationUserId) return;

    const persistedId = restoreSelectedInstitution(applicationUserId);

    if (persistedId) {
      // Validate persisted ID against current selectable memberships
      const isValid = selectableInstitutions.some(
        (i) => i.id === persistedId,
      );
      if (isValid) {
        setSelectedInstitutionId(persistedId);
        setIsReady(true);
        return;
      }
      // Invalid/stale — discard
      clearSelectedInstitution(applicationUserId);
    }

    // No valid persisted selection
    if (selectableInstitutions.length === 1) {
      // Auto-select single institution
      const single = selectableInstitutions[0];
      if (single) {
        setSelectedInstitutionId(single.id);
        persistSelectedInstitution(applicationUserId, single.id);
      }
    }

    setIsReady(true);
  }, [
    isLoading,
    isAuthenticated,
    applicationUserId,
    selectableInstitutions,
  ]);

  // Clear selection on logout
  useEffect(() => {
    if (!isAuthenticated && applicationUserId) {
      setSelectedInstitutionId(null);
      setIsReady(false);
    }
  }, [isAuthenticated, applicationUserId]);

  // Cancel in-flight reads that still target the outgoing tenant. Their
  // results become irrelevant on switch, and cancelling prevents both wasted
  // network and any chance of a late response lingering around the swap.
  // Query keys are tenant-scoped, so this predicate cannot touch the incoming
  // tenant's queries (Prompt 8 tenant-switch ordering).
  const cancelTenantReads = useCallback(
    (institutionId: string | null) => {
      if (!institutionId) return;
      void queryClient.cancelQueries({
        predicate: (query) =>
          Array.isArray(query.queryKey) &&
          query.queryKey.includes(institutionId),
      });
    },
    [queryClient],
  );

  // Drop every cached query that belongs to one institution. Used on
  // lifecycle revocation so a suspended/archived tenant's cached pages can
  // never be served again for this identity (Phase 3 — Prompt 3).
  const dropTenantQueries = useCallback(
    (institutionId: string | null) => {
      if (!institutionId) return;
      void queryClient.cancelQueries({
        predicate: (query) =>
          Array.isArray(query.queryKey) &&
          query.queryKey.includes(institutionId),
      });
      queryClient.removeQueries({
        predicate: (query) =>
          Array.isArray(query.queryKey) &&
          query.queryKey.includes(institutionId),
      });
    },
    [queryClient],
  );

  // Clear a stale selection: the institution is no longer selectable because
  // it was suspended/archived by the platform (or the membership changed).
  const clearStaleSelection = useCallback(
    (institutionId: string) => {
      dropTenantQueries(institutionId);
      setSelectedInstitutionId((current) =>
        current === institutionId ? null : current,
      );
      if (applicationUserId) {
        clearSelectedInstitution(applicationUserId);
      }
    },
    [applicationUserId, dropTenantQueries],
  );

  // Validate the live selection against the latest memberships. When the
  // selected institution drops out of the selectable set (suspended/archived
  // by the platform, or the membership changed), clear it immediately so the
  // UI never keeps operating on a dead tenant (Phase 3 — Prompt 3 fix).
  useEffect(() => {
    if (isLoading || !selectedInstitutionId) return;
    const stillSelectable = selectableInstitutions.some(
      (i) => i.id === selectedInstitutionId,
    );
    if (!stillSelectable) {
      clearStaleSelection(selectedInstitutionId);
    }
  }, [isLoading, selectedInstitutionId, selectableInstitutions, clearStaleSelection]);

  // React to platform lifecycle events (suspend/archive) emitted by the
  // tenant request helper: clear the selection and drop the tenant's queries
  // without waiting for a memberships refetch.
  useEffect(() => {
    return onInstitutionLifecycleEvent((institutionId) => {
      if (institutionId === selectedInstitutionId) {
        clearStaleSelection(institutionId);
      } else {
        dropTenantQueries(institutionId);
      }
      // Refetch memberships so the list reflects the new status.
      void queryClient.invalidateQueries({ queryKey: meKeys.institutions });
    });
  }, [selectedInstitutionId, clearStaleSelection, dropTenantQueries, queryClient]);

  const selectInstitution = useCallback(
    (institutionId: string) => {
      // Only allow selecting selectable institutions
      const institution = selectableInstitutions.find(
        (i) => i.id === institutionId,
      );
      if (!institution) return;

      if (selectedInstitutionId && selectedInstitutionId !== institutionId) {
        cancelTenantReads(selectedInstitutionId);
      }
      setSelectedInstitutionId(institutionId);
      if (applicationUserId) {
        persistSelectedInstitution(applicationUserId, institutionId);
      }
    },
    [selectableInstitutions, applicationUserId, selectedInstitutionId, cancelTenantReads],
  );

  const clearSelection = useCallback(() => {
    cancelTenantReads(selectedInstitutionId);
    setSelectedInstitutionId(null);
    if (applicationUserId) {
      clearSelectedInstitution(applicationUserId);
    }
  }, [applicationUserId, selectedInstitutionId, cancelTenantReads]);

  const value: InstitutionState = {
    institutions,
    selectableInstitutions,
    selectedInstitution,
    selectedInstitutionId,
    isLoading,
    error,
    isReady,
    selectInstitution,
    clearSelection,
  };

  return (
    <InstitutionContext.Provider value={value}>
      {children}
    </InstitutionContext.Provider>
  );
}

/**
 * useInstitution — access institution selection state.
 *
 * Must be used within an InstitutionProvider.
 */
export function useInstitution(): InstitutionState {
  const context = useContext(InstitutionContext);
  if (!context) {
    throw new Error(
      "useInstitution must be used within an InstitutionProvider",
    );
  }
  return context;
}
