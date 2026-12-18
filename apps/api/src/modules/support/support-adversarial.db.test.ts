import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { randomUUID } from "crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb, closeDb } from "../../lib/db/database.js";
import { getPostgresError } from "../../lib/errors/map-pg-error.js";
import {
  institutions,
  application_users,
  institution_memberships,
  audit_logs,
  roles,
  membership_roles,
  support_cases,
  support_case_messages,
  support_case_status_history,
} from "@education-template/database/schema";
import {
  createSupportCaseRequestSchema,
  addSupportReplyRequestSchema,
  addSupportInternalNoteRequestSchema,
  supportStatusActionRequestSchema,
  listOwnSupportCasesQuerySchema,
  listSupportCasesQuerySchema,
} from "@education-template/shared";
import { supportCaseService, appendPublicReply } from "./support-case.service.js";
import { supportStaffService } from "./support-staff.service.js";
import {
  SupportCaseNotFoundError,
  SupportCaseClosedError,
  SupportInvalidTransitionError,
  SupportStaleVersionError,
} from "./support-errors.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import * as notificationService from "../notification/notification.service.js";

/**
 * Support adversarial hardening (Phase 8, Prompt 9) — REAL DATABASE.
 *
 * Every attack below is exercised against the live test database through the
 * canonical service entry points (the same code paths the routes call), so
 * the transactional invariants (row locks, CAS versioning, in-transaction
 * audit, requester-safe projections) are actually executed, not simulated.
 *
 * Covered attack classes:
 *  - live audit commit for every support_case.* action (permanent lock for
 *    the Prompt-9 critical defect that the stale audit_logs CHECK used to
 *    reject every support mutation),
 *  - same-tenant peer IDOR + anti-enumeration parity,
 *  - cross-tenant staff isolation (queue / search / case number / direct ID),
 *  - internal-note metadata inference (BV): lastActivityAt + timeline,
 *  - status concurrency: stale-version 409, invalid transition, closed-state
 *    reply block, concurrent same-version race (exactly one winner),
 *  - failure injection: post-commit notification producer throwing never
 *    undoes the committed domain mutation,
 *  - mass-assignment + pagination + filter/sort injection at the schema
 *    boundary the routes actually use.
 */

const RUN = randomUUID();
const T0 = new Date("2026-04-01T00:00:00.000Z");

let instA: string;
let instB: string;
let userRequester: string;
let userPeer: string;
let userStaffA: string;
let userStaffB: string;
let requesterMembership: string;
let peerMembership: string;
let staffAMembership: string;
let staffBMembership: string;

const actorRequester: ActorContext = {
  institutionId: "",
  actorMembershipId: "",
  actorDisplayName: "P9 Requester",
  actorRoles: ["student"],
};
const actorStaffA: ActorContext = {
  institutionId: "",
  actorMembershipId: "",
  actorDisplayName: "P9 Staff A",
  actorRoles: ["support"],
};
const actorStaffB: ActorContext = {
  institutionId: "",
  actorMembershipId: "",
  actorDisplayName: "P9 Staff B",
  actorRoles: ["support"],
};

async function auditRows(institutionId: string, targetEntityId: string) {
  const db = getDb();
  return db
    .select({ action: audit_logs.action, entity: audit_logs.target_entity })
    .from(audit_logs)
    .where(
      and(
        eq(audit_logs.institution_id, institutionId),
        eq(audit_logs.target_entity_id, targetEntityId),
      ),
    );
}

async function messageCount(institutionId: string, caseId: string) {
  const db = getDb();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(support_case_messages)
    .where(
      and(
        eq(support_case_messages.institution_id, institutionId),
        eq(support_case_messages.case_id, caseId),
      ),
    );
  return row!.n;
}

