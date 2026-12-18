import type {
  SupportCaseSummary,
  SupportCaseDetail,
  StaffSupportCaseSummary,
  StaffSupportCaseDetail,
  SupportMessage,
  StaffSupportMessage,
  SupportStatusHistoryEntry,
  SupportAttachmentSummary,
  SupportTimelineActor,
  SupportCaseStatus,
  StaffSupportTimelineEvent,
  RequesterSupportTimelineEvent,
  StaffSupportTimelineListResponse,
  RequesterSupportTimelineListResponse,
} from "@education-template/shared";
import type { SupportTimelineEventRow } from "./support.repository.js";

/**
 * Support V2 response mapping (Phase 8, Prompt 7).
 *
 * The requester and staff DTOs are DIFFERENT TYPES built by DIFFERENT
 * builders: internal notes never exist in a requester DTO at any layer, and
 * the requester context shown to staff is the minimal display projection.
 */

export interface SupportCaseRow {
  id: string;
  caseNumber: string;
  subject: string;
  status: string;
  version: number;
  resolvedAt: Date | null;
  closedAt: Date | null;
  lastActivityAt: Date;
  createdAt: Date;
  requesterMembershipId: string;
  requesterDisplayName: string;
}

export interface SupportMessageRow {
  id: string;
  authorMembershipId: string;
  authorDisplayName: string;
  body: string;
  createdAt: Date;
}

export interface StaffMessageRow extends SupportMessageRow {
  visibility: string;
}

export interface SupportHistoryRow {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorMembershipId: string;
  actorDisplayName: string;
  occurredAt: Date;
}

export interface AttachmentRow {
  id: string;
  messageId: string;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  createdAt: Date;
}

function toAttachmentSummary(row: AttachmentRow): SupportAttachmentSummary {
  return {
    id: row.id,
    originalFilename: row.originalFilename,
    contentType: row.contentType,
    byteSize: row.byteSize,
    createdAt: row.createdAt.toISOString(),
  };
}

function attachmentsByMessage(rows: readonly AttachmentRow[]): Map<string, AttachmentRow[]> {
  const map = new Map<string, AttachmentRow[]>();
  for (const row of rows) {
    const list = map.get(row.messageId) ?? [];
    list.push(row);
    map.set(row.messageId, list);
  }
  return map;
}

export function toRequesterSummary(row: {
  id: string;
  caseNumber: string;
  subject: string;
  status: string;
  version: number;
  createdAt: Date;
  lastActivityAt: Date;
}): SupportCaseSummary {
  return {
    id: row.id,
    caseNumber: row.caseNumber,
    subject: row.subject,
    status: row.status as SupportCaseSummary["status"],
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
  };
}

export function toStaffSummary(row: SupportCaseRow): StaffSupportCaseSummary {
  return {
    ...toRequesterSummary(row),
    requester: {
      membershipId: row.requesterMembershipId,
      displayName: row.requesterDisplayName,
    },
    lastActivityAt: row.lastActivityAt.toISOString(),
  };
}

function toRequesterMessage(
  row: SupportMessageRow,
  requesterMembershipId: string,
  attachments: readonly AttachmentRow[],
): SupportMessage {
  return {
    id: row.id,
    author: {
      membershipId: row.authorMembershipId,
      displayName: row.authorDisplayName,
      kind: row.authorMembershipId === requesterMembershipId ? "requester" : "support",
    },
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    attachments: attachments.map(toAttachmentSummary),
  };
}

function toStaffMessage(
  row: StaffMessageRow,
  requesterMembershipId: string,
  attachments: readonly AttachmentRow[],
): StaffSupportMessage {
  return {
    ...toRequesterMessage(row, requesterMembershipId, attachments),
    visibility: row.visibility as StaffSupportMessage["visibility"],
  };
}

function toHistoryEntry(
  row: SupportHistoryRow,
  requesterMembershipId: string,
): SupportStatusHistoryEntry {
  return {
    id: row.id,
    fromStatus: row.fromStatus as SupportStatusHistoryEntry["fromStatus"],
    toStatus: row.toStatus as SupportStatusHistoryEntry["toStatus"],
    actor: {
      membershipId: row.actorMembershipId,
      displayName: row.actorDisplayName,
      kind: row.actorMembershipId === requesterMembershipId ? "requester" : "support",
    },
    occurredAt: row.occurredAt.toISOString(),
  };
}

