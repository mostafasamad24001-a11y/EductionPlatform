import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { getDb, closeDb } from "../../lib/db/database.js";
import {
  institutions,
  application_users,
  institution_memberships,
  support_cases,
  support_case_messages,
  support_case_status_history,
  support_case_attachments,
} from "@education-template/database/schema";
import { listSupportCasesQuerySchema } from "@education-template/shared";
import { supportStaffService } from "./support-staff.service.js";
import { supportCaseService } from "./support-case.service.js";
import { SupportCaseNotFoundError } from "./support-errors.js";
import { SupportAttachmentNotFoundError } from "./support-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

/**
 * Support operations against the real test database (Phase 8, Prompt 8).
 *
 * This is the API package's first unmocked-`getDb` integration test. It runs
 * against TEST_DATABASE_URL (the vitest guard resolves the pool to the test
 * target), seeds per-run-unique tenants, and proves the Prompt-8 read model at
 * 1000+ case scale:
 *
 *  - server-side search never crosses the tenant boundary (authorization
 *    happens before results leave the server),
 *  - case-number lookup is exact + normalized + anti-enumerating,
 *  - sorting is allowlisted and deterministic (stable id tie-break),
 *  - counts are computed server-side with the same tenant scope,
 *  - the staff timeline and the requester timeline are DIFFERENT projections
 *    with the internal note excluded at the query layer,
 *  - every operation in this file is a READ: row snapshots taken before and
 *    after prove zero mutations.
 */

const RUN = randomUUID();
const BASE = new Date("2026-03-01T00:00:00.000Z");
const HOT_LAST_ACTIVITY = new Date(BASE.getTime() + 500 * 86_400_000);
const HOT_CREATED = new Date(BASE.getTime() + 600 * 86_400_000);
const T0 = new Date(BASE.getTime() + 700 * 86_400_000);
const minute = (n: number) => new Date(BASE.getTime() + n * 60_000);
const at = (n: number) => new Date(T0.getTime() + n * 60_000);

const STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
const BULK = 1000;

let instA: string;
let instB: string;
let userOwner: string;
let userPeer: string;
let userForeign: string;
let ownerMembership: string;
let peerMembership: string;
let foreignMembership: string;

const bulkIds: string[] = [];
const needleIds: string[] = [];
const hotIds: string[] = [];
let focalId: string;
let msgPublicRequester: string;
let msgPublicStaff: string;
let msgInternal: string;
let attachmentId: string;
let internalAttachmentId: string;
let otherCaseMessageId: string;
let otherCaseAttachmentId: string;

interface RowSnapshot {
  cases: number;
  versions: string;
  messages: number;
  history: number;
  attachments: number;
}
let beforeSnapshot: RowSnapshot;

async function snapshotInstitution(): Promise<RowSnapshot> {
  const db = getDb();
  const [c] = await db
    .select({
      n: sql<number>`count(*)::int`,
      v: sql<string>`coalesce(sum(version), 0)::text`,
    })
    .from(support_cases)
    .where(eq(support_cases.institution_id, instA));
  const [m] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(support_case_messages)
    .where(eq(support_case_messages.institution_id, instA));
  const [h] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(support_case_status_history)
    .where(eq(support_case_status_history.institution_id, instA));
  const [a] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(support_case_attachments)
    .where(eq(support_case_attachments.institution_id, instA));
  return {
    cases: c!.n,
    versions: c!.v,
    messages: m!.n,
    history: h!.n,
    attachments: a!.n,
  };
}

