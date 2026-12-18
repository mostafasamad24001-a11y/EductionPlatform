import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { createRealtimeClient } from "@/lib/realtime";
import type { RealtimeEvent } from "@education-template/shared";
import { notificationKeys } from "@/features/notifications/notification-keys";
import { timetableKeys } from "@/features/timetable/timetable-keys";
import { recurrenceKeys } from "@/features/timetable/recurrences/recurrence-keys";
import { calendarKeys } from "@/features/calendar/calendar-keys";
import { academicKeys } from "@/features/academics/academic-keys";
import { institutionConfigKeys } from "@/features/institution-config/institution-config-keys";

/** Query families that realtime keeps fresh. Polling/focus refetch stays the fallback. */
const NOTIFICATION_KEYS: readonly unknown[] = notificationKeys.all;
const SCHEDULE_KEYS = [timetableKeys.all, recurrenceKeys.all] as const;

function invalidateKeys(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKeys: readonly (readonly unknown[])[],
): void {
  for (const queryKey of queryKeys) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * RealtimeCoordinator — the single place where realtime events become cache
 * invalidations.
 *
 * It renders nothing. It owns one subscription for the authenticated user
 * inside the selected tenant and:
 * - re-subscribes whenever authentication or the selected institution changes
 *   (logout, login, tenant switch, persona switch);
 * - turns events into targeted query-family invalidations — never into data,
 *   because realtime payloads carry identifiers only and the API remains the
 *   source of truth;
 * - re-invalidates on reconnect, since anything that happened while the
 *   socket was down is unknown.
 *
 * TanStack Query dedupes concurrent invalidations, so no extra coalescing
 * timer is needed here.
 */
export function RealtimeCoordinator(): React.JSX.Element | null {
  const { isAuthenticated, supabaseUser } = useAuth();
  const { selectedInstitution, selectedInstitutionId } = useInstitution();
  const { authorization, isLoading: isAuthorizationLoading, isError: isAuthorizationError } =
    useAuthorization();
  const queryClient = useQueryClient();

  const personaKey = authorization
    ? [
        ...authorization.roles,
        ...authorization.permissions,
      ].sort().join("\u0000")
    : "";
  const membershipId = selectedInstitution?.membershipId ?? null;
  const authorizationReady =
    Boolean(authorization) && !isAuthorizationLoading && !isAuthorizationError;

  useEffect(() => {
    if (
      !isAuthenticated ||
      !supabaseUser?.id ||
      !selectedInstitutionId ||
      !membershipId ||
      !authorizationReady
    ) return;

    const invalidate = (event: RealtimeEvent): void => {
      if (event.institutionId !== selectedInstitutionId) return;
      if (event.type === "notification.created" || event.type === "notification.updated") {
        void queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS });
        return;
      }
      if (event.type === "schedule.changed") {
        invalidateKeys(queryClient, SCHEDULE_KEYS);
        return;
      }
      if (event.type === "calendar.event.changed" || event.type === "holiday.changed") {
        invalidateKeys(queryClient, [calendarKeys.eventRecords(selectedInstitutionId)]);
        return;
      }
      if (event.type === "academic.context.changed") {
        invalidateKeys(queryClient, [
          academicKeys.years(selectedInstitutionId),
          academicKeys.terms(selectedInstitutionId),
          calendarKeys.eventRecords(selectedInstitutionId),
          institutionConfigKeys.effective(selectedInstitutionId),
        ]);
      }
    };

    const invalidateAll = (): void => {
      invalidateKeys(queryClient, [
        NOTIFICATION_KEYS,
        ...SCHEDULE_KEYS,
        calendarKeys.eventRecords(selectedInstitutionId),
        academicKeys.years(selectedInstitutionId),
        academicKeys.terms(selectedInstitutionId),
        institutionConfigKeys.effective(selectedInstitutionId),
      ]);
    };

    const client = createRealtimeClient();
    const teardown = client.subscribe({
      institutionId: selectedInstitutionId,
      onEvent: invalidate,
      onReconnected: invalidateAll,
    });

    return () => {
      teardown();
    };
  }, [
    isAuthenticated,
    supabaseUser?.id,
    selectedInstitutionId,
    membershipId,
    personaKey,
    authorizationReady,
    queryClient,
  ]);

  return null;
}
