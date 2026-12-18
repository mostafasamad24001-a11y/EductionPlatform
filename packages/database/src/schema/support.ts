import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";

/**
 * Support Requests V2 (Phase 8, Prompt 7) — canonical Support domain.
 *
 * Layer separation (absolute rules):
 *   - a Support Case is durable DOMAIN state (this file);
 *   - Notifications only report case events (notifications table);
 *   - Audit only records privileged mutations (audit_logs);
 *   - conversation lives in support_case_messages, never reconstructed
 *     from Audit rows.
 *
 * Every table carries its own institution_id with composite,
 * tenant-consistent foreign keys (the notification_recipients precedent):
 * direct RLS policies are trivially correct and a cross-tenant row can
 * never be linked. Ownership registry class: DIRECT_TENANT for all five.
 *
 * Append-only history (absolute rule): resolved/closed is NOT deleted.
 * There is no deleted_at anywhere in this domain; messages, attachments
 * and status history are never removed by any lifecycle action.
 */

const SUPPORT_CASE_STATUS_CK = sql`status IN ('open', 'in_progress', 'resolved', 'closed')`;

// ---------------------------------------------------------------------------
// support_cases — the canonical Support Case
// ---------------------------------------------------------------------------

export const support_cases = pgTable(
  "support_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    /** Server-derived requester; stable historical reference (restrict). */
    requester_membership_id: uuid("requester_membership_id").notNull(),
    /** Per-tenant server-generated reference, e.g. SC-000001. Immutable. */
    case_number: varchar("case_number", { length: 20 }).notNull(),
    subject: varchar("subject", { length: 200 }).notNull(),
    /** Server-authoritative lifecycle; no generic client PATCH exists. */
    status: text("status").notNull().default("open"),
    /** Optimistic-concurrency guard for status commands (CAS -> 409). */
    version: integer("version").notNull().default(1),
    /** Set on resolve, cleared on reopen. Non-null => resolved/closed. */
    resolved_at: timestamp("resolved_at", { withTimezone: true }),
    /** Set on close, cleared on reopen. Non-null => closed. */
    closed_at: timestamp("closed_at", { withTimezone: true }),
    /** Last PUBLIC message or status change (never an internal note). */
    last_activity_at: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("support_cases_status_ck", SUPPORT_CASE_STATUS_CK),
    check(
      "support_cases_case_number_len_ck",
      sql`char_length(${table.case_number}) >= 4 AND char_length(${table.case_number}) <= 20`,
    ),
    check(
      "support_cases_subject_len_ck",
      sql`char_length(${table.subject}) >= 1 AND char_length(${table.subject}) <= 200`,
    ),
    check("support_cases_version_ck", sql`${table.version} >= 1`),
    check(
      "support_cases_resolved_at_ck",
      sql`(${table.resolved_at} IS NULL) OR (${table.status} IN ('resolved', 'closed'))`,
    ),
    check(
      "support_cases_closed_at_ck",
      sql`(${table.closed_at} IS NULL) OR (${table.status} = 'closed')`,
    ),
    uniqueIndex("support_cases_institution_id_unique").on(
      table.institution_id,
      table.id,
    ), // Tenant-safe candidate key - target for composite participation FKs
    uniqueIndex("support_cases_institution_case_number_unique").on(
      table.institution_id,
      table.case_number,
    ),
    index("support_cases_requester_idx").on(
      table.institution_id,
      table.requester_membership_id,
      table.created_at.desc(),
    ),
    index("support_cases_staff_queue_idx").on(
      table.institution_id,
      table.status,
      table.last_activity_at.desc(),
    ),
    // Prompt 8: default queue ordering when NO status filter is applied (the
    // staff_queue index cannot serve order-by because status sits in the
    // middle) plus activity date-range filters.
    index("support_cases_institution_last_activity_idx").on(
      table.institution_id,
      table.last_activity_at.desc(),
    ),
    // Prompt 8: createdAt sort allowlist option + created date-range filters.
    index("support_cases_institution_created_idx").on(
      table.institution_id,
      table.created_at.desc(),
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "support_cases_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.requester_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "support_cases_requester_fk",
    }).onDelete("restrict"),
  ],
);

export type SupportCase = typeof support_cases.$inferSelect;
export type NewSupportCase = typeof support_cases.$inferInsert;

// ---------------------------------------------------------------------------
// support_case_number_counters — per-tenant atomic case-number sequence
// ---------------------------------------------------------------------------

export const support_case_number_counters = pgTable(
  "support_case_number_counters",
  {
    institution_id: uuid("institution_id").primaryKey(),
    /** Monotonic per-tenant counter; incremented with ON CONFLICT DO UPDATE. */
    last_number: integer("last_number").notNull().default(0),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "support_case_number_counters_institution_fk",
    }).onDelete("restrict"),
  ],
);

export type SupportCaseNumberCounter = typeof support_case_number_counters.$inferSelect;

// ---------------------------------------------------------------------------
// support_case_messages — public replies + internal notes (typed visibility)
// ---------------------------------------------------------------------------