beforeAll(async () => {
  const db = getDb();

  // --- tenants / identities (per-run-unique, no cross-run collision) --------
  instA = randomUUID();
  instB = randomUUID();
  await db.insert(institutions).values([
    { id: instA, name: `Support Ops A ${RUN.slice(0, 8)}`, slug: `sup-ops-a-${RUN.slice(0, 8)}` },
    { id: instB, name: `Support Ops B ${RUN.slice(0, 8)}`, slug: `sup-ops-b-${RUN.slice(0, 8)}` },
  ]);

  userOwner = randomUUID();
  userPeer = randomUUID();
  userForeign = randomUUID();
  await db.insert(application_users).values([
    { id: userOwner, email: `sup-owner-${RUN}@test.example.com`, status: "active" },
    { id: userPeer, email: `sup-peer-${RUN}@test.example.com`, status: "active" },
    { id: userForeign, email: `sup-foreign-${RUN}@test.example.com`, status: "active" },
  ]);

  ownerMembership = randomUUID();
  peerMembership = randomUUID();
  foreignMembership = randomUUID();
  await db.insert(institution_memberships).values([
    { id: ownerMembership, institution_id: instA, user_id: userOwner, status: "active" },
    { id: peerMembership, institution_id: instA, user_id: userPeer, status: "active" },
    { id: foreignMembership, institution_id: instB, user_id: userForeign, status: "active" },
  ]);

  // --- 1000 bulk cases: staggered created_at, ALL EQUAL last_activity_at ----
  // Equal last-activity values force the id tie-break on the default sort,
  // which is exactly the pagination-stability case the mandate calls out.
  const bulkRows = Array.from({ length: BULK }, (_, i) => {
    const id = randomUUID();
    bulkIds.push(id);
    const isNeedle = i % 100 === 0;
    if (isNeedle) needleIds.push(id);
    return {
      id,
      institution_id: instA,
      case_number: `SC-${String(100000 + i)}`,
      subject: isNeedle ? `Needle case ${i}` : `Bulk case ${i}`,
      status: STATUSES[i % 4]!,
      version: 1,
      requester_membership_id: ownerMembership,
      last_activity_at: BASE, // identical for every bulk row
      created_at: minute(i), // strictly staggered
    };
  });

  // --- 5 "hot" cases: last_activity far in the future (sort head) ----------
  const hotRows = Array.from({ length: 5 }, (_, i) => {
    const id = randomUUID();
    hotIds.push(id);
    return {
      id,
      institution_id: instA,
      case_number: `SC-${String(200000 + i)}`,
      subject: `Hot case ${i}`,
      status: "open" as const,
      version: 1,
      requester_membership_id: ownerMembership,
      last_activity_at: HOT_LAST_ACTIVITY,
      created_at: HOT_CREATED,
    };
  });

  // --- focal case for timeline tests ---------------------------------------
  focalId = randomUUID();
  const focalRow = {
    id: focalId,
    institution_id: instA,
    case_number: "SC-777777",
    subject: "Focal upload failure",
    status: "resolved" as const,
    version: 1,
    requester_membership_id: ownerMembership,
    last_activity_at: at(4), // newest activity in the institution
    resolved_at: at(4),
    created_at: T0,
  };

  // --- foreign tenant decoys: same searchable word, different institution ---
  const foreignRows = Array.from({ length: 5 }, (_, i) => ({
    id: randomUUID(),
    institution_id: instB,
    case_number: `SC-${String(900000 + i)}`,
    subject: `Needle foreign ${i}`,
    status: "open" as const,
    version: 1,
    requester_membership_id: foreignMembership,
    last_activity_at: BASE,
    created_at: BASE,
  }));

  await db.insert(support_cases).values([...bulkRows, ...hotRows, focalRow, ...foreignRows]);

  // --- focal conversation: 2 public messages, 1 internal note, 3 transitions
  msgPublicRequester = randomUUID();
  msgPublicStaff = randomUUID();
  msgInternal = randomUUID();
  await db.insert(support_case_messages).values([
    {
      id: msgPublicRequester,
      institution_id: instA,
      case_id: focalId,
      author_membership_id: ownerMembership,
      visibility: "public",
      body: "First report of the problem.",
      created_at: at(1),
    },
    {
      id: msgPublicStaff,
      institution_id: instA,
      case_id: focalId,
      author_membership_id: peerMembership,
      visibility: "public",
      body: "We are looking into it.",
      created_at: at(3),
    },
    {
      id: msgInternal,
      institution_id: instA,
      case_id: focalId,
      author_membership_id: peerMembership,
      visibility: "internal",
      body: "INTERNAL-MARKER-xyz: reproduce behind VPN.",
      created_at: at(5),
    },
  ]);

  await db.insert(support_case_status_history).values([
    // Synthetic initial NULL -> open (must be skipped by both timelines).
    {
      id: randomUUID(),
      institution_id: instA,
      case_id: focalId,
      from_status: null,
      to_status: "open",
      actor_membership_id: ownerMembership,
      occurred_at: at(0),
    },
    {
      id: randomUUID(),
      institution_id: instA,
      case_id: focalId,
      from_status: "open",
      to_status: "in_progress",
      actor_membership_id: peerMembership,
      occurred_at: at(2),
    },
    {
      id: randomUUID(),
      institution_id: instA,
      case_id: focalId,
      from_status: "in_progress",
      to_status: "resolved",
      actor_membership_id: peerMembership,
      occurred_at: at(4),
    },
  ]);

  attachmentId = randomUUID();
  await db.insert(support_case_attachments).values([
    {
      id: attachmentId,
      institution_id: instA,
      message_id: msgPublicRequester,
      object_key: `support/${RUN}/report.txt`,
      original_filename: "report.txt",
      content_type: "text/plain",
      byte_size: 128,
      created_at: at(1),
    },
  ]);

  // Requester attachment lookup must bind both the owning case and the
  // requester-visible message. These rows model IDs an attacker may learn.
  internalAttachmentId = randomUUID();
  otherCaseMessageId = randomUUID();
  otherCaseAttachmentId = randomUUID();
  await db.insert(support_case_messages).values({
    id: otherCaseMessageId,
    institution_id: instA,
    case_id: bulkIds[0]!,
    author_membership_id: ownerMembership,
    visibility: "public",
    body: "Another case's public message.",
    created_at: at(6),
  });
  await db.insert(support_case_attachments).values([
    {
      id: internalAttachmentId,
      institution_id: instA,
      message_id: msgInternal,
      object_key: `support/${RUN}/internal.txt`,
      original_filename: "internal.txt",
      content_type: "text/plain",
      byte_size: 128,
      created_at: at(5),
    },
    {
      id: otherCaseAttachmentId,
      institution_id: instA,
      message_id: otherCaseMessageId,
      object_key: `support/${RUN}/other-case.txt`,
      original_filename: "other-case.txt",
      content_type: "text/plain",
      byte_size: 128,
      created_at: at(6),
    },
  ]);

  beforeSnapshot = await snapshotInstitution();
}, 60_000);

