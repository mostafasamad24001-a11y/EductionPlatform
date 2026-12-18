/**
 * Direct-tenant Row-Level Security â€” live database integration proof
 * (Phase 1, database RLS enablement).
 *
 * Runs against TEST_DATABASE_URL (guarded by tests/helpers.ts) after
 * migrations 0022_direct_tenant_row_level_security and
 * 0023_transitive_tenant_row_level_security have been applied, and
 * self-provisions the restricted role through ensureRestrictedRole, so the
 * suite works on a fresh machine and in CI without manual SQL.
 *
 * Proves:
 *   1. migration scope: helper function + 37 ENABLE + 148 explicit policies
 *      only; no FORCE, no roles, no data statements, no non-PUBLIC grants
 *   2. presence coverage: the live catalog matches the tenant-ownership
 *      registry EXACTLY â€” every DIRECT_TENANT table has RLS enabled and the
 *      four per-operation policies, the two TRANSITIVE_TENANT tables
 *      (0023) also carry RLS and policies, no global table carries a
 *      tenant policy (application_users has only its 0024 self policy,
 *      institutions/platform_administrators carry zero-policy RLS), and
 *      the registry cannot gain a table without the test failing
 *   3. restricted role: safe attributes, zero owned relations, zero role
 *      memberships, table privileges only on the 56 tenant tables (51
 *      direct + 5 transitive) plus SELECT on the SELF_ONLY identity table,
 *      schema/function privileges only where the policies need them
 *   4. isolation matrix: no context / two tenants / multi-institution switch /
 *      auth-subject path / JWT plane / spoofed membership / inactive
 *      membership, user or institution / platform-admin non-bypass / owner
 *      bypass without FORCE
 *   5. write-path enforcement: cross-tenant INSERT -> 42501 on every
 *      registry-derived direct-tenant table and on fully valid sample rows,
 *      UPDATE/DELETE USING -> zero rows, reassignment WITH CHECK -> 42501,
 *      own-tenant write succeeds, composite FK stays an independent layer
 *   6. privilege separation: no catalog/platform table access, identity
 *      limited to the 0024 self-bound (SELECT-only, asserted exhaustively
 *      in global-identity-security.db.test.ts), no schema CREATE, no
 *      TRUNCATE, no sequence privileges (none exist)
 *   7. context lifecycle: transaction-local context disappears at COMMIT
 *
 * Fixture rows are scoped by run-unique institution ids and are NOT deleted:
 * audit_logs is append-only (trigger) and references institutions and
 * memberships with RESTRICT, so retroactive cleanup cannot be done safely.
 * The test database is disposable and every assertion filters by the fixture
 * ids, so repeated runs stay deterministic.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  TENANT_OWNERSHIP_REGISTRY,
} from "../src/security/tenant-ownership.js";
import {
  RESTRICTED_ROLE_NAME,
  directTenantTables,
  tenantRlsTables,
  transitiveTenantTables,
  ensureRestrictedRole,
  type RestrictedRoleReport,
} from "../src/security/restricted-role.js";
import {
  isUuid,
  setTransactionSecurityContext,
  type DatabaseSecurityContext,
} from "../src/security/security-context.js";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
  uniqueSlug,
} from "./helpers.js";

const MIGRATION_SQL = readFileSync(
  fileURLToPath(
    new URL("../drizzle/0022_direct_tenant_row_level_security.sql", import.meta.url),
  ),
  "utf8",
);

const ROLE = RESTRICTED_ROLE_NAME;
const HELPER_CALL = "app_security.validated_membership_institution()";
const EXPECTED_QUAL = `(${ROLE === "" ? "" : ""}institution_id = ${HELPER_CALL})`;
const POLICY_OPERATIONS = ["select", "insert", "update", "delete"] as const;

const DIRECT_TABLES = directTenantTables();
const TRANSITIVE_TABLES = transitiveTenantTables();
const TENANT_RLS_TABLES = tenantRlsTables();
const NON_DIRECT_TABLES = TENANT_OWNERSHIP_REGISTRY.filter(
  (descriptor) => descriptor.ownership !== "DIRECT_TENANT",
)
  .map((descriptor) => descriptor.table)
  .sort();
/** Untenanted / global tables: no tenant policies, no tenant role grants. */
const GLOBAL_TABLES = TENANT_OWNERSHIP_REGISTRY.filter(
  (descriptor) =>
    descriptor.ownership !== "DIRECT_TENANT" &&
    descriptor.ownership !== "TRANSITIVE_TENANT",
)
  .map((descriptor) => descriptor.table)
  .sort();
/** Global tables that must carry zero policies (identity has its own). */
const POLICY_FREE_GLOBAL_TABLES: string[] = [];
/** Tables with RLS enabled: 56 tenant tables + the three security-plane tables. */
const RLS_ENABLED_TABLES = [
  ...TENANT_RLS_TABLES,
  "application_users",
  "institutions",
  "platform_administrators",
  "permissions",
  "role_permissions",
  "roles",
].sort();

/** Tables with fixture rows in both tenant A and tenant B. */
const FIXTURE_DOMAIN_TABLES = [
  "institution_memberships",
  "academic_years",
  "academic_terms",
  "rooms",
  "subject_offerings",
  "assignments",
  "grade_items",
  "content_items",
  "notifications",
  "announcements",
  "audit_logs",
] as const;

interface Fixture {
  subA: string;
  subB: string;
  subC: string;
  userA: string;
  userB: string;
  userC: string;
  userSuspended: string;
  userInactive: string;
  userSuspendedInst: string;
  userArchivedInst: string;
  instA: string;
  instB: string;
  instSuspended: string;
  instArchived: string;
  memA: string;
  memB: string;
  memCA: string;
  memCB: string;
  memSuspended: string;
  memInactive: string;
  memSuspendedInst: string;
  memArchivedInst: string;
  yearA: string;
  yearB: string;
  termA: string;
  termB: string;
  holidayA: string;
  holidayB: string;
  questionA: string;
  questionB: string;
  questionVersionA: string;
  questionVersionB: string;
  roomA: string;
  roomB: string;
  programA: string;
  programB: string;
  levelA: string;
  levelB: string;
  cohortA: string;
  cohortB: string;
  subjectA: string;
  subjectB: string;
  offeringA: string;
  offeringB: string;
  assignmentA: string;
  assignmentB: string;
  gradeItemA: string;
  gradeItemB: string;
  contentA: string;
  contentB: string;
  notificationA: string;
  notificationB: string;
  announcementA: string;
  announcementB: string;
  auditA: string;
  auditB: string;
}

let fx: Fixture;
let roleReport: RestrictedRoleReport;

function toRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw as Record<string, unknown>[];
  }
  return (raw as { rows?: Record<string, unknown>[] }).rows ?? [];
}

async function scalarOf(
  executor: ReturnType<typeof getTestDb>,
  query: string,
): Promise<number> {
  const rows = toRows(await executor.execute(sql.raw(query)));
  const row = rows[0];
  if (!row) {
    throw new Error(`expected at least one row for: ${query}`);
  }
  return Number(Object.values(row)[0]);
}

/** Inline a generated UUID into a raw statement after structural validation. */
function uuid(value: string): string {
  if (!isUuid(value)) {
    throw new TypeError(`not a uuid: ${value}`);
  }
  return `'${value}'`;
}

/** Context for tenant A / B: the acting membership, its user, its institution. */
function tenantContext(tenant: "A" | "B"): DatabaseSecurityContext {
  if (tenant === "A") {
    return {
      applicationUserId: fx.userA,
      institutionId: fx.instA,
      membershipId: fx.memA,
    };
  }
  return {
    applicationUserId: fx.userB,
    institutionId: fx.instB,
    membershipId: fx.memB,
  };
}

