import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  CalendarEventResponse,
  CreateCalendarEventRequest,
  UpdateCalendarEventRequest,
} from "@education-template/shared";
import { calendarKeys } from "./calendar-keys";
import { useCalendarReadGate, useCalendarWriteGate } from "./calendar-gate";
import { CalendarWriteUnavailableError } from "./calendar-error-map";

interface CalendarEventListPayload {
  calendarEvents: CalendarEventResponse[];
  from: string;
  to: string;
  institutionTimezone: string;
}

/** List calendar events for the selected institution within [from, to). */
export function useCalendarEvents(
  from: string,
  to: string,
  filters?: {
    eventType?: string;
    academicYearId?: string;
    termId?: string;
  },
) {
  const { institutionId, enabled } = useCalendarReadGate();

  return useQuery<CalendarEventListPayload>({
    queryKey: institutionId
      ? calendarKeys.events(institutionId, from, to, filters)
      : calendarKeys.all,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ from, to });
      if (filters?.eventType) params.set("eventType", filters.eventType);
      if (filters?.academicYearId) params.set("academicYearId", filters.academicYearId);
      if (filters?.termId) params.set("termId", filters.termId);

      return tenantApiClient<CalendarEventListPayload>(
        `/calendar-events?${params.toString()}`,
        institutionId!,
        { signal },
      );
    },
    enabled: enabled && Boolean(from) && Boolean(to) && from < to,
    staleTime: 30_000, // 30s — calendar data changes infrequently
  });
}

/** Fetch a single calendar event by ID. */
export function useCalendarEvent(id: string | undefined) {
  const { institutionId, enabled } = useCalendarReadGate();

  return useQuery<CalendarEventResponse>({
    queryKey:
      institutionId && id
        ? calendarKeys.event(institutionId, id)
        : calendarKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<CalendarEventResponse>(
        `/calendar-events/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new calendar event. */
export function useCreateCalendarEvent() {
  const queryClient = useQueryClient();
  const gate = useCalendarWriteGate();

  return useMutation<CalendarEventResponse, Error, CreateCalendarEventRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new CalendarWriteUnavailableError();
      }
      return tenantApiClient<CalendarEventResponse>(
        "/calendar-events",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: (_data, _variables, _context) => {
      if (gate.institutionId) {
        // Invalidate all event lists for this institution (they're range-scoped)
        void queryClient.invalidateQueries({
          queryKey: calendarKeys.eventLists(gate.institutionId),
        });
      }
    },
  });
}

/** Update an existing calendar event. */
export function useUpdateCalendarEvent() {
  const queryClient = useQueryClient();
  const gate = useCalendarWriteGate();

  return useMutation<
    CalendarEventResponse,
    Error,
    { id: string; input: UpdateCalendarEventRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new CalendarWriteUnavailableError();
      }
      return tenantApiClient<CalendarEventResponse>(
        `/calendar-events/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          calendarKeys.event(gate.institutionId, variables.id),
          data,
        );
        // Invalidate lists so they reflect the update
        void queryClient.invalidateQueries({
          queryKey: calendarKeys.eventLists(gate.institutionId),
        });
      }
    },
  });
}

/** Delete a calendar event. */
export function useDeleteCalendarEvent() {
  const queryClient = useQueryClient();
  const gate = useCalendarWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new CalendarWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/calendar-events/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: calendarKeys.event(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: calendarKeys.eventLists(gate.institutionId),
        });
      }
    },
  });
}