afterAll(async () => {
  if (!instA) return;
  const db = getDb();
  await db
    .delete(support_case_attachments)
    .where(eq(support_case_attachments.institution_id, instA));
  await db.delete(support_case_messages).where(eq(support_case_messages.institution_id, instA));
  await db
    .delete(support_case_status_history)
    .where(eq(support_case_status_history.institution_id, instA));
  // Both tenants' cases must go before the memberships they reference.
  await db
    .delete(support_cases)
    .where(inArray(support_cases.institution_id, [instA, instB]));
  await db
    .delete(institution_memberships)
    .where(inArray(institution_memberships.id, [ownerMembership, peerMembership, foreignMembership]));
  await db
    .delete(application_users)
    .where(inArray(application_users.id, [userOwner, userPeer, userForeign]));
  await db.delete(institutions).where(inArray(institutions.id, [instA, instB]));
  await closeDb();
}, 60_000);

/** Asserts the (lastActivity DESC, id DESC) contract across a page boundary. */
function expectStableOrdering(items: Array<{ id: string; lastActivityAt: string }>): void {
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1]!;
    const cur = items[i]!;
    expect(Date.parse(prev.lastActivityAt)).toBeGreaterThanOrEqual(
      Date.parse(cur.lastActivityAt),
    );
    if (prev.lastActivityAt === cur.lastActivityAt) {
      expect(prev.id > cur.id).toBe(true); // descending id tie-break
    }
  }
}