beforeAll(async () => {
  const db = getDb();
  instA = randomUUID();
  instB = randomUUID();
  await db.insert(institutions).values([
    { id: instA, name: `P9 Support Adv A ${RUN.slice(0, 8)}`, slug: `p9-supp-a-${RUN.slice(0, 8)}` },
    { id: instB, name: `P9 Support Adv B ${RUN.slice(0, 8)}`, slug: `p9-supp-b-${RUN.slice(0, 8)}` },
  ]);

  userRequester = randomUUID();
  userPeer = randomUUID();
  userStaffA = randomUUID();
  userStaffB = randomUUID();
  await db.insert(application_users).values([
    { id: userRequester, email: `p9-s-req-${RUN}@test.example.com`, status: "active" },
    { id: userPeer, email: `p9-s-peer-${RUN}@test.example.com`, status: "active" },
    { id: userStaffA, email: `p9-s-staff-a-${RUN}@test.example.com`, status: "active" },
    { id: userStaffB, email: `p9-s-staff-b-${RUN}@test.example.com`, status: "active" },
  ]);

  requesterMembership = randomUUID();
  peerMembership = randomUUID();
  staffAMembership = randomUUID();
  staffBMembership = randomUUID();
  await db.insert(institution_memberships).values([
    { id: requesterMembership, institution_id: instA, user_id: userRequester, status: "active" },
    { id: peerMembership, institution_id: instA, user_id: userPeer, status: "active" },
    { id: staffAMembership, institution_id: instA, user_id: userStaffA, status: "active" },
    { id: staffBMembership, institution_id: instB, user_id: userStaffB, status: "active" },
  ]);
  const [supportRole] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.key, "admin"))
    .limit(1);
  if (!supportRole) throw new Error("base manager role is missing from the test database");
  await db.insert(membership_roles).values({
    membership_id: staffAMembership,
    role_id: supportRole.id,
  });

  Object.assign(actorRequester, {
    institutionId: instA,
    actorMembershipId: requesterMembership,
  });
  Object.assign(actorStaffA, {
    institutionId: instA,
    actorMembershipId: staffAMembership,
  });
  Object.assign(actorStaffB, {
    institutionId: instB,
    actorMembershipId: staffBMembership,
  });
});

afterAll(async () => {
  await closeDb();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// S1 — Live audit commit for every support action (D1 permanent regression
// lock). Before migration 0044, the stale audit_logs CHECK rejected every
// row below inside the domain transaction: all support mutations were dead
// on a live database. These tests execute the real transactional path.
// ---------------------------------------------------------------------------

describe("S1 support audit actions commit on the live database", () => {
  it("create / reply / internal_note / status_change each persist their audit row in-transaction", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 audit probe", message: "first" },
      actorRequester,
    );

    // create committed (case + first public message + status history)
    expect(created.id).toBeTruthy();
    expect(created.status).toBe("open");

    // requester reply
    await supportCaseService.addReply(
      instA,
      requesterMembership,
      created.id,
      { message: "adding detail" },
      actorRequester,
    );

    // staff internal note
    await supportStaffService.addInternalNote(
      instA,
      created.id,
      { note: "internal triage note" },
      actorStaffA,
    );

    // staff status action (open -> in_progress via start). Replies do NOT
    // bump the optimistic version — only status actions do.
    await supportStaffService.applyStatusAction(
      instA,
      created.id,
      "start",
      created.version,
      actorStaffA,
    );

    const rows = await auditRows(instA, created.id);
    const actions = rows.map((r) => r.action).sort();
    expect(actions).toEqual([
      "support_case.create",
      "support_case.internal_note",
      "support_case.reply",
      "support_case.status_change",
    ]);
    for (const row of rows) expect(row.entity).toBe("support_case");
  });

  it("a forged audit action is still rejected by the extended CHECK (fail-closed preserved)", async () => {
    const db = getDb();
    const failure = await db
      .insert(audit_logs)
      .values({
          institution_id: instA,
          actor_membership_id: staffAMembership,
          actor_display_name: "forged",
          actor_roles: ["support"],
          action: "support_case.forged_action",
          target_entity: "support_case",
          target_entity_id: randomUUID(),
          metadata: {},
      })
      .then(() => null, (error: unknown) => error);
    expect(getPostgresError(failure)).toMatchObject({
      code: "23514",
      constraint_name: "audit_logs_action_check",
    });
  });
});

// ---------------------------------------------------------------------------
// S2/S3 — Mass assignment + pagination + filter/sort injection at the exact
// schema boundary the routes use. Every request schema is .strict(): unknown
// keys are REJECTED (not stripped), so a forged authority field can never be
// silently accepted.
// ---------------------------------------------------------------------------

