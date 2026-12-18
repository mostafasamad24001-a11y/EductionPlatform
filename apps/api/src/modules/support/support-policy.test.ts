import { describe, expect, it } from "vitest";
import type { SupportCaseStatus, SupportCaseStatusAction } from "@education-template/shared";
import {
  addSupportReplyRequestSchema,
  createSupportCaseRequestSchema,
  listOwnSupportCasesQuerySchema,
  staffSupportCaseDetailSchema,
  supportCaseDetailSchema,
} from "@education-template/shared";
import {
  SUPPORT_TRANSITIONS,
  canReplyOnStatus,
  normalizeCaseNumberInput,
  resolveTransition,
  wantsRequesterStatusNotification,
} from "./support-policy.js";
import {
  toRequesterDetail,
  toStaffDetail,
  type SupportCaseRow,
  type SupportHistoryRow,
  type StaffMessageRow,
} from "./support-response.js";
import {
  sanitizeMetadata,
  supportCaseAuditMetadata,
} from "../audit-logs/audit-log.metadata.js";

/**
 * Support V2 pure policy + projection contract tests (Phase 8, Prompt 7).
 *
 * No database, no HTTP: this file pins the server-authoritative lifecycle
 * matrix, the closed-case reply rule, the requester notification-wants
 * predicate, the audit metadata allowlist and the requester/staff projection
 * separation that keeps internal notes out of every requester DTO.
 */

const ALL_STATUSES: readonly SupportCaseStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "closed",
];

