/**
 * Machine-readable tenant-ownership registry.
 *
 * Every application-owned table in the Drizzle schema receives exactly one
 * explicit ownership classification here. The registry stores ONLY the
 * security information that cannot be derived from the schema itself (which
 * column proves ownership, which parent chain proves ownership, or that a
 * table is intentionally global). It deliberately does not re-describe
 * columns, indexes, or constraints.
 *
 * Consumers:
 * - RLS policy generation / validation (later phase)
 * - registry completeness tests (this phase)
 * - schema completeness checks when new tables are added
 * - developer diagnostics
 *
 * ARCHITECTURAL RULE (permanent): application-level identity, tenant context,
 * RBAC and resource policies remain the primary authorization layer. Row-Level
 * Security is defense-in-depth. This registry is the classification layer
 * that makes future RLS work deterministic instead of tribal knowledge.
 *
 * Classification is fail-closed: an unclassified table must fail tests. There
 * is no UNKNOWN / TODO / INFER_LATER value — a table that cannot be classified
 * has to be investigated before it can be added.
 */

import { getTableName, getTableColumns, is } from "drizzle-orm";
import { PgTable, type AnyPgTable } from "drizzle-orm/pg-core";

/**
 * Ownership classes.
 *
 * - GLOBAL            global rows that are not tenant-owned and not a seeded
 *                     catalog (reserved; currently every global table is more
 *                     specifically classified below).
 * - SYSTEM_CATALOG    global seeded catalogs shared by every tenant
 *                     (permissions, system roles, role-permission mappings).
 * - IDENTITY_GLOBAL   application identity that exists globally and may belong
 *                     to many institutions (application_users).
 * - PLATFORM_GLOBAL   platform authorization plane rows; deliberately not
 *                     tenant-owned (platform_administrators).
 * - TENANT_ROOT       the institutions table itself — the ownership anchor.
 * - DIRECT_TENANT     the row carries its own institution_id column.
 * - TRANSITIVE_TENANT the row has no institution_id column; ownership is proven
 *                     through a canonical parent chain ending in a DIRECT_TENANT
 *                     or TENANT_ROOT row.
 */
export type TenantOwnershipClass =
  | "GLOBAL"
  | "SYSTEM_CATALOG"
  | "IDENTITY_GLOBAL"
  | "PLATFORM_GLOBAL"
  | "TENANT_ROOT"
  | "DIRECT_TENANT"
  | "TRANSITIVE_TENANT";

/** Every valid classification value. Anything else is invalid at runtime. */
export const TENANT_OWNERSHIP_CLASSES: readonly TenantOwnershipClass[] = [
  "GLOBAL",
  "SYSTEM_CATALOG",
  "IDENTITY_GLOBAL",
  "PLATFORM_GLOBAL",
  "TENANT_ROOT",
  "DIRECT_TENANT",
  "TRANSITIVE_TENANT",
];

/** Classes whose rows are scoped to exactly one institution. */
export const TENANT_SCOPED_OWNERSHIP: readonly TenantOwnershipClass[] = [
  "DIRECT_TENANT",
  "TRANSITIVE_TENANT",
];

/**
 * One hop of a transitive ownership chain.
 *
 * `fromColumn` is a column on the described table; `toTable`/`toColumn` is the
 * referenced parent key. Chains are walked until a DIRECT_TENANT or TENANT_ROOT
 * table is reached.
 */
export interface TenantParentHop {
  readonly fromColumn: string;
  readonly toTable: string;
  readonly toColumn: string;
}

export interface TenantOwnershipDescriptor {
  /** Physical table name in the `public` schema. */
  readonly table: string;
  readonly ownership: TenantOwnershipClass;
  /** DIRECT_TENANT only: column that stores the owning institution id. */
  readonly institutionColumn?: string;
  /** TRANSITIVE_TENANT only: canonical parent chain to the owning institution. */
  readonly parentChain?: readonly TenantParentHop[];
  /** Why this classification is correct — required for every entry. */
  readonly rationale: string;
}

const directTenant = (
  table: string,
  rationale: string,
): TenantOwnershipDescriptor => ({
  table,
  ownership: "DIRECT_TENANT",
  institutionColumn: "institution_id",
  rationale,
});

/**
 * The registry — one entry per application table in the Drizzle schema.
 *
 * Directly institution-owned tables are enumerated explicitly (no inference):
 * a table that is not listed here is an unclassified table and fails tests.
 */