describe("S2 support mass-assignment rejection", () => {
  it("create rejects every server-owned / forged authority field", () => {
    const forged = {
      subject: "legit",
      message: "legit",
      requesterId: randomUUID(),
      requesterMembershipId: randomUUID(),
      tenantId: randomUUID(),
      institutionId: randomUUID(),
      status: "resolved",
      caseNumber: "SC-999999",
      priority: "urgent",
      category: "billing",
      assignee: randomUUID(),
      assigneeMembershipId: randomUUID(),
      resolvedAt: T0.toISOString(),
      closedAt: T0.toISOString(),
      version: 7,
      internalNote: "smuggled",
      lastActivityAt: T0.toISOString(),
      createdAt: T0.toISOString(),
    };
    expect(() => createSupportCaseRequestSchema.parse(forged)).toThrow();
  });

  it("reply cannot smuggle authorship, internal visibility, or tenant", () => {
    const forged = {
      message: "hello",
      authorId: randomUUID(),
      authorMembershipId: randomUUID(),
      isAdmin: true,
      visibility: "internal",
      staffOnly: true,
      tenantId: randomUUID(),
      createdAt: T0.toISOString(),
    };
    expect(() => addSupportReplyRequestSchema.parse(forged)).toThrow();
  });

  it("internal note cannot smuggle visibility/public escape fields", () => {
    expect(() =>
      addSupportInternalNoteRequestSchema.parse({
        note: "n",
        visibility: "public",
        authorMembershipId: randomUUID(),
      }),
    ).toThrow();
  });

  it("status action accepts only action + expectedVersion (no status/assignee/priority override)", () => {
    expect(() =>
      supportStatusActionRequestSchema.parse({
        action: "resolve",
        expectedVersion: 2,
        status: "closed",
        priority: "urgent",
        assignee: randomUUID(),
        resolvedAt: T0.toISOString(),
      }),
    ).toThrow();
    expect(() =>
      supportStatusActionRequestSchema.parse({ action: "resolve", expectedVersion: 0 }),
    ).toThrow();
    expect(() =>
      supportStatusActionRequestSchema.parse({ action: "delete", expectedVersion: 1 }),
    ).toThrow();
    // control: the legit payload parses
    expect(
      supportStatusActionRequestSchema.parse({ action: "resolve", expectedVersion: 2 }),
    ).toEqual({ action: "resolve", expectedVersion: 2 });
  });
});

describe("S3 pagination + filter/sort injection", () => {
  it("list queries reject out-of-bounds pagination", () => {
    expect(() => listOwnSupportCasesQuerySchema.parse({ limit: 0 })).toThrow();
    expect(() => listOwnSupportCasesQuerySchema.parse({ limit: -1 })).toThrow();
    expect(() => listOwnSupportCasesQuerySchema.parse({ limit: 1e9 })).toThrow();
    expect(() => listOwnSupportCasesQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() => listOwnSupportCasesQuerySchema.parse({ limit: 20, offset: -1 })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ limit: "abc" })).toThrow();
  });

  it("sort/filter fields are allowlisted enums — SQL fragments and unknown keys rejected", () => {
    expect(() =>
      listSupportCasesQuerySchema.parse({ sortBy: "last_activity_at); DROP TABLE support_cases;--" }),
    ).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ sortOrder: "ascending" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ status: "deleted" })).toThrow();
    expect(() => listSupportCasesQuerySchema.parse({ q: "x".repeat(101) })).toThrow();
    expect(() =>
      listSupportCasesQuerySchema.parse({ limit: 20, institutionId: randomUUID() }),
    ).toThrow();
    expect(() =>
      listSupportCasesQuerySchema.parse({ limit: 20, requesterMembershipId: randomUUID() }),
    ).toThrow();
    // SQL metacharacters in the search term are data, not syntax (bounded +
    // parameterized by the repository) — accepted by the schema on purpose.
    const parsed = listSupportCasesQuerySchema.parse({ limit: 20, q: "'; DROP --" });
    expect(parsed.q).toBe("'; DROP --");
  });
});

// ---------------------------------------------------------------------------
// S4 — Same-tenant peer IDOR + anti-enumeration parity.
// ---------------------------------------------------------------------------