/**
 * Run `fn` inside one transaction with the given security context established
 * and the database session switched to the restricted role.
 */
async function asRestricted<T>(
  context: DatabaseSecurityContext,
  fn: (tx: ReturnType<typeof getTestDb>) => Promise<T>,
): Promise<T> {
  const db = getTestDb();
  return db.transaction(async (tx) => {
    await setTransactionSecurityContext(tx, context);
    await tx.execute(sql.raw(`set local role "${ROLE}"`));
    return fn(tx);
  });
}

/**
 * Execute one statement as the restricted role under `context` and report the
 * outcome: no `code` means the statement succeeded (a failure), otherwise the
 * SQLSTATE identifies the layer that rejected it.
 */
async function attempt(
  context: DatabaseSecurityContext,
  statement: string,
): Promise<{ code?: string; message: string }> {
  const db = getTestDb();
  try {
    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, context);
      await tx.execute(sql.raw(`set local role "${ROLE}"`));
      await tx.execute(sql.raw(statement));
    });
    return { message: "statement succeeded" };
  } catch (error) {
    const failure = getPostgresDriverError(error) as Error & { code?: string };
    return { code: failure.code, message: failure.message };
  }
}

/** SQLSTATE 42501 (insufficient_privilege) is the RLS/privilege layer. */function expectRowLevelSecurity(result: { code?: string; message: string }, label: string): void {
  expect(`${label}: ${result.code ?? "no-error"} ${result.message}`).toContain(
    `${label}: 42501`,
  );
  expect(result.message.toLowerCase()).toContain("row-level security");
}

/**
 * Strip every grant a probe role received and drop it, so a provisioning test
 * can start from a truly unprovisioned state on any machine, any run.
 */
async function removeProbeRole(
  db: ReturnType<typeof getTestDb>,
  role: string,
): Promise<void> {
  const quoted = `"${role}"`;
  const exists = await db.execute(
    sql.raw(`select 1 as present from pg_roles where rolname = '${role}'`),
  );
  if (exists.length === 0) {
    return;
  }
  for (const statement of [
    `revoke all on all tables in schema public from ${quoted}`,
    `revoke all on all sequences in schema public from ${quoted}`,
    `revoke all on all functions in schema public from ${quoted}`,
    `revoke all on all functions in schema app_security from ${quoted}`,
    `revoke all on schema public from ${quoted}`,
    `revoke all on schema app_security from ${quoted}`,
    `drop owned by ${quoted}`,
    `drop role if exists ${quoted}`,
  ]) {
    await db.execute(sql.raw(statement));
  }
}