export const TENANT_OWNERSHIP_REGISTRY: readonly TenantOwnershipDescriptor[] = [
  // --- Tenant root -------------------------------------------------------
  {
    table: "institutions",
    ownership: "TENANT_ROOT",
    rationale:
      "defines tenants; every row IS an institution, so it cannot belong to one",
  },

  // --- Identity / platform / global catalogs ------------------------------
  {
    table: "application_users",
    ownership: "IDENTITY_GLOBAL",
    rationale:
      "global identity linked to auth via auth_user_id; one user may hold memberships in many institutions",
  },
  {
    table: "platform_administrators",
    ownership: "PLATFORM_GLOBAL",
    rationale:
      "platform authorization plane; deliberately separate from tenant ownership",
  },
  {
    table: "permissions",
    ownership: "SYSTEM_CATALOG",
    rationale: "global seeded capability catalog shared by every tenant",
  },
  {
    table: "roles",
    ownership: "SYSTEM_CATALOG",
    rationale: "global system role definitions (student/teacher/admin)",
  },
  {
    table: "role_permissions",
    ownership: "SYSTEM_CATALOG",
    rationale: "global role -> permission catalog mapping",
  },

  // --- Transitive tenant (no institution_id of their own) -----------------
  {
    table: "invitations",
    ownership: "TRANSITIVE_TENANT",
    parentChain: [
      {
        fromColumn: "membership_id",
        toTable: "institution_memberships",
        toColumn: "id",
      },
    ],
    rationale: "targets one membership; the membership owns the institution",
  },
  {
    table: "membership_roles",
    ownership: "TRANSITIVE_TENANT",
    parentChain: [
      {
        fromColumn: "membership_id",
        toTable: "institution_memberships",
        toColumn: "id",
      },
    ],
    rationale: "role assignment on a membership; the membership owns the institution",
  },
  {
    table: "notification_delivery_intents",
    ownership: "TRANSITIVE_TENANT",
    parentChain: [
      {
        fromColumn: "notification_id",
        toTable: "notifications",
        toColumn: "id",
      },
    ],
    rationale:
      "one external delivery unit for a notification; the notification owns the institution",
  },
  {
    table: "notification_delivery_attempts",
    ownership: "TRANSITIVE_TENANT",
    parentChain: [
      {
        fromColumn: "intent_id",
        toTable: "notification_delivery_intents",
        toColumn: "id",
      },
    ],
    rationale:
      "one provider invocation for an intent; the intent reaches the institution through its notification",
  },
  {
    table: "question_versions",
    ownership: "TRANSITIVE_TENANT",
    parentChain: [
      {
        fromColumn: "question_id",
        toTable: "questions",
        toColumn: "id",
      },
    ],
    rationale:
      "immutable content version belongs to its institution-owned logical question",
  },

  // --- Direct tenant -------------------------------------------------------
  // Identity & membership
  directTenant(
    "institution_memberships",
    "user <-> institution binding; the core tenant membership anchor",
  ),
  directTenant(
    "institution_configs",
    "one operational-settings row per tenant; institution_id is both the primary key and the ownership column",
  ),
  // Academic structure
  directTenant("academic_years", "own institution_id -> institutions(id)"),
  directTenant("academic_terms", "own institution_id -> institutions(id)"),
  directTenant("academic_programs", "own institution_id -> institutions(id)"),
  directTenant("academic_levels", "own institution_id -> institutions(id)"),
  directTenant("academic_cohorts", "own institution_id -> institutions(id)"),
  directTenant("academic_year_rollovers", "own institution_id -> institutions(id); rollover history per institution"),
  directTenant("subjects", "own institution_id -> institutions(id)"),
  directTenant("subject_offerings", "own institution_id -> institutions(id)"),
  // Participation
  directTenant(
    "academic_enrollments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "offering_enrollments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "teaching_assignments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Timetable
  directTenant("rooms", "own institution_id -> institutions(id)"),
  directTenant("session_types", "own institution_id -> institutions(id)"),
  directTenant(
    "scheduled_sessions",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Generic calendar (institution events; separate from the timetable domain)
  directTenant(
    "calendar_events",
    "own institution_id -> institutions(id); generic institution events, distinct from recurring timetable rows",
  ),
  directTenant(
    "holidays",
    "own institution_id -> institutions(id); holiday and instructional-break dates are tenant-owned",
  ),
  directTenant(
    "scheduled_session_teachers",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "scheduled_session_recurrence_rules",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "scheduled_session_recurrence_rule_weekdays",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "scheduled_session_recurrence_rule_teachers",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "scheduled_session_recurrence_exceptions",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Attendance
  directTenant(
    "attendance_records",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "attendance_risk_policies",
    "own institution_id -> institutions(id); one policy row per tenant (Phase 8, Prompt 1)",
  ),
  directTenant(
    "attendance_alerts",
    "own institution_id -> institutions(id); student is a membership of the same institution (Phase 8, Prompt 3)",
  ),
  // Assignments
  directTenant(
    "assignments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "assignment_attachments",
    "own institution_id -> institutions(id); attachment rows are scoped to their institution",
  ),
  directTenant(
    "assignment_submissions",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Assessments
  directTenant(
    "assessments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "questions",
    "own institution_id -> institutions(id); reusable question identities are institution-scoped",
  ),
  directTenant(
    "assessment_questions",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "assessment_question_choices",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "assessment_attempts",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "assessment_attempt_answers",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "assessment_attempt_answer_choices",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Grades
  directTenant(
    "grade_items",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "grade_entries",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "grade_entry_history",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Content
  directTenant(
    "content_items",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "content_attachments",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  // Communication
  directTenant(
    "notifications",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "notification_recipients",
    "own institution_id -> institutions(id); composite FKs keep it tenant-safe",
  ),
  directTenant(
    "notification_reminder_schedules",
    "own institution_id -> institutions(id); the tenant is resolved server-side from the validated source entity when the schedule is written",
  ),
  directTenant(
    "announcements",
    "own institution_id -> institutions(id); author is a membership of the same institution",
  ),
  // Support Requests V2 (Phase 8, Prompt 7) - tenant-local scope; every
  // child row carries its own institution_id with composite,
  // tenant-consistent FKs back to the case/message parent.
  directTenant(
    "support_cases",
    "own institution_id -> institutions(id); requester is a membership of the same institution; case number unique per tenant",
  ),
  directTenant(
    "support_case_number_counters",
    "own institution_id -> institutions(id); per-tenant case-number sequence anchor",
  ),
  directTenant(
    "support_case_messages",
    "own institution_id -> institutions(id); composite FK (institution_id, case_id) -> support_cases keeps it tenant-safe",
  ),
  directTenant(
    "support_case_status_history",
    "own institution_id -> institutions(id); composite FK (institution_id, case_id) -> support_cases keeps it tenant-safe",
  ),
  directTenant(
    "support_case_attachments",
    "own institution_id -> institutions(id); composite FK (institution_id, message_id) -> support_case_messages keeps it tenant-safe; Phase-5 private object metadata",
  ),
  // Audit (V1 is institution-scoped by design)
  directTenant(
    "audit_logs",
    "own institution_id -> institutions(id); V1 audit is institution-scoped",
  ),
];

/** Problem buckets produced by {@link auditTenantOwnership}. */
export interface TenantOwnershipAudit {
  /** Physical table names derived from the schema module. */
  tables: readonly string[];
  /** Schema tables with no registry entry — must always be empty. */
  unclassified: readonly string[];
  /** Registry entries with no matching schema table — stale entries. */
  stale: readonly string[];
  /** Structurally invalid entries (bad class, missing/extra fields, broken chains). */
  invalid: readonly string[];
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Runtime structural validation of one descriptor. Returns a problem message,
 * or null when the descriptor is structurally valid. Chain resolution against
 * the rest of the registry is validated separately.
 */
function describeDescriptorProblem(
  descriptor: TenantOwnershipDescriptor,
): string | null {
  if (!isNonEmpty(descriptor.table)) {
    return "descriptor has no table name";
  }
  if (!TENANT_OWNERSHIP_CLASSES.includes(descriptor.ownership)) {
    return `${descriptor.table}: ownership "${String(
      descriptor.ownership,
    )}" is not a valid classification`;
  }
  if (!isNonEmpty(descriptor.rationale)) {
    return `${descriptor.table}: missing rationale`;
  }

  const isDirect = descriptor.ownership === "DIRECT_TENANT";
  const isTransitive = descriptor.ownership === "TRANSITIVE_TENANT";

  if (isDirect) {
    if (!isNonEmpty(descriptor.institutionColumn)) {
      return `${descriptor.table}: DIRECT_TENANT requires institutionColumn`;
    }
    if (descriptor.parentChain !== undefined) {
      return `${descriptor.table}: DIRECT_TENANT must not declare a parentChain`;
    }
  } else if (isTransitive) {
    if (descriptor.institutionColumn !== undefined) {
      return `${descriptor.table}: TRANSITIVE_TENANT must not declare institutionColumn`;
    }
    if (
      descriptor.parentChain === undefined ||
      descriptor.parentChain.length === 0
    ) {
      return `${descriptor.table}: TRANSITIVE_TENANT requires a non-empty parentChain`;
    }
    for (const hop of descriptor.parentChain) {
      if (
        !isNonEmpty(hop.fromColumn) ||
        !isNonEmpty(hop.toTable) ||
        !isNonEmpty(hop.toColumn)
      ) {
        return `${descriptor.table}: parentChain contains an incomplete hop`;
      }
    }
  } else if (
    descriptor.institutionColumn !== undefined ||
    descriptor.parentChain !== undefined
  ) {
    return `${descriptor.table}: ${descriptor.ownership} must not declare ownership columns or chains`;
  }

  return null;
}

/** Collect Drizzle table values exported by a schema barrel module. */
function collectSchemaTables(
  schemaModule: Record<string, unknown>,
): Map<string, AnyPgTable> {
  const tables = new Map<string, AnyPgTable>();
  for (const value of Object.values(schemaModule)) {
    if (is(value, PgTable)) {
      tables.set(getTableName(value), value);
    }
  }
  return tables;
}

/**
 * Where the institution key for a table lives: the table that stores it and
 * the column that stores it. TENANT_ROOT rows are their own anchor (their id
 * identifies the tenant). Used later to build deterministic RLS expressions.
 */
export interface TenantOwnershipAnchor {
  readonly table: string;
  readonly column: string;
}

/** The institutions table identifies itself by id. */
const TENANT_ROOT_ANCHOR_COLUMN = "id";

const MAX_OWNERSHIP_CHAIN_DEPTH = 10;

/**
 * Compose parent chains until a tenant anchor is reached.
 *
 * A TRANSITIVE descriptor declares the complete hop path from its own table
 * to a tenant-scoped table. Every hop is consumed in order; the final target
 * must itself be classified, and if it is TRANSITIVE its own path continues
 * the walk. Returns the anchor or a problem message for broken, cyclic, or
 * non-tenant-terminated chains.
 */
function walkOwnershipChain(
  start: TenantOwnershipDescriptor,
  byTable: Map<string, TenantOwnershipDescriptor>,
  visited: ReadonlySet<string>,
  origin: string = start.table,
  depth = 0,
): { anchor: TenantOwnershipAnchor } | { problem: string } {
  if (depth > MAX_OWNERSHIP_CHAIN_DEPTH) {
    return { problem: `${origin}: ownership chain is too deep` };
  }

  if (start.ownership === "TENANT_ROOT") {
    return {
      anchor: { table: start.table, column: TENANT_ROOT_ANCHOR_COLUMN },
    };
  }

  if (start.ownership === "DIRECT_TENANT") {
    const column = start.institutionColumn;
    if (!column) {
      return {
        problem: `${start.table}: DIRECT_TENANT without an institution column`,
      };
    }
    return { anchor: { table: start.table, column } };
  }

  if (start.ownership !== "TRANSITIVE_TENANT") {
    return {
      problem: `${origin}: ownership chain ends at ${start.table} (${start.ownership}), which is not tenant-scoped`,
    };
  }

  const chain = start.parentChain;
  if (!chain || chain.length === 0) {
    return { problem: `${start.table}: ownership chain has no hops` };
  }

  const finalHop = chain[chain.length - 1];
  if (!finalHop) {
    return { problem: `${start.table}: ownership chain has no hops` };
  }
  const next = byTable.get(finalHop.toTable);
  if (!next) {
    return {
      problem: `${origin}: parent chain targets ${finalHop.toTable}, which is not classified`,
    };
  }
  if (visited.has(next.table)) {
    return {
      problem: `${origin}: ownership chain cycles at ${next.table}`,
    };
  }

  const nextVisited = new Set<string>(visited);
  nextVisited.add(next.table);
  return walkOwnershipChain(
    next,
    byTable,
    nextVisited,
    origin,
    depth + 1,
  );
}

/**
 * Validate every hop of a transitive chain against the live schema: each
 * `fromColumn` must exist on the table that declares it, and each hop must
 * land on a real column of a real schema table. Returns null when valid.
 */
function describeChainSchemaProblem(
  descriptor: TenantOwnershipDescriptor,
  schemaTables: Map<string, AnyPgTable>,
): string | null {
  if (descriptor.ownership !== "TRANSITIVE_TENANT") {
    return null;
  }
  const chain = descriptor.parentChain ?? [];
  let sourceTable = descriptor.table;

  for (const hop of chain) {
    const source = schemaTables.get(sourceTable);
    if (source && !(hop.fromColumn in getTableColumns(source))) {
      return `${descriptor.table}: parent chain column ${hop.fromColumn} does not exist on the table`;
    }
    const target = schemaTables.get(hop.toTable);
    if (!target) {
      return `${descriptor.table}: parent chain target ${hop.toTable} does not exist in the schema`;
    }
    if (!(hop.toColumn in getTableColumns(target))) {
      return `${descriptor.table}: parent chain target ${hop.toTable}.${hop.toColumn} does not exist in the schema`;
    }
    sourceTable = hop.toTable;
  }

  return null;
}

/**
 * Resolve which table/column holds the institution key for `table`.
 *
 * Returns undefined for unknown, unclassified, invalid, or non-tenant-scoped
 * tables — callers must treat undefined as "no tenant access", never as
 * "global access".
 */
export function resolveTenantOwnershipAnchor(
  table: string,
  registry: readonly TenantOwnershipDescriptor[] = TENANT_OWNERSHIP_REGISTRY,
): TenantOwnershipAnchor | undefined {
  const byTable = new Map<string, TenantOwnershipDescriptor>();
  for (const descriptor of registry) {
    if (describeDescriptorProblem(descriptor) === null && !byTable.has(descriptor.table)) {
      byTable.set(descriptor.table, descriptor);
    }
  }

  const start = byTable.get(table);
  if (!start) {
    return undefined;
  }

  const result = walkOwnershipChain(
    start,
    byTable,
    new Set<string>([start.table]),
  );
  return "anchor" in result ? result.anchor : undefined;
}

/**
 * Compare the registry against the live Drizzle schema module.
 *
 * Returns every problem found; an empty result means full coverage. Derived
 * table names come from the schema package itself, so a new table cannot be
 * added without also deciding its ownership classification.
 */
export function auditTenantOwnership(
  schemaModule: Record<string, unknown>,
  registry: readonly TenantOwnershipDescriptor[] = TENANT_OWNERSHIP_REGISTRY,
): TenantOwnershipAudit {
  const schemaTables = collectSchemaTables(schemaModule);
  const tables = [...schemaTables.keys()].sort();

  const byTable = new Map<string, TenantOwnershipDescriptor>();
  const invalid: string[] = [];

  for (const descriptor of registry) {
    const problem = describeDescriptorProblem(descriptor);
    if (problem) {
      invalid.push(problem);
      continue;
    }
    if (byTable.has(descriptor.table)) {
      invalid.push(`${descriptor.table}: duplicate registry entry`);
      continue;
    }
    byTable.set(descriptor.table, descriptor);
  }

  const unclassified = tables.filter((table) => !byTable.has(table));
  const stale = [...byTable.keys()]
    .filter((table) => !schemaTables.has(table))
    .sort();

  for (const descriptor of byTable.values()) {
    if (!schemaTables.has(descriptor.table)) {
      continue;
    }

    if (descriptor.ownership === "DIRECT_TENANT") {
      const table = schemaTables.get(descriptor.table);
      if (
        table &&
        descriptor.institutionColumn &&
        !(descriptor.institutionColumn in getTableColumns(table))
      ) {
        invalid.push(
          `${descriptor.table}: institutionColumn ${descriptor.institutionColumn} does not exist on the table`,
        );
      }
      continue;
    }

    if (descriptor.ownership === "TRANSITIVE_TENANT") {
      const chainProblem = describeChainSchemaProblem(descriptor, schemaTables);
      if (chainProblem) {
        invalid.push(chainProblem);
        continue;
      }
      const walked = walkOwnershipChain(
        descriptor,
        byTable,
        new Set<string>([descriptor.table]),
      );
      if ("problem" in walked) {
        invalid.push(walked.problem);
      }
    }
  }

  return { tables, unclassified, stale, invalid };
}

/** Look up one table's classification. Returns undefined when unclassified. */
export function getTenantOwnership(
  table: string,
  registry: readonly TenantOwnershipDescriptor[] = TENANT_OWNERSHIP_REGISTRY,
): TenantOwnershipDescriptor | undefined {
  return registry.find((descriptor) => descriptor.table === table);
}

/** True when rows of this class are scoped to a single institution. */
export function isTenantScoped(ownership: TenantOwnershipClass): boolean {
  return TENANT_SCOPED_OWNERSHIP.includes(ownership);
}