describe("S4 same-tenant peer isolation", () => {
  it("a same-tenant peer cannot read, reply to, or timeline another student's case", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 peer isolation", message: "private report" },
      actorRequester,
    );

    await expect(
      supportCaseService.getOwnDetail(instA, peerMembership, created.id),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    await expect(
      supportCaseService.getTimeline(instA, peerMembership, created.id, 50, 0),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    await expect(
      supportCaseService.addReply(
        instA,
        peerMembership,
        created.id,
        { message: "snooping" },
        { ...actorRequester, actorMembershipId: peerMembership },
      ),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);

    // the peer's own list never contains the victim's case
    const peerList = await supportCaseService.listOwn(instA, peerMembership, {
      limit: 100,
      offset: 0,
    });
    expect(peerList.items.some((c) => c.id === created.id)).toBe(false);
  });

  it("peer not-found and missing not-found are indistinguishable (no existence oracle)", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 oracle parity", message: "x" },
      actorRequester,
    );
    let peerError: unknown;
    let missingError: unknown;
    try {
      await supportCaseService.getOwnDetail(instA, peerMembership, created.id);
    } catch (e) {
      peerError = e;
    }
    try {
      await supportCaseService.getOwnDetail(instA, peerMembership, randomUUID());
    } catch (e) {
      missingError = e;
    }
    expect(peerError).toBeInstanceOf(SupportCaseNotFoundError);
    expect(missingError).toBeInstanceOf(SupportCaseNotFoundError);
    expect((peerError as Error).message).toBe((missingError as Error).message);
  });

  it("a requester-author cannot reply to a case they do not own even via the shared append path", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 forged authorship", message: "x" },
      actorRequester,
    );
    await expect(
      appendPublicReply({
        institutionId: instA,
        caseId: created.id,
        requesterMembershipId: requesterMembership,
        authorMembershipId: peerMembership, // forged author
        authorKind: "requester",
        input: { message: "forged" },
        actor: { ...actorRequester, actorMembershipId: peerMembership },
      }),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    expect(await messageCount(instA, created.id)).toBe(1); // only the description
  });
});

// ---------------------------------------------------------------------------
// S5 — Cross-tenant staff isolation. Tenant-B support staff is fully
// authorized INSIDE tenant B; tenant A's data must be invisible through
// every staff surface.
// ---------------------------------------------------------------------------

describe("S5 cross-tenant support staff isolation", () => {
  it("tenant-B staff cannot reach tenant-A cases via queue, search, case number, direct ID, or mutations", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 cross tenant confidential", message: "secret" },
      actorRequester,
    );

    // queue: zero tenant-A rows under tenant-B scope
    const queue = await supportStaffService.listCases(
      instB,
      listSupportCasesQuerySchema.parse({ limit: 100 }),
    );
    expect(queue.items.some((c) => c.id === created.id)).toBe(false);

    // search by a term unique to the tenant-A subject
    const search = await supportStaffService.listCases(
      instB,
      listSupportCasesQuerySchema.parse({ limit: 100, q: "confidential" }),
    );
    expect(search.items).toHaveLength(0);

    // case-number lookup does not resolve across tenants (anti-enumeration)
    const byNumber = await supportStaffService.listCases(
      instB,
      listSupportCasesQuerySchema.parse({ limit: 100, caseNumber: created.caseNumber }),
    );
    expect(byNumber.items).toHaveLength(0);

    // direct ID reads/mutations under the wrong tenant scope
    await expect(supportStaffService.getCaseDetail(instB, created.id)).rejects.toBeInstanceOf(
      SupportCaseNotFoundError,
    );
    await expect(
      supportStaffService.addInternalNote(instB, created.id, { note: "x" }, actorStaffB),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    await expect(
      supportStaffService.applyStatusAction(instB, created.id, "start", 1, actorStaffB),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);
    await expect(
      appendPublicReply({
        institutionId: instB,
        caseId: created.id,
        requesterMembershipId: requesterMembership,
        authorMembershipId: staffBMembership,
        authorKind: "support",
        input: { message: "cross" },
        actor: actorStaffB,
      }),
    ).rejects.toBeInstanceOf(SupportCaseNotFoundError);

    // zero mutations landed
    const rows = await auditRows(instA, created.id);
    expect(rows.map((r) => r.action)).toEqual(["support_case.create"]);
  });
});