/** Requester projection — built ONLY from public message rows by contract. */
export function toRequesterDetail(
  caseRow: SupportCaseRow,
  publicMessages: readonly SupportMessageRow[],
  history: readonly SupportHistoryRow[],
  attachmentRows: readonly AttachmentRow[],
): SupportCaseDetail {
  const byMessage = attachmentsByMessage(attachmentRows);
  return {
    ...toRequesterSummary(caseRow),
    resolvedAt: caseRow.resolvedAt?.toISOString() ?? null,
    closedAt: caseRow.closedAt?.toISOString() ?? null,
    messages: publicMessages.map((row) =>
      toRequesterMessage(row, caseRow.requesterMembershipId, byMessage.get(row.id) ?? []),
    ),
    statusHistory: history.map((row) => toHistoryEntry(row, caseRow.requesterMembershipId)),
  };
}

/** Staff projection — explicit visibility per message; requester context. */
export function toStaffDetail(
  caseRow: SupportCaseRow,
  allMessages: readonly StaffMessageRow[],
  history: readonly SupportHistoryRow[],
  attachmentRows: readonly AttachmentRow[],
): StaffSupportCaseDetail {
  const byMessage = attachmentsByMessage(attachmentRows);
  return {
    ...toStaffSummary(caseRow),
    resolvedAt: caseRow.resolvedAt?.toISOString() ?? null,
    closedAt: caseRow.closedAt?.toISOString() ?? null,
    messages: allMessages.map((row) =>
      toStaffMessage(row, caseRow.requesterMembershipId, byMessage.get(row.id) ?? []),
    ),
    statusHistory: history.map((row) => toHistoryEntry(row, caseRow.requesterMembershipId)),
  };
}

export function toAttachmentDto(row: AttachmentRow): SupportAttachmentSummary {
  return toAttachmentSummary(row);
}

// ---------------------------------------------------------------------------
// Case activity timeline (Prompt 8) - derived read model, not the Audit table
// ---------------------------------------------------------------------------

function toTimelineActor(
  membershipId: string,
  displayName: string,
  requesterMembershipId: string,
): SupportTimelineActor {
  return {
    membershipId,
    displayName,
    kind: membershipId === requesterMembershipId ? "requester" : "support",
  };
}

interface SortableEvent {
  id: string;
  occurredAtIso: string;
  occurredAtMs: number;
}

/** Deterministic ordering: occurredAt DESC, id DESC (stable secondary). */
function byOccurredAtDesc<T extends SortableEvent>(a: T, b: T): number {
  if (b.occurredAtMs !== a.occurredAtMs) return b.occurredAtMs - a.occurredAtMs;
  if (b.id !== a.id) return b.id < a.id ? -1 : 1;
  return 0;
}

/**
 * Requester timeline events (public messages + status changes + case created),
 * sorted newest-first with a stable secondary key. Message attachments are
 * left empty here and filled per-page by the service (bounded, no N+1).
 */
export function buildRequesterTimelineEvents(
  caseRow: SupportCaseRow,
  messages: readonly SupportMessageRow[],
  history: readonly SupportHistoryRow[],
): RequesterSupportTimelineEvent[] {
  const rid = caseRow.requesterMembershipId;
  const events: RequesterSupportTimelineEvent[] = [];
  events.push({
    id: caseRow.id,
    type: "case_created",
    occurredAt: caseRow.createdAt.toISOString(),
    actor: toTimelineActor(caseRow.requesterMembershipId, caseRow.requesterDisplayName, rid),
  });
  for (const m of messages) {
    events.push({
      id: m.id,
      type: "message",
      occurredAt: m.createdAt.toISOString(),
      actor: toTimelineActor(m.authorMembershipId, m.authorDisplayName, rid),
      body: m.body,
      attachments: [],
    });
  }
  for (const h of history) {
    // Skip the synthetic NULL->open creation row (represented by case_created).
    if (h.fromStatus === null && h.toStatus === "open") continue;
    events.push({
      id: h.id,
      type: "status_changed",
      occurredAt: h.occurredAt.toISOString(),
      actor: toTimelineActor(h.actorMembershipId, h.actorDisplayName, rid),
      fromStatus: h.fromStatus as SupportCaseStatus | null,
      toStatus: h.toStatus as SupportCaseStatus,
    });
  }
  return events.sort((a, b) =>
    byOccurredAtDesc(
      { id: a.id, occurredAtIso: a.occurredAt, occurredAtMs: Date.parse(a.occurredAt) },
      { id: b.id, occurredAtIso: b.occurredAt, occurredAtMs: Date.parse(b.occurredAt) },
    ),
  );
}

/**
 * Staff timeline events (adds internal notes). Same deterministic ordering;
 * internal notes are structurally present only on this side.
 */