describe("support operations at 1000+ case scale (real DB)", () => {
  it(
    "subject search is case-insensitive, bounded to the page, tenant-scoped",
    async () => {
      const query = listSupportCasesQuerySchema.parse({ q: "needle", limit: 100 });
      const page = await supportStaffService.listCases(instA, query);
      // Exactly the 10 seeded needles of THIS tenant - instB needles never
      // appear because authorization scopes the query before results leave.
      expect(page.items).toHaveLength(10);
      expect(new Set(page.items.map((c) => c.id))).toEqual(new Set(needleIds));
      expect(page.hasMore).toBe(false);
    },
    30_000,
  );

  it(
    "case-number lookup normalizes, matches exactly, and anti-enumerates",
    async () => {
      const wanted = bulkIds[42]!;
      const lower = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ caseNumber: "sc-100042" }),
      );
      expect(lower.items.map((c) => c.id)).toEqual([wanted]);

      const bare = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ caseNumber: "100042" }),
      );
      expect(bare.items.map((c) => c.id)).toEqual([wanted]);

      // Same-tenant unknown number and a FOREIGN tenant number are both plain
      // empty pages: indistinguishable, so no enumeration channel.
      const unknown = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ caseNumber: "SC-999999" }),
      );
      expect(unknown.items).toEqual([]);
      const foreign = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ caseNumber: "SC-900001" }),
      );
      expect(foreign.items).toEqual([]);

      // A term that cannot be a case number becomes an empty page, not an error.
      const garbage = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ caseNumber: "DROP TABLE cases" }),
      );
      expect(garbage.items).toEqual([]);
    },
    30_000,
  );

  it(
    "default sort orders by last-activity with a stable id tie-break",
    async () => {
      const query = listSupportCasesQuerySchema.parse({ limit: 100 });
      const page1 = await supportStaffService.listCases(instA, query);
      expect(page1.items).toHaveLength(100);
      expect(page1.hasMore).toBe(true);

      // Unique activity head: focal first, then the 5 hot cases as a set.
      expect(page1.items[0]!.id).toBe(focalId);
      expect(new Set(page1.items.slice(1, 6).map((c) => c.id))).toEqual(new Set(hotIds));
      expectStableOrdering(page1.items);

      // Page 2 continues deterministically: no duplicates, no gaps, and a
      // re-fetch of page 1 is byte-for-byte identical.
      const page2 = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ limit: 100, offset: 100 }),
      );
      expect(page2.items).toHaveLength(100);
      const ids1 = page1.items.map((c) => c.id);
      const ids2 = page2.items.map((c) => c.id);
      expect(ids2.filter((id) => ids1.includes(id))).toEqual([]);
      expectStableOrdering([...page1.items.slice(-1), ...page2.items]);
      const again = await supportStaffService.listCases(instA, query);
      expect(again.items.map((c) => c.id)).toEqual(ids1);
    },
    30_000,
  );

  it(
    "createdAt sort allowlist orders strictly and stays tenant-scoped",
    async () => {
      const asc = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ limit: 100, sortBy: "createdAt", sortOrder: "asc" }),
      );
      expect(asc.items.map((c) => c.id)).toEqual(bulkIds.slice(0, 100));
      for (let i = 1; i < asc.items.length; i += 1) {
        expect(Date.parse(asc.items[i]!.createdAt)).toBeGreaterThan(
          Date.parse(asc.items[i - 1]!.createdAt),
        );
      }

      const desc = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({ limit: 100, sortBy: "createdAt", sortOrder: "desc" }),
      );
      expect(desc.items[0]!.id).toBe(focalId);
      expect(new Set(desc.items.slice(1, 6).map((c) => c.id))).toEqual(new Set(hotIds));
      expect(desc.items[6]!.id).toBe(bulkIds[BULK - 1]);
    },
    30_000,
  );

  it(
    "date-range filters bound the window on both columns",
    async () => {
      const created = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({
          limit: 100,
          sortBy: "createdAt",
          sortOrder: "asc",
          createdFrom: minute(500).toISOString(),
          createdTo: minute(599).toISOString(),
        }),
      );
      expect(created.items.map((c) => c.id)).toEqual(bulkIds.slice(500, 600));

      const activity = await supportStaffService.listCases(
        instA,
        listSupportCasesQuerySchema.parse({
          limit: 100,
          activityFrom: BASE.toISOString(),
          activityTo: BASE.toISOString(),
        }),
      );
      expect(activity.items).toHaveLength(100);
      expect(activity.hasMore).toBe(true);
      for (const item of activity.items) {
        expect(item.lastActivityAt).toBe(BASE.toISOString());
      }
      // The focal case (newest activity) is outside the window.
      expect(activity.items.map((c) => c.id)).not.toContain(focalId);
    },
    30_000,
  );

  it(
    "counts are computed server-side with the queue's tenant scope",
    async () => {
      const counts = await supportStaffService.getQueueCounts(instA);
      // bulk (250 per status) + 5 hot open + 1 focal resolved. instB's 5 open
      // cases are absent: same authorization scope as the queue itself.
      expect(counts).toEqual({
        open: 255,
        in_progress: 250,
        resolved: 251,
        closed: 250,
        total: 1006,
      });

      const foreignCounts = await supportStaffService.getQueueCounts(instB);
      expect(foreignCounts).toEqual({
        open: 5,
        in_progress: 0,
        resolved: 0,
        closed: 0,
        total: 5,
      });
    },
    30_000,
  );

  it(
    "staff timeline carries internal notes; the synthetic initial row is skipped",
    async () => {
      const timeline = await supportStaffService.getTimeline(instA, focalId, 50, 0);
      expect(timeline.hasMore).toBe(false);
      expect(timeline.items.map((e) => e.type)).toEqual([
        "internal_note", // at(5)
        "status_changed", // at(4) in_progress -> resolved
        "message", // at(3)
        "status_changed", // at(2) open -> in_progress
        "message", // at(1)
        "case_created", // T0
      ]);
      // 3 messages + 3 transitions - 1 synthetic initial = 6, never 7.
      expect(timeline.items).toHaveLength(6);
      const statusEvents = timeline.items.filter((e) => e.type === "status_changed");
      expect(statusEvents).toHaveLength(2);
      for (const e of statusEvents) {
        expect(e.type === "status_changed" && e.fromStatus).not.toBeNull();
      }
      const note = timeline.items[0]!;
      expect(note.type === "internal_note" && note.body).toContain("INTERNAL-MARKER-xyz");
      expect(note.actor.kind).toBe("support");

      // Chronological DESC ordering across the page.
      for (let i = 1; i < timeline.items.length; i += 1) {
        expect(Date.parse(timeline.items[i - 1]!.occurredAt)).toBeGreaterThanOrEqual(
          Date.parse(timeline.items[i]!.occurredAt),
        );
      }
    },
    30_000,
  );

  it(
    "requester timeline excludes internal notes entirely (query-layer privacy)",
    async () => {
      const timeline = await supportCaseService.getTimeline(
        instA,
        ownerMembership,
        focalId,
        50,
        0,
      );
      expect(timeline.items.map((e) => e.type)).toEqual([
        "status_changed", // at(4)
        "message", // at(3) staff reply
        "status_changed", // at(2)
        "message", // at(1) requester report
        "case_created", // T0
      ]);
      expect(timeline.items).toHaveLength(5);
      expect(
        timeline.items.some((e) => (e.type as string) === "internal_note"),
      ).toBe(false);

      // Not merely absent as a type: the internal body never reaches the DTO.
      const serialized = JSON.stringify(timeline);
      expect(serialized).not.toContain("INTERNAL-MARKER-xyz");
      expect(serialized).not.toContain("internal_note");

      // The public message still carries its attachment summary.
      const report = timeline.items.find((e) => e.id === msgPublicRequester);
      expect(report?.type === "message" && report.attachments).toHaveLength(1);
      expect(report?.type === "message" && report.attachments[0]?.id).toBe(attachmentId);
    },
    30_000,
  );

  it(
    "requester attachment access rejects internal messages and messages from another case",
    async () => {
      const actor = createTestActor({
        institutionId: instA,
        actorMembershipId: ownerMembership,
      });
      await expect(
        supportCaseService.attachmentAccess(
          instA,
          ownerMembership,
          focalId,
          msgInternal,
          internalAttachmentId,
          actor,
        ),
      ).rejects.toBeInstanceOf(SupportAttachmentNotFoundError);

      await expect(
        supportCaseService.attachmentAccess(
          instA,
          ownerMembership,
          focalId,
          otherCaseMessageId,
          otherCaseAttachmentId,
          actor,
        ),
      ).rejects.toBeInstanceOf(SupportAttachmentNotFoundError);

      await expect(
        supportCaseService.attachmentAccess(
          instA,
          peerMembership,
          focalId,
          msgPublicRequester,
          attachmentId,
          createTestActor({
            institutionId: instA,
            actorMembershipId: peerMembership,
          }),
        ),
      ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    },
    30_000,
  );

  it(
    "requester timeline paging is deterministic and ownership is enforced",
    async () => {
      const first = await supportCaseService.getTimeline(
        instA,
        ownerMembership,
        focalId,
        2,
        0,
      );
      expect(first.items.map((e) => e.type)).toEqual(["status_changed", "message"]);
      expect(first.hasMore).toBe(true);

      const second = await supportCaseService.getTimeline(
        instA,
        ownerMembership,
        focalId,
        2,
        2,
      );
      expect(second.items.map((e) => e.type)).toEqual(["status_changed", "message"]);
      const overlap = second.items.filter((s) => first.items.some((f) => f.id === s.id));
      expect(overlap).toEqual([]);

      // A same-tenant peer gets exactly the "missing case" error (anti-
      // enumeration: identical to a non-existent id).
      await expect(
        supportCaseService.getTimeline(instA, peerMembership, focalId, 20, 0),
      ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
      await expect(
        supportCaseService.getTimeline(instA, peerMembership, randomUUID(), 20, 0),
      ).rejects.toBeInstanceOf(SupportCaseNotFoundError);

      // The foreign tenant's staff service cannot read this case either.
      await expect(
        supportStaffService.getTimeline(instB, focalId, 20, 0),
      ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    },
    30_000,
  );

  it(
    "the Prompt-8 queue indexes exist on support_cases",
    async () => {
      const rows = (await getDb().execute(
        sql`select indexname from pg_indexes where tablename = 'support_cases'`,
      )) as unknown as Array<{ indexname: string }>;
      expect(rows.map((r) => r.indexname)).toEqual(
        expect.arrayContaining([
          "support_cases_institution_last_activity_idx",
          "support_cases_institution_created_idx",
          "support_cases_staff_queue_idx",
          "support_cases_institution_case_number_unique",
        ]),
      );
    },
    30_000,
  );

  it(
    "every operation in this suite was a read (zero mutations)",
    async () => {
      expect(await snapshotInstitution()).toEqual(beforeSnapshot);
    },
    30_000,
  );
});