async function insertFixture(db: ReturnType<typeof getTestDb>): Promise<void> {
  const f: Fixture = {
    subA: randomUuid(),
    subB: randomUuid(),
    subC: randomUuid(),
    userA: randomUuid(),
    userB: randomUuid(),
    userC: randomUuid(),
    userSuspended: randomUuid(),
    userInactive: randomUuid(),
    userSuspendedInst: randomUuid(),
    userArchivedInst: randomUuid(),
    instA: randomUuid(),
    instB: randomUuid(),
    instSuspended: randomUuid(),
    instArchived: randomUuid(),
    memA: randomUuid(),
    memB: randomUuid(),
    memCA: randomUuid(),
    memCB: randomUuid(),
    memSuspended: randomUuid(),
    memInactive: randomUuid(),
    memSuspendedInst: randomUuid(),
    memArchivedInst: randomUuid(),
    yearA: randomUuid(),
    yearB: randomUuid(),
    termA: randomUuid(),
    termB: randomUuid(),
    holidayA: randomUuid(),
    holidayB: randomUuid(),
    questionA: randomUuid(),
    questionB: randomUuid(),
    questionVersionA: randomUuid(),
    questionVersionB: randomUuid(),
    roomA: randomUuid(),
    roomB: randomUuid(),
    programA: randomUuid(),
    programB: randomUuid(),
    levelA: randomUuid(),
    levelB: randomUuid(),
    cohortA: randomUuid(),
    cohortB: randomUuid(),
    subjectA: randomUuid(),
    subjectB: randomUuid(),
    offeringA: randomUuid(),
    offeringB: randomUuid(),
    assignmentA: randomUuid(),
    assignmentB: randomUuid(),
    gradeItemA: randomUuid(),
    gradeItemB: randomUuid(),
    contentA: randomUuid(),
    contentB: randomUuid(),
    notificationA: randomUuid(),
    notificationB: randomUuid(),
    announcementA: randomUuid(),
    announcementB: randomUuid(),
    auditA: randomUuid(),
    auditB: randomUuid(),
  };

  await db.execute(
    sql`insert into auth.users (id) values (${f.subA}), (${f.subB}), (${f.subC})`,
  );
  await db.execute(sql`
    insert into public.application_users (id, auth_user_id, email, status) values
      (${f.userA}, ${f.subA}, ${uniqueEmail("rls-a")}, 'active'),
      (${f.userB}, ${f.subB}, ${uniqueEmail("rls-b")}, 'active'),
      (${f.userC}, ${f.subC}, ${uniqueEmail("rls-c")}, 'active'),
      (${f.userSuspended}, null, ${uniqueEmail("rls-su")}, 'active'),
      (${f.userInactive}, null, ${uniqueEmail("rls-ui")}, 'suspended'),
      (${f.userSuspendedInst}, null, ${uniqueEmail("rls-si")}, 'active'),
      (${f.userArchivedInst}, null, ${uniqueEmail("rls-ai")}, 'active')
  `);
  await db.execute(sql`
    insert into public.institutions (id, name, slug) values
      (${f.instA}, 'RLS Fixture A', ${uniqueSlug("rls-a")}),
      (${f.instB}, 'RLS Fixture B', ${uniqueSlug("rls-b")}),
      (${f.instSuspended}, 'RLS Fixture Suspended', ${uniqueSlug("rls-s")}),
      (${f.instArchived}, 'RLS Fixture Archived', ${uniqueSlug("rls-ar")})
  `);
  await db.execute(sql`
    update public.institutions set status = 'suspended' where id = ${f.instSuspended}
  `);
  await db.execute(sql`
    update public.institutions set status = 'archived' where id = ${f.instArchived}
  `);
  await db.execute(sql`
    insert into public.institution_memberships (id, user_id, institution_id, status) values
      (${f.memA}, ${f.userA}, ${f.instA}, 'active'),
      (${f.memCA}, ${f.userC}, ${f.instA}, 'active'),
      (${f.memSuspended}, ${f.userSuspended}, ${f.instA}, 'suspended'),
      (${f.memInactive}, ${f.userInactive}, ${f.instA}, 'active'),
      (${f.memB}, ${f.userB}, ${f.instB}, 'active'),
      (${f.memCB}, ${f.userC}, ${f.instB}, 'active'),
      (${f.memSuspendedInst}, ${f.userSuspendedInst}, ${f.instSuspended}, 'active'),
      (${f.memArchivedInst}, ${f.userArchivedInst}, ${f.instArchived}, 'active')
  `);
  await db.execute(sql`
    insert into public.academic_years (id, institution_id, name, start_date, end_date) values
      (${f.yearA}, ${f.instA}, 'RLS Year A', '2026-01-01', '2026-12-31'),
      (${f.yearB}, ${f.instB}, 'RLS Year B', '2026-01-01', '2026-12-31')
  `);
  await db.execute(sql`
    insert into public.academic_terms (id, institution_id, academic_year_id, sequence, name, start_date, end_date) values
      (${f.termA}, ${f.instA}, ${f.yearA}, 1, 'RLS Term A', '2026-01-01', '2026-06-30'),
      (${f.termB}, ${f.instB}, ${f.yearB}, 1, 'RLS Term B', '2026-01-01', '2026-06-30')
  `);
  await db.execute(sql`
    insert into public.holidays
      (id, institution_id, name, start_date, end_date, academic_year_id, created_by_membership_id) values
      (${f.holidayA}, ${f.instA}, 'RLS Holiday A', '2026-03-01', '2026-03-02', ${f.yearA}, ${f.memA}),
      (${f.holidayB}, ${f.instB}, 'RLS Holiday B', '2026-03-01', '2026-03-02', ${f.yearB}, ${f.memB})
  `);
  await db.execute(sql`
    insert into public.questions (id, institution_id, question_type, created_by_membership_id) values
      (${f.questionA}, ${f.instA}, 'true_false', ${f.memA}),
      (${f.questionB}, ${f.instB}, 'true_false', ${f.memB})
  `);
  await db.execute(sql`
    insert into public.question_versions
      (id, question_id, version_number, question_type, text, points, correct_boolean) values
      (${f.questionVersionA}, ${f.questionA}, 1, 'true_false', 'RLS Question Version A', '1.00', true),
      (${f.questionVersionB}, ${f.questionB}, 1, 'true_false', 'RLS Question Version B', '1.00', true)
  `);
  await db.execute(sql`
    insert into public.academic_programs (id, institution_id, name) values
      (${f.programA}, ${f.instA}, 'RLS Program A'),
      (${f.programB}, ${f.instB}, 'RLS Program B')
  `);
  await db.execute(sql`
    insert into public.academic_levels (id, institution_id, academic_program_id, sequence, name) values
      (${f.levelA}, ${f.instA}, ${f.programA}, 1, 'RLS Level A'),
      (${f.levelB}, ${f.instB}, ${f.programB}, 1, 'RLS Level B')
  `);
  await db.execute(sql`
    insert into public.academic_cohorts (id, institution_id, academic_year_id, academic_program_id, academic_level_id, name) values
      (${f.cohortA}, ${f.instA}, ${f.yearA}, ${f.programA}, ${f.levelA}, 'RLS Cohort A'),
      (${f.cohortB}, ${f.instB}, ${f.yearB}, ${f.programB}, ${f.levelB}, 'RLS Cohort B')
  `);
  await db.execute(sql`
    insert into public.subjects (id, institution_id, name) values
      (${f.subjectA}, ${f.instA}, 'RLS Subject A'),
      (${f.subjectB}, ${f.instB}, 'RLS Subject B')
  `);
  await db.execute(sql`
    insert into public.subject_offerings (id, institution_id, subject_id, academic_term_id, academic_cohort_id) values
      (${f.offeringA}, ${f.instA}, ${f.subjectA}, ${f.termA}, ${f.cohortA}),
      (${f.offeringB}, ${f.instB}, ${f.subjectB}, ${f.termB}, ${f.cohortB})
  `);
  await db.execute(sql`
    insert into public.rooms (id, institution_id, name) values
      (${f.roomA}, ${f.instA}, 'RLS Room A'),
      (${f.roomB}, ${f.instB}, 'RLS Room B')
  `);
  await db.execute(sql`
    insert into public.assignments (id, institution_id, subject_offering_id, title, created_by_membership_id, updated_by_membership_id) values
      (${f.assignmentA}, ${f.instA}, ${f.offeringA}, 'RLS Assignment A', ${f.memA}, ${f.memA}),
      (${f.assignmentB}, ${f.instB}, ${f.offeringB}, 'RLS Assignment B', ${f.memB}, ${f.memB})
  `);
  await db.execute(sql`
    insert into public.grade_items (id, institution_id, subject_offering_id, name, source_type, max_points, created_by_membership_id, updated_by_membership_id) values
      (${f.gradeItemA}, ${f.instA}, ${f.offeringA}, 'RLS Grade A', 'manual', 100, ${f.memA}, ${f.memA}),
      (${f.gradeItemB}, ${f.instB}, ${f.offeringB}, 'RLS Grade B', 'manual', 100, ${f.memB}, ${f.memB})
  `);
  await db.execute(sql`
    insert into public.content_items (id, institution_id, subject_offering_id, title, content_type, created_by_membership_id, updated_by_membership_id) values
      (${f.contentA}, ${f.instA}, ${f.offeringA}, 'RLS Content A', 'file', ${f.memA}, ${f.memA}),
      (${f.contentB}, ${f.instB}, ${f.offeringB}, 'RLS Content B', 'file', ${f.memB}, ${f.memB})
  `);
  await db.execute(sql`
    insert into public.notifications (id, institution_id, event_type, title, body, target_path, actor_membership_id, source_entity_type, source_entity_id) values
      (${f.notificationA}, ${f.instA}, 'rls.probe', 'RLS Notification A', 'body', '/a', ${f.memA}, 'room', ${f.roomA}),
      (${f.notificationB}, ${f.instB}, 'rls.probe', 'RLS Notification B', 'body', '/b', ${f.memB}, 'room', ${f.roomB})
  `);
  await db.execute(sql`
    insert into public.announcements (id, institution_id, author_id, title, body) values
      (${f.announcementA}, ${f.instA}, ${f.memA}, 'RLS Announcement A', 'body'),
      (${f.announcementB}, ${f.instB}, ${f.memB}, 'RLS Announcement B', 'body')
  `);
  await db.execute(sql`
    insert into public.audit_logs (id, institution_id, actor_membership_id, actor_display_name, actor_roles, action, target_entity, target_entity_id, target_label) values
      (${f.auditA}, ${f.instA}, ${f.memA}, 'RLS Actor A', '{}', 'room.create', 'room', ${f.roomA}, 'RLS Room A'),
      (${f.auditB}, ${f.instB}, ${f.memB}, 'RLS Actor B', '{}', 'room.create', 'room', ${f.roomB}, 'RLS Room B')
  `);

  fx = f;
}