export function buildStaffTimelineEvents(
  caseRow: SupportCaseRow,
  messages: readonly StaffMessageRow[],
  history: readonly SupportHistoryRow[],
): StaffSupportTimelineEvent[] {
  const rid = caseRow.requesterMembershipId;
  const events: StaffSupportTimelineEvent[] = [];
  events.push({
    id: caseRow.id,
    type: "case_created",
    occurredAt: caseRow.createdAt.toISOString(),
    actor: toTimelineActor(caseRow.requesterMembershipId, caseRow.requesterDisplayName, rid),
  });
  for (const m of messages) {
    const actor = toTimelineActor(m.authorMembershipId, m.authorDisplayName, rid);
    if (m.visibility === "internal") {
      events.push({
        id: m.id,
        type: "internal_note",
        occurredAt: m.createdAt.toISOString(),
        actor,
        body: m.body,
        attachments: [],
      });
    } else {
      events.push({
        id: m.id,
        type: "message",
        occurredAt: m.createdAt.toISOString(),
        actor,
        body: m.body,
        attachments: [],
      });
    }
  }
  for (const h of history) {
    if (h.fromStatus === null && h.toStatus === "open") continue;
    events.push({
      id: h.id,
      type: "status_changed",
      occurredAt: h.occurredAt.toISOString(),
      actor: toTimelineActor(h.actorMembershipId, h.actorDisplayName, rid),
      fromStatus: h.fromStatus as SupportCaseStatus | null,
      toStatus: h.toStatus as SupportCaseStatus,
    });
  }
  return events.sort((a, b) =>
    byOccurredAtDesc(
      { id: a.id, occurredAtIso: a.occurredAt, occurredAtMs: Date.parse(a.occurredAt) },
      { id: b.id, occurredAtIso: b.occurredAt, occurredAtMs: Date.parse(b.occurredAt) },
    ),
  );
}

// ---------------------------------------------------------------------------
// Case activity timeline (Prompt 8) - derived read model, not the Audit table
// ---------------------------------------------------------------------------

function timelineActor(
  membershipId: string,
  displayName: string,
  requesterMembershipId: string,
): SupportTimelineActor {
  return {
    membershipId,
    displayName,
    kind: membershipId === requesterMembershipId ? "requester" : "support",
  };
}