export const support_case_messages = pgTable(
  "support_case_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    case_id: uuid("case_id").notNull(),
    /** Server-derived author. No client authorId, ever. */
    author_membership_id: uuid("author_membership_id").notNull(),
    /**
     * Server-owned typed visibility. The requester reply route has no
     * visibility parameter at all; only the staff internal-note route
     * writes 'internal'. Requester projections never read internal rows.
     */
    visibility: text("visibility").notNull().default("public"),
    body: text("body").notNull(),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("support_case_messages_visibility_ck", sql`visibility IN ('public', 'internal')`),
    check(
      "support_case_messages_body_len_ck",
      sql`char_length(${table.body}) >= 1 AND char_length(${table.body}) <= 5000`,
    ),
    uniqueIndex("support_case_messages_institution_id_unique").on(
      table.institution_id,
      table.id,
    ), // Tenant-safe candidate key - target for the attachments composite FK
    index("support_case_messages_case_idx").on(
      table.institution_id,
      table.case_id,
      table.created_at,
      table.id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "support_case_messages_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.case_id],
      foreignColumns: [support_cases.institution_id, support_cases.id],
      name: "support_case_messages_case_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.author_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "support_case_messages_author_fk",
    }).onDelete("restrict"),
  ],
);

export type SupportCaseMessage = typeof support_case_messages.$inferSelect;
export type NewSupportCaseMessage = typeof support_case_messages.$inferInsert;

// ---------------------------------------------------------------------------
// support_case_status_history — requester-safe lifecycle history (append-only)
// ---------------------------------------------------------------------------

export const support_case_status_history = pgTable(
  "support_case_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    case_id: uuid("case_id").notNull(),
    from_status: text("from_status"),
    to_status: text("to_status").notNull(),
    actor_membership_id: uuid("actor_membership_id").notNull(),
    occurred_at: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "support_case_status_history_from_ck",
      sql`(${table.from_status} IS NULL) OR (${table.from_status} IN ('open', 'in_progress', 'resolved', 'closed'))`,
    ),
    check("support_case_status_history_to_ck", SUPPORT_CASE_STATUS_CK),
    // Existing tenant composite unique index from migration 0058.
    uniqueIndex("support_case_status_history_institution_id_id_unique").on(table.institution_id, table.id),
    index("support_case_status_history_case_idx").on(
      table.institution_id,
      table.case_id,
      table.occurred_at,
      table.id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "support_case_status_history_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.case_id],
      foreignColumns: [support_cases.institution_id, support_cases.id],
      name: "support_case_status_history_case_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.actor_membership_id],
      foreignColumns: [institution_memberships.institution_id, institution_memberships.id],
      name: "support_case_status_history_actor_fk",
    }).onDelete("restrict"),
  ],
);

export type SupportCaseStatusHistory = typeof support_case_status_history.$inferSelect;
export type NewSupportCaseStatusHistory = typeof support_case_status_history.$inferInsert;

// ---------------------------------------------------------------------------
// support_case_attachments — Phase-5 generalized private storage relation
// ---------------------------------------------------------------------------

export const support_case_attachments = pgTable(
  "support_case_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    /** Attachment belongs to a MESSAGE (message-level provenance). */
    message_id: uuid("message_id").notNull(),
    /** Server-generated object key; never accepted as an authority from a client. */
    object_key: varchar("object_key", { length: 500 }).notNull(),
    original_filename: varchar("original_filename", { length: 255 }).notNull(),
    content_type: varchar("content_type", { length: 100 }).notNull(),
    /** Server-observed byte size (client report is never authoritative). */
    byte_size: integer("byte_size").notNull(),
    /** SHA-256 of the canonical object bytes, observed by the server. */
    content_sha256: text("content_sha256"),
    created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("support_case_attachments_institution_id_id_unique").on(table.institution_id, table.id),
    check("support_case_attachments_byte_size_ck", sql`${table.byte_size} >= 1 AND ${table.byte_size} <= 5242880`),
    check("support_case_attachments_sha256_check", sql`${table.content_sha256} IS NULL OR ${table.content_sha256} ~ '^[a-f0-9]{64}$'`),
    check(
      "support_case_attachments_filename_len_ck",
      sql`char_length(${table.original_filename}) >= 1 AND char_length(${table.original_filename}) <= 255`,
    ),
    /** One link per stored object — duplicate finalize can never double-link. */
    uniqueIndex("support_case_attachments_object_key_unique").on(
      table.institution_id,
      table.object_key,
    ),
    index("support_case_attachments_message_idx").on(
      table.institution_id,
      table.message_id,
    ),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "support_case_attachments_institution_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.institution_id, table.message_id],
      foreignColumns: [support_case_messages.institution_id, support_case_messages.id],
      name: "support_case_attachments_message_fk",
    }).onDelete("restrict"),
  ],
);

export type SupportCaseAttachment = typeof support_case_attachments.$inferSelect;
export type NewSupportCaseAttachment = typeof support_case_attachments.$inferInsert;