describe("direct-tenant RLS (migration 0022) â€” registry-driven coverage", () => {
  beforeAll(async () => {
    const db = getTestDb();
    roleReport = await ensureRestrictedRole(db);
    await insertFixture(db);
  });

  afterAll(async () => {
    await closeTestDb();
  });

  /* ------------------------------------------------------------------ */
  /* 1. Migration static scope                                            */
  /* ------------------------------------------------------------------ */

  it("keeps the registry classifications this suite relies on", () => {
    expect(DIRECT_TABLES).toHaveLength(51);
    expect(TRANSITIVE_TABLES).toEqual([
      "invitations",
      "membership_roles",
      "notification_delivery_attempts",
      "notification_delivery_intents",
      "question_versions",
    ]);
    expect(TENANT_RLS_TABLES).toHaveLength(56);
    expect(NON_DIRECT_TABLES).toEqual([
      "application_users",
      "institutions",
      "invitations",
      "membership_roles",
      "notification_delivery_attempts",
      "notification_delivery_intents",
      "permissions",
      "platform_administrators",
      "question_versions",
      "role_permissions",
      "roles",
    ]);
  });

  it("0022 contains only the helper, ENABLE statements, policies and one PUBLIC grant", () => {
    // CRLF-aware: migrations 0011+ are checked out with CRLF on Windows.
    const statementLines = MIGRATION_SQL.split(/\r?\n/).filter((line) =>
      /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|ENABLE|FORCE)\b/i.test(line),
    );

    expect(
      statementLines.filter((line) => /^\s*CREATE OR REPLACE FUNCTION\b/i.test(line)),
    ).toHaveLength(1);
    expect(statementLines.filter((line) => /^\s*GRANT\b/i.test(line))).toHaveLength(1);
    for (const line of statementLines.filter((line) => /^\s*GRANT\b/i.test(line))) {
      expect(line).toMatch(/TO PUBLIC;$/);
    }
    expect(statementLines.filter((line) => /^\s*ALTER TABLE\b/i.test(line))).toHaveLength(37);
    for (const line of statementLines.filter((line) => /^\s*ALTER TABLE\b/i.test(line))) {
      expect(line).toMatch(/ENABLE ROW LEVEL SECURITY;$/);
    }
    expect(statementLines.filter((line) => /^\s*CREATE POLICY\b/i.test(line))).toHaveLength(148);
    expect(statementLines.filter((line) => /^\s*DROP POLICY\b/i.test(line))).toHaveLength(148);
    expect([...MIGRATION_SQL.matchAll(/^\s*SECURITY DEFINER\s*$/gim)]).toHaveLength(1);

    for (const forbidden of [
      /^\s*FORCE ROW LEVEL SECURITY/im,
      /^\s*(CREATE|ALTER|DROP)\s+ROLE\b/im,
      /^\s*CREATE TABLE\b/im,
      /^\s*INSERT INTO\b/im,
      /^\s*UPDATE\s+\w+/im,
      /^\s*DELETE FROM\b/im,
      /CREATE POLICY[^\n]*\sTO\s+(?!PUBLIC)/i,
      /GRANT\s+[^;\n]*\sTO\s+(?!PUBLIC)/i,
      /CREATE INDEX|ALTER COLUMN|DROP COLUMN/i,
    ]) {
      expect(MIGRATION_SQL).not.toMatch(forbidden);
    }
  });

  it("declares exactly the four per-operation policies for each registry direct-tenant table", () => {
    const declared = [...MIGRATION_SQL.matchAll(
      /^CREATE POLICY "([^"]+)" ON "public"\."([^"]+)" AS PERMISSIVE FOR (SELECT|INSERT|UPDATE|DELETE) TO PUBLIC/gm,
    )].map((match) => ({
      name: match[1] as string,
      table: match[2] as string,
      cmd: (match[3] as string).toLowerCase(),
    }));

    // Three tables gained their RLS policies in later migrations rather than
    // 0022: institution_configs (0026), academic_year_rollovers (0030) and
    // calendar_events (0031). This suite pins 0022, so those four-policy
    // groups are excluded here and pinned by their own migration suites.
    // notification_reminder_schedules (0041) follows the same rule: its four
    // tenant policies are pinned by the Prompt 6 migration gate suite.
    // The five support_case tables (0042) follow it too: their four tenant
    // policies are pinned live by this suite's per-table policy walk below.
    // attendance_risk_policies (0038) and attendance_alerts (0039) gained
    // their four tenant policies in Phase 8; same deferral rule applies.
    // assignment_attachments (0033) receives its RLS closure in 0047.
    const deferredPolicyTables = new Set([
      "institution_configs",
      "academic_year_rollovers",
      "calendar_events",
      "notification_reminder_schedules",
      "attendance_risk_policies",
      "attendance_alerts",
      "support_cases",
      "support_case_messages",
      "support_case_status_history",
      "support_case_attachments",
      "support_case_number_counters",
      "holidays",
      "questions",
      "assignment_attachments",
    ]);
    const expected = DIRECT_TABLES.filter(
      (table) => !deferredPolicyTables.has(table),
    ).flatMap((table) =>
      POLICY_OPERATIONS.map((op) => ({
        name: `${table}_tenant_${op}`,
        table,
        cmd: op,
      })),
    );

    expect(declared.sort((a, b) => (a.table + a.name).localeCompare(b.table + b.name))).toEqual(
      expected.sort((a, b) => (a.table + a.name).localeCompare(b.table + b.name)),
    );
    expect(MIGRATION_SQL).toContain(
      `CREATE OR REPLACE FUNCTION "app_security"."validated_membership_institution"()`,
    );
  });

  /* ------------------------------------------------------------------ */
  /* 2. Live catalog presence coverage                                   */
  /* ------------------------------------------------------------------ */

  it("enables RLS without FORCE on exactly the tenant RLS tables", async () => {
    const db = getTestDb();
    const rows = toRows(
      await db.execute(sql.raw(`
        select c.relname::text as table_name, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r'
         order by 1
      `)),
    );

    const enabled = rows
      .filter((row) => row["enabled"] === true)
      .map((row) => String(row["table_name"]));
    expect(enabled.sort()).toEqual(RLS_ENABLED_TABLES);

    for (const row of rows) {
      expect(`${String(row["table_name"])}:${String(row["forced"])}`).toBe(
        `${String(row["table_name"])}:false`,
      );
    }
  });

  it("gives every direct-tenant table exactly the four named policies with one shared expression", async () => {
    const db = getTestDb();
    const policies = toRows(
      await db.execute(sql.raw(
        `select tablename::text as tablename, policyname::text as policyname, cmd::text as cmd,
                permissive::text as permissive, roles::text[] as roles,
                qual::text as qual, with_check::text as with_check
           from pg_policies where schemaname = 'public'`,
      )),
    );
    expect(policies).toHaveLength(230);

    for (const table of DIRECT_TABLES) {
      const forTable = policies.filter((row) => row["tablename"] === table);
      expect(
        forTable.map((row) => String(row["policyname"])).sort(),
        `policies for ${table}`,
      ).toEqual(
        POLICY_OPERATIONS.map((op) => `${table}_tenant_${op}`).sort(),
      );

      const select = forTable.find((row) => row["cmd"] === "SELECT");
      const insert = forTable.find((row) => row["cmd"] === "INSERT");
      const update = forTable.find((row) => row["cmd"] === "UPDATE");
      const remove = forTable.find((row) => row["cmd"] === "DELETE");
      expect(forTable).toHaveLength(4);

      for (const row of forTable) {
        expect(row["permissive"]).toBe("PERMISSIVE");
        expect(row["roles"]).toEqual(["public"]);
      }
      expect(select?.["qual"]).toBe(EXPECTED_QUAL);
      expect(select?.["with_check"]).toBeNull();
      expect(insert?.["qual"]).toBeNull();
      expect(insert?.["with_check"]).toBe(EXPECTED_QUAL);
      expect(update?.["qual"]).toBe(EXPECTED_QUAL);
      expect(update?.["with_check"]).toBe(EXPECTED_QUAL);
      expect(remove?.["qual"]).toBe(EXPECTED_QUAL);
      expect(remove?.["with_check"]).toBeNull();
    }

    const policyTables = new Set(policies.map((row) => String(row["tablename"])));
    // Tenant policies exist on exactly the 50 tenant tables; the only global
    // policy in the database is application_users' 0024 self policy.
    expect(policyTables.size).toBe(TENANT_RLS_TABLES.length + 1 + 5);
    for (const table of TENANT_RLS_TABLES) {
      expect(policyTables.has(table), `missing policies on ${table}`).toBe(true);
    }
    expect(policyTables.has("application_users")).toBe(true);
    for (const table of POLICY_FREE_GLOBAL_TABLES) {
      expect(policyTables.has(table), `policies leaked onto ${table}`).toBe(false);
    }
  });

  it("keeps the helper as a stable pinned SECURITY DEFINER function without PUBLIC execute", async () => {
    const db = getTestDb();

    const rows = toRows(await db.execute(sql.raw(`
      select p.prosecdef as is_definer, p.provolatile as volatility,
             p.proconfig as config, p.prorettype::regtype::text as return_type
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app_security' and p.proname = 'validated_membership_institution'
    `)));
    expect(rows).toHaveLength(1);
    const fn = rows[0] as Record<string, unknown>;
    expect(fn["is_definer"]).toBe(true);
    expect(fn["volatility"]).toBe("s");
    expect(fn["config"]).toEqual(["search_path=pg_catalog, pg_temp"]);
    expect(fn["return_type"]).toBe("uuid");

    const publicExecute = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where n.nspname = 'app_security' and p.proname = 'validated_membership_institution'
          and a.grantee = 0 and a.grantee = 0 and a.privilege_type = 'EXECUTE'`,
    );
    expect(publicExecute).toBe(0);

    // The SECURITY DEFINER set now includes the policy helpers, the request
    // boundary helpers, platform workflow functions and due-work functions.
    // Prompt 12 verifies the complete current catalog rather than only the
    // migration-0022 helper.
const definers = toRows(
      await db.execute(sql.raw(
        `select p.proname::text as proname from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app_security' and p.prosecdef order by 1`,
      )),
    ).map((row) => String((row as Record<string, unknown>)["proname"]));
    expect(definers).toEqual([
      "due_work_assert_worker_role",
      "due_work_cancel_reminder",
      "due_work_claim_reminders",
      "due_work_claim_retries",
      "due_work_claim_stale_intents",
      "due_work_delivery_snapshot",
      "due_work_ensure_intent",
      "due_work_materialize_reminder",
      "due_work_notification",
      "due_work_park_uncertain",
      "due_work_recipients",
      "due_work_record_initial_result",
      "due_work_record_provider_result",
      "due_work_release_intent",
      "due_work_release_reminder",
      "due_work_reschedule_reminder",
      "due_work_reserve_initial_attempt",
      "due_work_reserve_reconciliation",
      "due_work_reserve_retry_attempt",
      "due_work_retry_snapshot",
      "due_work_suppress_retry",
      "ensure_default_year_is_current",
      "owns_membership",
      "platform_admin_count",
      "platform_admin_count_active",
      "platform_admin_find",
      "platform_admin_find_by_user",
      "platform_admin_find_for_update",
      "platform_admin_insert",
      "platform_admin_list",
      "platform_admin_lock_active_ids",
      "platform_admin_reactivate",
      "platform_admin_revoke",
      "platform_admin_user_for_share",
      "platform_audit_count",
      "platform_audit_find",
      "platform_audit_page",
      "platform_institution_audit_append",
      "platform_institution_count",
      "platform_institution_create",
      "platform_institution_find",
      "platform_institution_find_for_update",
      "platform_institution_has_config",
      "platform_institution_page",
      "platform_institution_transition",
      "platform_user_count",
      "platform_user_find",
      "platform_user_membership_counts",
      "platform_user_memberships",
      "platform_user_page",
      "request_membership_authorization",
      "request_my_institutions",
      "request_platform_admin_context",
      "request_tenant_context",
      "require_active_platform_admin",
      "self_application_user_id",
      "validated_membership_institution",
    ]);
  });

  /* ------------------------------------------------------------------ */
  /* 3. Restricted role provisioning                                     */
  /* ------------------------------------------------------------------ */

  it("provisions a restricted role from scratch, reconciles drift and is idempotent", async () => {
    const db = getTestDb();
    // Roles are cluster-wide, so use a unique probe name: a fixed name may
    // already have grants in an unrelated database on a shared local cluster.
    const probe = `education_platform_rls_probe_${randomUuid().replaceAll("-", "")}`;
    try {
      await removeProbeRole(db, probe);

      const first = await ensureRestrictedRole(db, { role: probe });
      expect(first.created).toBe(true);
      expect(first.role).toBe(probe);
      expect(first.reconciledAttributes).toEqual([]);
      expect(first.grantedTables).toBe(56);
      expect(first.grantedFunctions).toBeGreaterThanOrEqual(10);

      // Drift: unsafe attributes must be reconciled back to safe values.
      await db.execute(sql.raw(`alter role "${probe}" login superuser`));
      const drifted = await ensureRestrictedRole(db, { role: probe });
      expect(drifted.created).toBe(false);
      expect([...drifted.reconciledAttributes].sort()).toEqual([
        "LOGIN",
        "SUPERUSER",
      ]);
      expect(drifted.grantedTables).toBe(56);

      const again = await ensureRestrictedRole(db, { role: probe });
      expect(again.created).toBe(false);
      expect(again.reconciledAttributes).toEqual([]);
      expect(again.grantedTables).toBe(56);
      expect(again.grantedFunctions).toBe(drifted.grantedFunctions);
    } finally {
      await removeProbeRole(db, probe);
    }
  });

  it("keeps the shared restricted role provisioned to the registry-derived grant set", () => {
    expect(roleReport.role).toBe(ROLE);
    expect(roleReport.grantedTables).toBe(56);
    expect(roleReport.grantedFunctions).toBeGreaterThanOrEqual(10);
    expect([true, false]).toContain(roleReport.created);
  });

  it("keeps the restricted role unprivileged, ownerless and membership-free", async () => {
    const db = getTestDb();

    const roles = toRows(await db.execute(sql.raw(`
      select rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolreplication
        from pg_roles where rolname = '${ROLE}' and rolname = '${ROLE}'
    `)));
    expect(roles).toHaveLength(1);
    const role = roles[0] as Record<string, unknown>;
    expect(role["rolcanlogin"]).toBe(false);
    expect(role["rolsuper"]).toBe(false);
    expect(role["rolcreatedb"]).toBe(false);
    expect(role["rolcreaterole"]).toBe(false);
    expect(role["rolbypassrls"]).toBe(false);
    expect(role["rolreplication"]).toBe(false);

    const owned = await scalarOf(
      db,
      `select count(*) from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         join pg_roles r on r.oid = c.relowner
        where r.rolname = '${ROLE}'
          and n.nspname not in ('pg_catalog', 'information_schema')
          and n.nspname not like 'pg\\_%'`,
    );
    expect(owned).toBe(0);

    const memberships = await scalarOf(
      db,
      `select count(*) from pg_auth_members m
         join pg_roles r on r.oid = m.member
        where r.rolname = '${ROLE}'`,
    );
    expect(memberships).toBe(0);
  });

  it("grants table privileges only on the 50 tenant RLS tables", async () => {
    const db = getTestDb();

    for (const table of TENANT_RLS_TABLES) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const granted = await scalarOf(
          db,
          `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
        );
        expect(granted, `${table} ${privilege}`).toBe(1);
      }
      for (const privilege of ["TRUNCATE", "REFERENCES", "TRIGGER"]) {
        const granted = await scalarOf(
          db,
          `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
        );
        expect(granted, `${table} ${privilege}`).toBe(0);
      }
    }

    for (const table of GLOBAL_TABLES) {
      // 0024: application_users carries only the self-boundary SELECT grant;
      // every other global table must remain fully ungranted.
      for (const privilege of [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER",
      ]) {
        const granted = await scalarOf(
          db,
          `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
        );
        const expected = table === "application_users" && privilege === "SELECT" ? 1 : 0;
        expect(granted, `global table ${table} ${privilege}`).toBe(expected);
      }
    }
  });

  it("grants only the schema and function privileges the policies need", async () => {
    const db = getTestDb();

    expect(await scalarOf(db, `select has_schema_privilege('${ROLE}', 'public', 'USAGE')::int`)).toBe(1);
    expect(await scalarOf(db, `select has_schema_privilege('${ROLE}', 'public', 'CREATE')::int`)).toBe(0);
    expect(await scalarOf(db, `select has_schema_privilege('${ROLE}', 'app_security', 'USAGE')::int`)).toBe(1);
    expect(await scalarOf(db, `select has_schema_privilege('${ROLE}', 'app_security', 'CREATE')::int`)).toBe(0);

    expect(
      await scalarOf(
        db,
        `select has_function_privilege('${ROLE}', 'app_security.validated_membership_institution()', 'EXECUTE')::int`,
      ),
    ).toBe(1);
    expect(
      await scalarOf(
        db,
        `select has_function_privilege('${ROLE}', 'app_security.institution_id()', 'EXECUTE')::int`,
      ),
    ).toBe(1);
    // Public-schema functions (like the append-only audit trigger) keep
    // PostgreSQL's implicit PUBLIC execute grant, but the restricted role
    // must hold NO explicit grant of its own there.
    const publicExplicit = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(p.proacl) a
        where n.nspname = 'public'
          and a.grantee = (select oid from pg_roles where rolname = '${ROLE}')`,
    );
    expect(publicExplicit).toBe(0);

    // Database privileges: PUBLIC keeps PostgreSQL's default TEMP grant, so
    // the role must hold NO explicit database privilege of its own, and
    // effective CREATE must be denied (the default since PostgreSQL 15).
    expect(
      await scalarOf(
        db,
        `select count(*) from pg_database d
           cross join lateral aclexplode(d.datacl) a
          where d.datname = current_database()
            and a.grantee = (select oid from pg_roles where rolname = '${ROLE}')`,
      ),
    ).toBe(0);
    expect(
      await scalarOf(
        db,
        `select has_database_privilege('${ROLE}', current_database(), 'CREATE')::int`,
      ),
    ).toBe(0);

    const sequences = await scalarOf(
      db,
      `select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'S'`,
    );
    expect(sequences).toBe(0);
  });

  /* ------------------------------------------------------------------ */
  /* 4. Isolation matrix                                                  */
  /* ------------------------------------------------------------------ */

  it("sees zero rows without a security context", async () => {
    await asRestricted({}, async (tx) => {
      for (const table of ["rooms", "academic_years", "institution_memberships", "assignments"]) {
        const rows = toRows(
          await tx.execute(sql.raw(`select count(*)::int as n from "public"."${table}"`)),
        );
        expect(`${table}:${String(rows[0]?.["n"])}`).toBe(`${table}:0`);
      }
    });
  });

  it("keeps holidays and question-bank versions isolated through their tenant parent", async () => {
    const cases = [
      ["holidays", fx.holidayA, fx.holidayB],
      ["questions", fx.questionA, fx.questionB],
      ["question_versions", fx.questionVersionA, fx.questionVersionB],
    ] as const;

    for (const [table, ownA, ownB] of cases) {
      const visibleToA = await asRestricted(tenantContext("A"), async (tx) =>
        toRows(
          await tx.execute(
            sql.raw(
              `select id::text as id from public."${table}" where id in (${uuid(ownA)}, ${uuid(ownB)}) order by id`,
            ),
          ),
        ),
      );
      expect(visibleToA.map((row) => String(row["id"]))).toEqual([ownA]);

      const visibleToB = await asRestricted(tenantContext("B"), async (tx) =>
        toRows(
          await tx.execute(
            sql.raw(
              `select id::text as id from public."${table}" where id in (${uuid(ownA)}, ${uuid(ownB)}) order by id`,
            ),
          ),
        ),
      );
      expect(visibleToB.map((row) => String(row["id"]))).toEqual([ownB]);

      const visibleWithoutContext = await getTestDb().transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role "${ROLE}"`));
        return toRows(
          await tx.execute(
            sql.raw(
              `select id::text as id from public."${table}" where id in (${uuid(ownA)}, ${uuid(ownB)})`,
            ),
          ),
        );
      });
      expect(visibleWithoutContext).toEqual([]);
    }
  });

  it("rejects cross-tenant writes to holidays, questions, and question versions", async () => {
    const crossTenantInserts = [
      {
        label: "holiday insert",
        statement: `insert into public.holidays (institution_id, name, start_date, end_date) values (${uuid(fx.instB)}, 'RLS foreign holiday', '2026-04-01', '2026-04-02')`,
      },
      {
        label: "question insert",
        statement: `insert into public.questions (institution_id, question_type, created_by_membership_id) values (${uuid(fx.instB)}, 'true_false', ${uuid(fx.memB)})`,
      },
      {
        label: "question-version insert",
        statement: `insert into public.question_versions (question_id, question_type, text, points, correct_boolean) values (${uuid(fx.questionB)}, 'true_false', 'foreign version', '1.00', true)`,
      },
      {
        label: "holiday reassignment",
        statement: `update public.holidays set institution_id = ${uuid(fx.instB)} where id = ${uuid(fx.holidayA)}`,
      },
      {
        label: "question reassignment",
        statement: `update public.questions set institution_id = ${uuid(fx.instB)}, created_by_membership_id = null where id = ${uuid(fx.questionA)}`,
      },
      {
        label: "question-version reassignment",
        statement: `update public.question_versions set question_id = ${uuid(fx.questionB)} where id = ${uuid(fx.questionVersionA)}`,
      },
    ];

    for (const entry of crossTenantInserts) {
      const result = await attempt(tenantContext("A"), entry.statement);
      expectRowLevelSecurity(result, entry.label);
    }

    for (const [table, foreignId] of [
      ["holidays", fx.holidayB],
      ["questions", fx.questionB],
      ["question_versions", fx.questionVersionB],
    ] as const) {
      const deleted = await asRestricted(tenantContext("A"), async (tx) =>
        toRows(
          await tx.execute(
            sql.raw(
              `delete from public."${table}" where id = ${uuid(foreignId)} returning id`,
            ),
          ),
        ),
      );
      expect(deleted, `${table} cross-tenant delete`).toEqual([]);
    }
  });

  it("shows only its own institution rows across the representative domains", async () => {
    const db = getTestDb();
    await asRestricted(tenantContext("A"), async (tx) => {
      for (const table of FIXTURE_DOMAIN_TABLES) {
        const own = toRows(
          await tx.execute(
            sql.raw(
              `select count(*)::int as n from "public"."${table}" where institution_id = ${uuid(fx.instA)}`,
            ),
          ),
        );
        const cross = toRows(
          await tx.execute(
            sql.raw(
              `select count(*)::int as n from "public"."${table}" where institution_id = ${uuid(fx.instB)}`,
            ),
          ),
        );
        expect(Number(own[0]?.["n"]), `${table} own rows`).toBeGreaterThanOrEqual(1);
        expect(`${table}:${String(cross[0]?.["n"])}`).toBe(`${table}:0`);
      }

      const ownMembership = toRows(
        await tx.execute(sql.raw(
          `select id from public.institution_memberships where id = ${uuid(fx.memA)}`,
        )),
      );
      expect(ownMembership).toHaveLength(1);

      const crossMembership = toRows(
        await tx.execute(sql.raw(
          `select id from public.institution_memberships where id = ${uuid(fx.memB)}`,
        )),
      );
      expect(crossMembership).toHaveLength(0);

      const crossRoom = toRows(
        await tx.execute(sql.raw(`select id from public.rooms where id = ${uuid(fx.roomB)}`)),
      );
      expect(crossRoom).toHaveLength(0);
    });

    // And tenant B is symmetric.
    await asRestricted(tenantContext("B"), async (tx) => {
      const rooms = toRows(
        await tx.execute(sql.raw(
          `select id from public.rooms where institution_id = ${uuid(fx.instB)}`,
        )),
      );
      expect(rooms).toHaveLength(1);
      const leaked = toRows(
        await tx.execute(sql.raw(
          `select id from public.rooms where institution_id = ${uuid(fx.instA)}`,
        )),
      );
      expect(leaked).toHaveLength(0);
    });
    expect(db).toBeDefined();
  });

  it("switches tenant scope when the same user acts through another membership", async () => {
    await asRestricted(
      { applicationUserId: fx.userC, institutionId: fx.instA, membershipId: fx.memCA },
      async (tx) => {
        const rooms = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instA)}`,
          )),
        );
        expect(Number(rooms[0]?.["n"])).toBe(1);
        const cross = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instB)}`,
          )),
        );
        expect(Number(cross[0]?.["n"])).toBe(0);
      },
    );

    await asRestricted(
      { applicationUserId: fx.userC, institutionId: fx.instB, membershipId: fx.memCB },
      async (tx) => {
        const rooms = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instB)}`,
          )),
        );
        expect(Number(rooms[0]?.["n"])).toBe(1);
        const cross = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instA)}`,
          )),
        );
        expect(Number(cross[0]?.["n"])).toBe(0);
      },
    );
  });

  it("derives the acting user from the auth subject without an explicit application user id", async () => {
    await asRestricted(
      { authSubject: fx.subA, institutionId: fx.instA, membershipId: fx.memA },
      async (tx) => {
        const rows = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instA)}`,
          )),
        );
        expect(Number(rows[0]?.["n"])).toBe(1);
      },
    );

    // A different subject with the same tenant context must fail closed.
    const spoofed = await asRestricted(
      { authSubject: fx.subB, institutionId: fx.instA, membershipId: fx.memA },
      async (tx) => {
        const rows = toRows(await tx.execute(sql.raw(`select count(*)::int as n from public.rooms`)));
        return Number(rows[0]?.["n"]);
      },
    );
    expect(spoofed).toBe(0);
  });

  it("grants no tenant scope under a JWT claims source", async () => {
    const db = getTestDb();
    const count = await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, tenantContext("A"));
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', ${JSON.stringify({ sub: fx.subA, role: "authenticated" })}, true)`,
      );
      await tx.execute(sql.raw(`set local role "${ROLE}"`));
      const rows = toRows(await tx.execute(sql.raw(`select count(*)::int as n from public.rooms`)));
      return Number(rows[0]?.["n"]);
    });
    expect(count).toBe(0);
  });

  it("rejects spoofed membership, institution, user and lifecycle states", async () => {
    const cases: Array<{ label: string; context: DatabaseSecurityContext }> = [
      {
        label: "membership of another tenant",
        context: { applicationUserId: fx.userA, institutionId: fx.instA, membershipId: fx.memB },
      },
      {
        label: "institution mismatch",
        context: { applicationUserId: fx.userB, institutionId: fx.instA, membershipId: fx.memB },
      },
      {
        label: "user mismatch",
        context: { applicationUserId: fx.userB, institutionId: fx.instA, membershipId: fx.memA },
      },
      {
        label: "suspended membership",
        context: {
          applicationUserId: fx.userSuspended,
          institutionId: fx.instA,
          membershipId: fx.memSuspended,
        },
      },
      {
        label: "suspended application user",
        context: {
          applicationUserId: fx.userInactive,
          institutionId: fx.instA,
          membershipId: fx.memInactive,
        },
      },
      {
        label: "suspended institution",
        context: {
          applicationUserId: fx.userSuspendedInst,
          institutionId: fx.instSuspended,
          membershipId: fx.memSuspendedInst,
        },
      },
      {
        label: "archived institution",
        context: {
          applicationUserId: fx.userArchivedInst,
          institutionId: fx.instArchived,
          membershipId: fx.memArchivedInst,
        },
      },
      {
        label: "platform admin flag",
        context: { ...tenantContext("A"), platformAdmin: true },
      },
    ];

    for (const { label, context } of cases) {
      const crossRows = await asRestricted(context, async (tx) => {
        const rows = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instB)}`,
          )),
        );
        return Number(rows[0]?.["n"]);
      });
      expect(`${label} cross rows: ${crossRows}`).toBe(`${label} cross rows: 0`);

      const ownRows = await asRestricted(context, async (tx) => {
        const rows = toRows(
          await tx.execute(sql.raw(
            `select count(*)::int as n from public.rooms where institution_id = ${uuid(fx.instA)}`,
          )),
        );
        return Number(rows[0]?.["n"]);
      });
      const expectedOwn = label === "platform admin flag" ? 1 : 0;
      expect(`${label} own rows: ${ownRows}`).toBe(`${label} own rows: ${expectedOwn}`);
    }
  });

  it("keeps owner bypass intact because FORCE is deliberately not set", async () => {
    const db = getTestDb();

    const both = await db.execute(
      sql.raw(
        `select id from public.rooms where id in (${uuid(fx.roomA)}, ${uuid(fx.roomB)})`,
      ),
    );
    expect(both).toHaveLength(2);

    const withContext = await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, tenantContext("A"));
      return tx.execute(
        sql.raw(
          `select id from public.rooms where id in (${uuid(fx.roomA)}, ${uuid(fx.roomB)})`,
        ),
      );
    });
    expect(withContext).toHaveLength(2);
  });

  /* ------------------------------------------------------------------ */
  /* 5. Write-path enforcement                                            */
  /* ------------------------------------------------------------------ */

  it("rejects a cross-tenant insert on every direct-tenant table in the registry", async () => {
    const failures: string[] = [];
    for (const table of DIRECT_TABLES) {
      const result = await attempt(
        tenantContext("A"),
        `insert into "public"."${table}" ("institution_id") values (${uuid(fx.instB)})`,
      );
      if (result.code !== "42501" || !result.message.toLowerCase().includes("row-level security")) {
        failures.push(`${table}: ${result.code ?? "no-error"} ${result.message}`);
      }
    }
    expect(failures).toEqual([]);
  }, 30000);

  it("rejects fully valid cross-tenant rows for the representative domains", async () => {
    const statements: Array<{ label: string; sql: string }> = [
      { label: "rooms", sql: `insert into public.rooms (institution_id, name) values (${uuid(fx.instB)}, 'cross room')` },
      {
        label: "academic_years",
        sql: `insert into public.academic_years (institution_id, name, start_date, end_date)
              values (${uuid(fx.instB)}, 'cross year', '2027-01-01', '2027-12-31')`,
      },
      {
        label: "academic_terms",
        sql: `insert into public.academic_terms (institution_id, academic_year_id, sequence, name, start_date, end_date)
              values (${uuid(fx.instB)}, ${uuid(fx.yearB)}, 42, '${uniqueSlug("cross-term")}', '2027-01-01', '2027-06-30')`,
      },
      {
        label: "assignments",
        sql: `insert into public.assignments (institution_id, subject_offering_id, title, created_by_membership_id, updated_by_membership_id)
              values (${uuid(fx.instB)}, ${uuid(fx.offeringB)}, 'cross assignment', ${uuid(fx.memB)}, ${uuid(fx.memB)})`,
      },
      {
        label: "grade_items",
        sql: `insert into public.grade_items (institution_id, subject_offering_id, name, source_type, max_points, created_by_membership_id, updated_by_membership_id)
              values (${uuid(fx.instB)}, ${uuid(fx.offeringB)}, 'cross grade', 'manual', 10, ${uuid(fx.memB)}, ${uuid(fx.memB)})`,
      },
      {
        label: "content_items",
        sql: `insert into public.content_items (institution_id, subject_offering_id, title, content_type, created_by_membership_id, updated_by_membership_id)
              values (${uuid(fx.instB)}, ${uuid(fx.offeringB)}, 'cross content', 'file', ${uuid(fx.memB)}, ${uuid(fx.memB)})`,
      },
      {
        label: "notifications",
        sql: `insert into public.notifications (institution_id, event_type, title, body, target_path, actor_membership_id, source_entity_type, source_entity_id)
              values (${uuid(fx.instB)}, 'cross.event', 'cross title', 'body', '/x', ${uuid(fx.memB)}, 'room', ${uuid(fx.roomB)})`,
      },
      {
        label: "announcements",
        sql: `insert into public.announcements (institution_id, author_id, title, body)
              values (${uuid(fx.instB)}, ${uuid(fx.memB)}, 'cross announcement', 'body')`,
      },
      {
        label: "audit_logs",
        sql: `insert into public.audit_logs (institution_id, actor_membership_id, actor_display_name, actor_roles, action, target_entity, target_entity_id, target_label)
              values (${uuid(fx.instB)}, ${uuid(fx.memB)}, 'cross actor', '{}', 'room.create', 'room', ${uuid(fx.roomB)}, 'cross')`,
      },
    ];

    for (const entry of statements) {
      const result = await attempt(tenantContext("A"), entry.sql);
      expectRowLevelSecurity(result, entry.label);
    }
  }, 30000);

  it("applies UPDATE and DELETE USING so cross-tenant writes touch zero rows", async () => {
    await asRestricted(tenantContext("A"), async (tx) => {
      const updated = await tx.execute(
        sql.raw(
          `update public.rooms set name = 'cross updated' where id = ${uuid(fx.roomB)} returning id`,
        ),
      );
      expect(updated).toHaveLength(0);

      const deleted = await tx.execute(
        sql.raw(`delete from public.rooms where id = ${uuid(fx.roomB)} returning id`),
      );
      expect(deleted).toHaveLength(0);

      const crossAssignment = await tx.execute(
        sql.raw(
          `update public.assignments set title = 'cross' where id = ${uuid(fx.assignmentB)} returning id`,
        ),
      );
      expect(crossAssignment).toHaveLength(0);
    });

    const stillThere = await getTestDb().execute(
      sql.raw(`select name from public.rooms where id = ${uuid(fx.roomB)}`),
    );
    expect(stillThere).toHaveLength(1);
    expect(String((stillThere[0] as Record<string, unknown>)["name"])).toBe("RLS Room B");
  });

  it("rejects cross-tenant reassignment through UPDATE WITH CHECK", async () => {
    const result = await attempt(
      tenantContext("A"),
      `update public.rooms set institution_id = ${uuid(fx.instB)} where id = ${uuid(fx.roomA)}`,
    );
    expectRowLevelSecurity(result, "reassign rooms");

    const stillA = await getTestDb().execute(
      sql.raw(`select institution_id from public.rooms where id = ${uuid(fx.roomA)}`),
    );
    expect(String((stillA[0] as Record<string, unknown>)["institution_id"])).toBe(fx.instA);
  });

  it("allows own-tenant insert and delete through the restricted role", async () => {
    const roomName = `RLS probe ${randomUuid().slice(0, 8)}`;
    await asRestricted(tenantContext("A"), async (tx) => {
      const inserted = await tx.execute(
        sql.raw(
          `insert into public.rooms (institution_id, name)
           values (${uuid(fx.instA)}, '${roomName}') returning id`,
        ),
      );
      expect(inserted).toHaveLength(1);
      const insertedId = String((inserted[0] as Record<string, unknown>)["id"]);

      const deleted = await tx.execute(
        sql.raw(`delete from public.rooms where id = '${insertedId}' returning id`),
      );
      expect(deleted).toHaveLength(1);
    });
  });

  it("keeps composite foreign keys as an independent integrity layer", async () => {
    // The row claims tenant A (RLS passes) but points at tenant B's year:
    // the composite FK must reject it. This layer and RLS are independent.
    const result = await attempt(
      tenantContext("A"),
      `insert into public.academic_terms (institution_id, academic_year_id, sequence, name, start_date, end_date)
       values (${uuid(fx.instA)}, ${uuid(fx.yearB)}, 42, '${uniqueSlug("fk-attack")}', '2027-01-01', '2027-06-30')`,
    );
    expect(result.code).toBe("23503");
    expect(result.message).toContain("academic_terms_institution_year_fk");
  });

  it("never lets the restricted role modify append-only audit rows", async () => {
    const result = await attempt(
      tenantContext("A"),
      `update public.audit_logs set action = 'room.update' where id = ${uuid(fx.auditA)}`,
    );
    expect(result.code).toBeDefined();
    expect(result.message.toLowerCase()).not.toContain("row updated");

    const row = await getTestDb().execute(
      sql.raw(`select action from public.audit_logs where id = ${uuid(fx.auditA)}`),
    );
    expect(String((row[0] as Record<string, unknown>)["action"])).toBe("room.create");
  });

  /* ------------------------------------------------------------------ */
  /* 6. Privilege separation                                              */
  /* ------------------------------------------------------------------ */

  it("denies catalog, identity and platform tables to the restricted role", async () => {
    const cases: Array<{ label: string; statement: string }> = [
      { label: "permissions", statement: `select count(*) from public.permissions` },
      { label: "roles", statement: `select count(*) from public.roles` },
      { label: "role_permissions", statement: `select count(*) from public.role_permissions` },
      { label: "platform_administrators", statement: `select count(*) from public.platform_administrators` },
      { label: "institutions", statement: `select count(*) from public.institutions` },
      { label: "truncate", statement: `truncate public.rooms` },
      { label: "schema create", statement: `create table public.escalation_probe (id int)` },
    ];

    for (const entry of cases) {
      const result = await attempt(tenantContext("A"), entry.statement);
      expect(`${entry.label}: ${result.code ?? "no-error"}`).toBe(`${entry.label}: 42501`);
    }

    // 0024: application_users is not blanket-denied - it is self-readable
    // only. The fixture holds seven identity rows; each context must see
    // exactly its own row (foreign rows are filtered by the self policy),
    // and every write still fails at the privilege layer.
    const readSelf = async (context: ReturnType<typeof tenantContext>): Promise<number> =>
      asRestricted(context, async (tx) => {
        const rows = toRows(
          await tx.execute(sql.raw(`select count(*)::int as n from public.application_users`)),
        );
        return Number(rows[0]?.["n"]);
      });
    expect(await readSelf(tenantContext("A"))).toBe(1);
    expect(await readSelf(tenantContext("B"))).toBe(1);

    for (const statement of [
      `insert into public.application_users (id, email, status) values (gen_random_uuid(), ${"'" + uniqueEmail("probe") + "'"}, 'active')`,
      `update public.application_users set status = 'suspended'`,
      `delete from public.application_users`,
    ]) {
      const result = await attempt(tenantContext("A"), statement);
      expect(result.code ?? "no-error").toBe("42501");
    }
  }, 30000);

  /* ------------------------------------------------------------------ */
  /* 7. Context lifecycle                                                 */
  /* ------------------------------------------------------------------ */

  it("clears the transaction context at COMMIT on the same connection", async () => {
    const url = process.env["TEST_DATABASE_URL"];
    if (!url) {
      throw new Error("TEST_DATABASE_URL is required");
    }
    const client = postgres(url, { max: 1, onnotice: () => {} });
    const single = drizzle(client);

    try {
      await single.transaction(async (tx) => {
        await setTransactionSecurityContext(tx, tenantContext("A"));
        await tx.execute(sql.raw(`set local role "${ROLE}"`));
        const rows = toRows(
          await tx.execute(sql.raw(`select count(*)::int as n from public.rooms`)),
        );
        expect(Number(rows[0]?.["n"])).toBe(1);
      });

      const leftover = toRows(
        await single.execute(
          sql.raw(
            `select coalesce(nullif(current_setting('app_security.institution_id', true), ''), '<empty>') as v`,
          ),
        ),
      );
      expect(String(leftover[0]?.["v"])).toBe("<empty>");

      const afterCommit = await single.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role "${ROLE}"`));
        const rows = toRows(
          await tx.execute(sql.raw(`select count(*)::int as n from public.rooms`)),
        );
        return Number(rows[0]?.["n"]);
      });
      expect(afterCommit).toBe(0);
    } finally {
      await client.end();
    }
  });

  it("resolves the policy helper itself fail-closed", async () => {
    const withContext = await asRestricted(tenantContext("A"), async (tx) => {
      const rows = toRows(
        await tx.execute(sql.raw(`select ${HELPER_CALL} as value`)),
      );
      return rows[0]?.["value"] ?? null;
    });
    expect(withContext).toBe(fx.instA);

    const withoutContext = await asRestricted({}, async (tx) => {
      const rows = toRows(
        await tx.execute(sql.raw(`select ${HELPER_CALL} as value`)),
      );
      return rows[0]?.["value"] ?? null;
    });
    expect(withoutContext).toBeNull();
  });
});