function timelineIso(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

export function toRequesterTimelineEvent(
  row: SupportTimelineEventRow,
  requesterMembershipId: string,
): RequesterSupportTimelineEvent {
  const actor = timelineActor(
    row.actorMembershipId,
    row.actorDisplayName,
    requesterMembershipId,
  );
  const occurredAt = timelineIso(row.occurredAt);
  if (row.eventType === "case_created") {
    return { id: row.id, type: "case_created", occurredAt, actor };
  }
  if (row.eventType === "status_changed") {
    return {
      id: row.id,
      type: "status_changed",
      occurredAt,
      actor,
      fromStatus: row.fromStatus as SupportCaseStatus | null,
      toStatus: row.toStatus as SupportCaseStatus,
    };
  }
  if (row.eventType !== "message" || row.body === null) {
    throw new Error("requester timeline query returned a non-public event");
  }
  return {
    id: row.id,
    type: "message",
    occurredAt,
    actor,
    body: row.body,
    attachments: [],
  };
}

export function toStaffTimelineEvent(
  row: SupportTimelineEventRow,
  requesterMembershipId: string,
): StaffSupportTimelineEvent {
  const actor = timelineActor(
    row.actorMembershipId,
    row.actorDisplayName,
    requesterMembershipId,
  );
  const occurredAt = timelineIso(row.occurredAt);
  if (row.eventType === "case_created") {
    return { id: row.id, type: "case_created", occurredAt, actor };
  }
  if (row.eventType === "status_changed") {
    return {
      id: row.id,
      type: "status_changed",
      occurredAt,
      actor,
      fromStatus: row.fromStatus as SupportCaseStatus | null,
      toStatus: row.toStatus as SupportCaseStatus,
    };
  }
  if (row.body === null) {
    throw new Error("staff timeline query returned a message without a body");
  }
  return row.eventType === "internal_note"
    ? { id: row.id, type: "internal_note", occurredAt, actor, body: row.body, attachments: [] }
    : { id: row.id, type: "message", occurredAt, actor, body: row.body, attachments: [] };
}

interface TimelineInput<E> {
  /** Source row id (also the stable secondary sort key). */
  id: string;
  occurredAt: Date;
  build: (byMessage: Map<string, AttachmentRow[]>) => E;
}

/**
 * Merge, sort (occurredAt DESC, id DESC for deterministic pagination), page
 * with limit+1/offset, and attach per-page attachments. The `id` tie-break
 * makes ordering total, so offset paging never duplicates or skips an event.
 */
function assembleTimeline<E>(
  inputs: readonly TimelineInput<E>[],
  limit: number,
  offset: number,
  attachmentRows: readonly AttachmentRow[],
): { events: E[]; hasMore: boolean } {
  const sorted = [...inputs].sort((a, b) => {
    const dt = b.occurredAt.getTime() - a.occurredAt.getTime();
    if (dt !== 0) return dt;
    if (a.id < b.id) return 1;
    if (a.id > b.id) return -1;
    return 0;
  });
  const page = sorted.slice(offset, offset + limit + 1);
  const hasMore = page.length > limit;
  const events = hasMore ? page.slice(0, limit) : page;
  const byMessage = attachmentsByMessage(attachmentRows);
  return { events: events.map((e) => e.build(byMessage)), hasMore };
}

/** Staff timeline: case_created + public message + internal_note + status. */
export function buildStaffTimeline(
  caseRow: SupportCaseRow,
  messages: readonly StaffMessageRow[],
  history: readonly SupportHistoryRow[],
  attachmentRows: readonly AttachmentRow[],
  limit: number,
  offset: number,
): StaffSupportTimelineListResponse {
  const requesterMembershipId = caseRow.requesterMembershipId;
  const inputs: TimelineInput<StaffSupportTimelineEvent>[] = [
    {
      id: caseRow.id,
      occurredAt: caseRow.createdAt,
      build: () => ({
        id: caseRow.id,
        type: "case_created",
        occurredAt: caseRow.createdAt.toISOString(),
        actor: timelineActor(
          caseRow.requesterMembershipId,
          caseRow.requesterDisplayName,
          requesterMembershipId,
        ),
      }),
    },
  ];
  for (const m of messages) {
    inputs.push({
      id: m.id,
      occurredAt: m.createdAt,
      build: (byMessage) => {
        const attachments = (byMessage.get(m.id) ?? []).map(toAttachmentSummary);
        const actor = timelineActor(m.authorMembershipId, m.authorDisplayName, requesterMembershipId);
        const occurredAt = m.createdAt.toISOString();
        if (m.visibility === "internal") {
          return { id: m.id, type: "internal_note", occurredAt, actor, body: m.body, attachments };
        }
        return { id: m.id, type: "message", occurredAt, actor, body: m.body, attachments };
      },
    });
  }
  for (const h of history) {
    // The synthetic initial NULL->open entry is represented by case_created.
    if (h.fromStatus === null && h.toStatus === "open") continue;
    inputs.push({
      id: h.id,
      occurredAt: h.occurredAt,
      build: () => ({
        id: h.id,
        type: "status_changed",
        occurredAt: h.occurredAt.toISOString(),
        actor: timelineActor(h.actorMembershipId, h.actorDisplayName, requesterMembershipId),
        fromStatus: h.fromStatus as SupportCaseStatus | null,
        toStatus: h.toStatus as SupportCaseStatus,
      }),
    });
  }
  const { events, hasMore } = assembleTimeline(inputs, limit, offset, attachmentRows);
  return { items: events, limit, offset, hasMore };
}

/** Requester timeline: case_created + public message + status (no internal). */
export function buildRequesterTimeline(
  caseRow: SupportCaseRow,
  messages: readonly SupportMessageRow[],
  history: readonly SupportHistoryRow[],
  attachmentRows: readonly AttachmentRow[],
  limit: number,
  offset: number,
): RequesterSupportTimelineListResponse {
  const requesterMembershipId = caseRow.requesterMembershipId;
  const inputs: TimelineInput<RequesterSupportTimelineEvent>[] = [
    {
      id: caseRow.id,
      occurredAt: caseRow.createdAt,
      build: () => ({
        id: caseRow.id,
        type: "case_created",
        occurredAt: caseRow.createdAt.toISOString(),
        actor: timelineActor(
          caseRow.requesterMembershipId,
          caseRow.requesterDisplayName,
          requesterMembershipId,
        ),
      }),
    },
  ];
  for (const m of messages) {
    inputs.push({
      id: m.id,
      occurredAt: m.createdAt,
      build: (byMessage) => ({
        id: m.id,
        type: "message",
        occurredAt: m.createdAt.toISOString(),
        actor: timelineActor(m.authorMembershipId, m.authorDisplayName, requesterMembershipId),
        body: m.body,
        attachments: (byMessage.get(m.id) ?? []).map(toAttachmentSummary),
      }),
    });
  }
  for (const h of history) {
    if (h.fromStatus === null && h.toStatus === "open") continue;
    inputs.push({
      id: h.id,
      occurredAt: h.occurredAt,
      build: () => ({
        id: h.id,
        type: "status_changed",
        occurredAt: h.occurredAt.toISOString(),
        actor: timelineActor(h.actorMembershipId, h.actorDisplayName, requesterMembershipId),
        fromStatus: h.fromStatus as SupportCaseStatus | null,
        toStatus: h.toStatus as SupportCaseStatus,
      }),
    });
  }
  const { events, hasMore } = assembleTimeline(inputs, limit, offset, attachmentRows);
  return { items: events, limit, offset, hasMore };
}