describe("support lifecycle transition matrix", () => {
  it("exposes exactly the four staff status actions", () => {
    expect(Object.keys(SUPPORT_TRANSITIONS).sort()).toEqual([
      "close",
      "reopen",
      "resolve",
      "start",
    ]);
  });

  const matrix: Array<
    [SupportCaseStatusAction, SupportCaseStatus, SupportCaseStatus | null]
  > = [
    // start: only open -> in_progress
    ["start", "open", "in_progress"],
    ["start", "in_progress", null],
    ["start", "resolved", null],
    ["start", "closed", null],
    // resolve: open | in_progress -> resolved
    ["resolve", "open", "resolved"],
    ["resolve", "in_progress", "resolved"],
    ["resolve", "resolved", null],
    ["resolve", "closed", null],
    // close: only resolved -> closed
    ["close", "open", null],
    ["close", "in_progress", null],
    ["close", "resolved", "closed"],
    ["close", "closed", null],
    // reopen: resolved | closed -> open
    ["reopen", "open", null],
    ["reopen", "in_progress", null],
    ["reopen", "resolved", "open"],
    ["reopen", "closed", "open"],
  ];

  it.each(matrix)("resolves %s on %s -> %s", (action, current, expected) => {
    expect(resolveTransition(action, current)).toBe(expected);
  });

  it("never resolves a transition onto the same state", () => {
    for (const [, current, expected] of matrix) {
      if (expected !== null) expect(expected).not.toBe(current);
    }
  });

  it("keeps exactly the domain statuses resolvable", () => {
    for (const status of ALL_STATUSES) {
      const legal = (Object.keys(SUPPORT_TRANSITIONS) as SupportCaseStatusAction[])
        .filter((action) => resolveTransition(action, status) !== null);
      expect(legal.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("reply and requester notification policy", () => {
  it("blocks public replies only on closed cases", () => {
    expect(canReplyOnStatus("open")).toBe(true);
    expect(canReplyOnStatus("in_progress")).toBe(true);
    expect(canReplyOnStatus("resolved")).toBe(true);
    expect(canReplyOnStatus("closed")).toBe(false);
  });

  it("notifies the requester only on resolve and reopen", () => {
    expect(wantsRequesterStatusNotification("resolved")).toBe(true);
    expect(wantsRequesterStatusNotification("open")).toBe(true);
    // Working/bookkeeping states are silent — no notification noise.
    expect(wantsRequesterStatusNotification("in_progress")).toBe(false);
    expect(wantsRequesterStatusNotification("closed")).toBe(false);
  });
});

describe("server-owned fields absent from request contracts", () => {
  it("rejects status/requester/priority knobs on case creation", () => {
    const base = {
      subject: "Cannot upload my assignment file",
      message: "The upload fails at 99 percent every single time.",
    };
    expect(() =>
      createSupportCaseRequestSchema.parse({ ...base, status: "closed" }),
    ).toThrow();
    expect(() =>
      createSupportCaseRequestSchema.parse({
        ...base,
        requesterMembershipId: "11111111-1111-4111-8111-111111111111",
      }),
    ).toThrow();
    expect(() =>
      createSupportCaseRequestSchema.parse({ ...base, priority: "high" }),
    ).toThrow();
    expect(() =>
      createSupportCaseRequestSchema.parse({ ...base, caseNumber: "SC-000001" }),
    ).toThrow();
  });

  it("has no visibility knob on the requester reply", () => {
    expect(() =>
      addSupportReplyRequestSchema.parse({
        message: "Any update on my case?",
        visibility: "internal",
      }),
    ).toThrow();
  });

  it("has no assignee/status filter injection on the requester list", () => {
    expect(() =>
      listOwnSupportCasesQuerySchema.parse({
        limit: 20,
        offset: 0,
        assigneeMembershipId: "11111111-1111-4111-8111-111111111111",
      }),
    ).toThrow();
  });
});

describe("support_case audit metadata family", () => {
  const ALLOWED = [
    "caseNumber",
    "status",
    "fromStatus",
    "toStatus",
    "visibility",
    "attachmentCount",
  ];

  it("emits only allowlisted reference fields", () => {
    const metadata = supportCaseAuditMetadata({
      caseNumber: "SC-000042",
      status: "open",
      fromStatus: "open",
      toStatus: "in_progress",
      visibility: "internal",
      attachmentCount: 2,
    });
    expect(metadata).toEqual({
      caseNumber: "SC-000042",
      status: "open",
      fromStatus: "open",
      toStatus: "in_progress",
      visibility: "internal",
      attachmentCount: 2,
    });
    for (const key of Object.keys(metadata ?? {})) expect(ALLOWED).toContain(key);
  });

  it("returns null when nothing reference-safe was supplied", () => {
    expect(supportCaseAuditMetadata({})).toBeNull();
  });

  it("central sanitizer drops bodies, object keys and unknown families", () => {
    expect(
      sanitizeMetadata("support_case.reply", {
        message: "internal body must never persist",
        objectKey: "institutions/x/support/y",
        caseNumber: "SC-000042",
      }),
    ).toEqual({ caseNumber: "SC-000042" });
    expect(
      sanitizeMetadata("support_case.internal_note", { message: "secret note" }),
    ).toBeNull();
    expect(sanitizeMetadata("support_unknown_family", { subject: "x" })).toBeNull();
  });

  it("central sanitizer rejects nested data and sensitive keys and bounds values", () => {
    expect(
      sanitizeMetadata("support_case.create", {
        caseNumber: "SC-000042",
        subject: "unneeded user text",
        accessToken: "never persist",
        nested: { note: "private" },
        attachmentCount: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({ caseNumber: "SC-000042" });
    expect(
      sanitizeMetadata("announcement.create", {
        title: "x".repeat(1200),
      }),
    ).toEqual({ title: "x".repeat(1000) });
  });
});

describe("requester/staff projection separation", () => {
  const now = new Date("2026-09-01T00:00:00.000Z");
  const caseRow: SupportCaseRow = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    caseNumber: "SC-000042",
    subject: "Cannot upload my assignment file",
    status: "open",
    version: 1,
    resolvedAt: null,
    closedAt: null,
    lastActivityAt: now,
    createdAt: now,
    requesterMembershipId: "44444444-4444-4444-8444-444444444444",
    requesterDisplayName: "Requester One",
  };
  const historyRow: SupportHistoryRow = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    fromStatus: null,
    toStatus: "open",
    actorMembershipId: caseRow.requesterMembershipId,
    actorDisplayName: "Requester One",
    occurredAt: now,
  };
  const internalShapedRow: StaffMessageRow = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    authorMembershipId: "55555555-5555-5555-8555-555555555555",
    authorDisplayName: "Support One",
    body: "internal-only working note",
    createdAt: now,
    visibility: "internal",
  };

  it("requester detail validates and never carries visibility", () => {
    const detail = toRequesterDetail(caseRow, [internalShapedRow], [historyRow], []);
    expect(() => supportCaseDetailSchema.parse(detail)).not.toThrow();
    expect(detail.messages).toHaveLength(1);
    // Even when handed a row that carries visibility, the requester builder
    // emits a DTO without the field — internal notes can never leak by shape.
    expect(Object.keys(detail.messages[0] ?? {})).not.toContain("visibility");
    // The visibility FIELD is what carries internal state — the body itself is
    // only ever supplied by service-layer public-row queries (typed contract).
    expect(detail.messages[0]?.author.kind).toBe("support");
  });

  it("staff detail validates and keeps explicit visibility", () => {
    const detail = toStaffDetail(caseRow, [internalShapedRow], [historyRow], []);
    expect(() => staffSupportCaseDetailSchema.parse(detail)).not.toThrow();
    expect(detail.messages[0]?.visibility).toBe("internal");
    expect(detail.requester).toEqual({
      membershipId: caseRow.requesterMembershipId,
      displayName: "Requester One",
    });
  });

  it("requester schema is strict: a leaked visibility field fails parsing", () => {
    const detail = toRequesterDetail(caseRow, [internalShapedRow], [historyRow], []);
    const leaked = {
      ...detail,
      messages: [{ ...(detail.messages[0] as object), visibility: "internal" }],
    };
    expect(() => supportCaseDetailSchema.parse(leaked)).toThrow();
  });
});

describe("case-number search normalization (Prompt 8)", () => {
  it("normalizes a bare number to the padded SC form", () => {
    expect(normalizeCaseNumberInput("42")).toBe("SC-000042");
    expect(normalizeCaseNumberInput("7")).toBe("SC-000007");
  });

  it("normalizes the canonical form and tolerates case/space variants", () => {
    expect(normalizeCaseNumberInput("SC-000042")).toBe("SC-000042");
    expect(normalizeCaseNumberInput("sc-000042")).toBe("SC-000042");
    expect(normalizeCaseNumberInput("  SC-000042  ")).toBe("SC-000042");
  });

  it("returns null for values that are not a case number (anti-enumeration)", () => {
    expect(normalizeCaseNumberInput("DROP TABLE")).toBeNull();
    expect(normalizeCaseNumberInput("SC-ABC")).toBeNull();
    expect(normalizeCaseNumberInput("")).toBeNull();
  });

  it("is a pure function (no tenant, no clock, no database)", () => {
    expect(normalizeCaseNumberInput("42")).toBe(normalizeCaseNumberInput("42"));
  });
});