// ---------------------------------------------------------------------------
// S6 — Internal-note metadata inference (BV). The requester-visible
// projection must be bit-for-bit insensitive to internal staff activity:
// lastActivityAt unchanged, timeline free of internal events, public
// message list unchanged — while the staff projection sees the note.
// ---------------------------------------------------------------------------

describe("S6 internal-note metadata inference", () => {
  it("an internal note leaves the requester projection entirely unchanged", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 inference", message: "public body" },
      actorRequester,
    );
    // one staff public reply so the case has visible staff activity
    await appendPublicReply({
      institutionId: instA,
      caseId: created.id,
      requesterMembershipId: actorRequester.actorMembershipId,
      authorMembershipId: staffAMembership,
      authorKind: "support",
      input: { message: "public staff reply" },
      actor: actorStaffA,
    });

    const before = await supportCaseService.getOwnDetail(
      instA,
      requesterMembership,
      created.id,
    );
    const beforeTimeline = await supportCaseService.getTimeline(
      instA,
      requesterMembership,
      created.id,
      50,
      0,
    );

    await supportStaffService.addInternalNote(
      instA,
      created.id,
      { note: "INTERNAL-SECRET-P9: settlement offer 50" },
      actorStaffA,
    );

    const after = await supportCaseService.getOwnDetail(
      instA,
      requesterMembership,
      created.id,
    );
    const afterTimeline = await supportCaseService.getTimeline(
      instA,
      requesterMembership,
      created.id,
      50,
      0,
    );

    // no metadata channel reveals the internal note
    expect(after.lastActivityAt).toBe(before.lastActivityAt);
    expect(after.messages).toHaveLength(before.messages.length);
    expect(JSON.stringify(after)).not.toContain("INTERNAL-SECRET-P9");
    expect(JSON.stringify(afterTimeline)).not.toContain("INTERNAL-SECRET-P9");
    expect(afterTimeline.items).toHaveLength(beforeTimeline.items.length);

    // the requester's list projection stays insensitive too
    const list = await supportCaseService.listOwn(instA, requesterMembership, {
      limit: 100,
      offset: 0,
    });
    const item = list.items.find((c) => c.id === created.id);
    expect(item?.lastActivityAt).toBe(before.lastActivityAt);

    // staff projection DOES see the note (privacy is requester-scoped only)
    const staffTimeline = await supportStaffService.getTimeline(instA, created.id, 100, 0);
    expect(JSON.stringify(staffTimeline)).toContain("INTERNAL-SECRET-P9");
  });
});

// ---------------------------------------------------------------------------
// S7-S9 — Status concurrency + state machine.
// ---------------------------------------------------------------------------

describe("S7/S8/S9 status concurrency and state machine", () => {
  it("concurrent same-version status actions: exactly one winner, one history row, no lost update", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 status race", message: "x" },
      actorRequester,
    );
    const fresh = await supportStaffService.getCaseDetail(instA, created.id);
    const v = fresh.version;

    const results = await Promise.allSettled([
      supportStaffService.applyStatusAction(instA, created.id, "start", v, actorStaffA),
      supportStaffService.applyStatusAction(instA, created.id, "start", v, actorStaffA),
    ]);
    const winners = results.filter((r) => r.status === "fulfilled");
    const losers = results.filter((r) => r.status === "rejected");
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect((losers[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      SupportStaleVersionError,
    );

    const db = getDb();
    const history = await db
      .select()
      .from(support_case_status_history)
      .where(
        and(
          eq(support_case_status_history.institution_id, instA),
          eq(support_case_status_history.case_id, created.id),
          eq(support_case_status_history.from_status, "open"),
        ),
      );
    expect(history).toHaveLength(1); // no duplicate transition event

    const final = await supportStaffService.getCaseDetail(instA, created.id);
    expect(final.status).toBe("in_progress");
    expect(final.version).toBe(v + 1);
  });

  it("stale expectedVersion is rejected with 409 semantics (SupportStaleVersionError)", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 stale write", message: "x" },
      actorRequester,
    );
    await supportStaffService.applyStatusAction(instA, created.id, "start", created.version, actorStaffA);
    await expect(
      supportStaffService.applyStatusAction(instA, created.id, "resolve", created.version, actorStaffA),
    ).rejects.toBeInstanceOf(SupportStaleVersionError);
  });

  it("invalid transitions and closed-state replies are blocked without partial writes", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 transitions", message: "x" },
      actorRequester,
    );
    // open -> close is not a legal direct transition
    await expect(
      supportStaffService.applyStatusAction(instA, created.id, "close", created.version, actorStaffA),
    ).rejects.toBeInstanceOf(SupportInvalidTransitionError);

    // legal path to closed: start -> resolve -> close
    const v1 = await supportStaffService.applyStatusAction(instA, created.id, "start", created.version, actorStaffA);
    const v2 = await supportStaffService.applyStatusAction(instA, created.id, "resolve", v1.version, actorStaffA);
    await supportStaffService.applyStatusAction(instA, created.id, "close", v2.version, actorStaffA);

    const before = await messageCount(instA, created.id);
    await expect(
      supportCaseService.addReply(
        instA,
        requesterMembership,
        created.id,
        { message: "after close" },
        actorRequester,
      ),
    ).rejects.toBeInstanceOf(SupportCaseClosedError);
    await expect(
      appendPublicReply({
        institutionId: instA,
        caseId: created.id,
        requesterMembershipId: actorRequester.actorMembershipId,
        authorMembershipId: staffAMembership,
        authorKind: "support",
        input: { message: "after close staff" },
        actor: actorStaffA,
      }),
    ).rejects.toBeInstanceOf(SupportCaseClosedError);
    expect(await messageCount(instA, created.id)).toBe(before); // no ghost rows
  });
});

