import { describe, expect, it } from "vitest";
import {
  listSupportCasesQuerySchema,
  listSupportTimelineQuerySchema,
  supportQueueCountsSchema,
  requesterSupportTimelineListResponseSchema,
  staffSupportTimelineListResponseSchema,
} from "@education-template/shared";

/**
 * Support operations query + projection contracts (Phase 8, Prompt 8).
 *
 * No HTTP, no database: this file pins the server-side validation edges that
 * keep the queue and the timeline safe before any data leaves the process:
 *
 *  - the sort allowlist (a sort key can never become SQL),
 *  - bounded pagination (limit 1..100, offset >= 0),
 *  - bounded, trimmed search terms and coerced date ranges,
 *  - the server-computed counts shape,
 *  - the structural separation that makes an internal_note in a requester
 *    timeline a hard parse failure rather than a rendering concern.
 */

const ACTOR = {
  membershipId: "22222222-2222-4222-8222-222222222222",
  displayName: "Requester One",
  kind: "requester",
} as const;

const SUPPORT_ACTOR = { ...ACTOR, kind: "support" } as const;

function internalNoteEvent() {
  return {
    id: "99999999-9999-4999-8999-999999999999",
    type: "internal_note",
    occurredAt: "2026-01-01T00:00:00.000Z",
    actor: SUPPORT_ACTOR,
    body: "Internal-only working note.",
    attachments: [],
  };
}

function messageEvent() {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    type: "message",
    occurredAt: "2026-01-01T00:00:00.000Z",
    actor: ACTOR,
    body: "Public reply.",
    attachments: [],
  };
}

describe("queue query validation (Prompt 8)", () => {
  it("applies the safe defaults (bounded page, lastActivity desc)", () => {
    expect(listSupportCasesQuerySchema.parse({})).toEqual({
      limit: 20,
      offset: 0,
      sortBy: "lastActivity",
      sortOrder: "desc",
    });
  });

  it("accepts the full filter surface", () => {
    const parsed = listSupportCasesQuerySchema.parse({
      status: "open",
      q: "upload failure",
      caseNumber: "SC-000042",
      createdFrom: "2026-01-01T00:00:00.000Z",
      createdTo: "2026-02-01T00:00:00.000Z",
      activityFrom: "2026-01-15T00:00:00.000Z",
      activityTo: "2026-02-15T00:00:00.000Z",
      sortBy: "createdAt",
      sortOrder: "asc",
      limit: "50",
      offset: "100",
    });
    expect(parsed.sortBy).toBe("createdAt");
    expect(parsed.sortOrder).toBe("asc");
    expect(parsed.limit).toBe(50);
    expect(parsed.offset).toBe(100);
    expect(parsed.createdFrom).toBeInstanceOf(Date);
  });

  it("rejects a sort-injection value (allowlist only, no free-form column)", () => {
    expect(() =>
      listSupportCasesQuerySchema.parse({
        sortBy: "last_activity_at); DROP TABLE support_cases; --",
      }),
    ).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ sortOrder: "ASC; --" })).toThrow();
  });

  it("rejects pagination abuse (limit over 100, non-integer, negative offset)", () => {
    expect(() => listSupportCasesQuerySchema.parse({ limit: "101" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ limit: "1000" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ limit: "1.5" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ limit: "0" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ offset: "-1" })).toThrow();
  });

  it("rejects search terms outside the bound", () => {
    expect(() =>
      listSupportCasesQuerySchema.parse({ q: "x".repeat(101) }),
    ).toThrow();
    // Whitespace-only collapses to empty and violates min(1).
    expect(() => listSupportCasesQuerySchema.parse({ q: "   " })).toThrow();
    expect(listSupportCasesQuerySchema.parse({ q: "x".repeat(100) }).q).toHaveLength(100);
  });

  it("rejects uncoercible date-range bounds", () => {
    expect(() =>
      listSupportCasesQuerySchema.parse({ createdFrom: "not-a-date" }),
    ).toThrow();
    expect(() =>
      listSupportCasesQuerySchema.parse({ activityTo: "2026-13-45" }),
    ).toThrow();
  });

  it("is strict: unknown query parameters never pass through", () => {
    expect(() =>
      listSupportCasesQuerySchema.parse({ assignee: "me", priority: "high" }),
    ).toThrow();
  });
});

describe("timeline query validation (Prompt 8)", () => {
  it("applies bounded defaults and rejects abuse", () => {
    expect(listSupportTimelineQuerySchema.parse({})).toEqual({
      limit: 20,
      offset: 0,
    });
    expect(() => listSupportTimelineQuerySchema.parse({ limit: "500" })).toThrow();
    expect(() => listSupportTimelineQuerySchema.parse({ offset: "-1" })).toThrow();
  });
});

describe("queue counts contract (Prompt 8)", () => {
  it("is the server-computed five-field aggregate and nothing else", () => {
    const counts = supportQueueCountsSchema.parse({
      open: 3,
      in_progress: 1,
      resolved: 2,
      closed: 4,
      total: 10,
    });
    expect(counts.total).toBe(10);
    // No unassigned/mine/overdue fields exist (not source-backed).
    expect(Object.keys(counts).sort()).toEqual([
      "closed",
      "in_progress",
      "open",
      "resolved",
      "total",
    ]);
  });

  it("rejects negative or non-integer counts and unknown fields", () => {
    const base = { open: 0, in_progress: 0, resolved: 0, closed: 0, total: 0 };
    expect(() =>
      supportQueueCountsSchema.parse({ ...base, unassigned: 1 }),
    ).toThrow();
    expect(() => supportQueueCountsSchema.parse({ ...base, open: -1 })).toThrow();
    expect(() => supportQueueCountsSchema.parse({ ...base, open: 1.5 })).toThrow();
  });
});

describe("timeline projection separation (Prompt 8)", () => {
  it("requester timeline parses public events", () => {
    const parsed = requesterSupportTimelineListResponseSchema.parse({
      items: [messageEvent()],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    expect(parsed.items).toHaveLength(1);
  });

  it("requester timeline HARD-FAILS on an internal_note (structural leak guard)", () => {
    expect(() =>
      requesterSupportTimelineListResponseSchema.parse({
        items: [internalNoteEvent()],
        limit: 20,
        offset: 0,
        hasMore: false,
      }),
    ).toThrow();
    // Also rejected when mixed with a public event.
    expect(() =>
      requesterSupportTimelineListResponseSchema.parse({
        items: [messageEvent(), internalNoteEvent()],
        limit: 20,
        offset: 0,
        hasMore: false,
      }),
    ).toThrow();
  });

  it("staff timeline accepts the internal_note variant", () => {
    const parsed = staffSupportTimelineListResponseSchema.parse({
      items: [messageEvent(), internalNoteEvent()],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    expect(parsed.items.map((e) => e.type)).toEqual(["message", "internal_note"]);
  });

  it("both timeline responses are strict (no extra metadata/count fields)", () => {
    const staff = staffSupportTimelineListResponseSchema.parse({
      items: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    expect(() =>
      staffSupportTimelineListResponseSchema.parse({
        ...staff,
        notificationCount: 3,
      }),
    ).toThrow();
    expect(() =>
      requesterSupportTimelineListResponseSchema.parse({
        ...staff,
        audit: { actor: "someone" },
      }),
    ).toThrow();
  });

  it("timeline events are strict (a leaked visibility field fails parsing)", () => {
    expect(() =>
      requesterSupportTimelineListResponseSchema.parse({
        items: [{ ...messageEvent(), visibility: "internal" }],
        limit: 20,
        offset: 0,
        hasMore: false,
      }),
    ).toThrow();
  });
});