// ---------------------------------------------------------------------------
// S10 — Failure injection: post-commit realtime/delivery orchestration throwing
// must never undo or hide the committed domain mutation.
// ---------------------------------------------------------------------------

describe("S10 notification failure never undoes the domain mutation", () => {
  it("create still commits and reads back when notification side effects throw", async () => {
    const effectsSpy = vi
      .spyOn(notificationService, "runNotificationPostCommitEffect")
      .mockImplementationOnce(() => {
        throw new Error("realtime provider exploded");
      });

    const created = await supportCaseService.create(
      instA,
      { subject: "P9 notification failure", message: "x" },
      actorRequester,
    );
    expect(effectsSpy).toHaveBeenCalledOnce();
    const detail = await supportCaseService.getOwnDetail(
      instA,
      requesterMembership,
      created.id,
    );
    expect(detail.subject).toBe("P9 notification failure");
    const rows = await auditRows(instA, created.id);
    expect(rows.map((r) => r.action)).toEqual(["support_case.create"]);
    effectsSpy.mockRestore();
  });

  it("reply still commits when notification side effects throw", async () => {
    const created = await supportCaseService.create(
      instA,
      { subject: "P9 reply failure", message: "x" },
      actorRequester,
    );
    const effectsSpy = vi.spyOn(notificationService, "runNotificationPostCommitEffect").mockImplementationOnce(() => {
      throw new Error("realtime provider exploded");
    });
    await supportCaseService.addReply(
      instA,
      requesterMembership,
      created.id,
      { message: "survives" },
      actorRequester,
    );
    const detail = await supportCaseService.getOwnDetail(
      instA,
      requesterMembership,
      created.id,
    );
    expect(detail.messages).toHaveLength(2);
    expect(detail.messages[1]?.body).toBe("survives");
    effectsSpy.mockRestore();
  });

  it("canonical notification failure rolls back the support mutation and audit row", async () => {
    const db = getDb();
    const before = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(support_cases)
      .where(eq(support_cases.institution_id, instA));
    const auditBefore = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, instA),
          eq(audit_logs.action, "support_case.create"),
        ),
      );
    const spy = vi
      .spyOn(await import("../notification/notification.repository.js"), "insertRecipients")
      .mockRejectedValueOnce(new Error("recipient insert failed"));

    await expect(
      supportCaseService.create(
        instA,
        { subject: "P9 atomic notification failure", message: "atomic body" },
        actorRequester,
      ),
    ).rejects.toThrow("recipient insert failed");

    const after = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(support_cases)
      .where(eq(support_cases.institution_id, instA));
    expect(after[0]!.count).toBe(before[0]!.count);
    const audit = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, instA),
          eq(audit_logs.action, "support_case.create"),
        ),
      );
    expect(audit[0]!.count).toBe(auditBefore[0]!.count);
    spy.mockRestore();
  });
});
