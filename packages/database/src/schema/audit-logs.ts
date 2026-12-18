import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { institutions } from "./institutions.js";
import { institution_memberships } from "./institution-memberships.js";
import { platform_administrators } from "./platform-administrators.js";

/**
 * Audit Logs — append-only, institution-scoped compliance event store.
 *
 * Every state-changing mutation produces exactly one row.
 * Records are never updated or deleted (append-only enforced by trigger).
 *
 * Composite FK ensures actor_membership_id belongs to the same institution.
 * Actor model: actor_membership_id (tenant actors) OR
 * actor_platform_administrator_id (platform lifecycle actions). Exactly one
 * must be present (CHECK enforced below); the composite FK passes NULL under
 * MATCH SIMPLE semantics.
 */
export const audit_logs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    institution_id: uuid("institution_id").notNull(),
    actor_membership_id: uuid("actor_membership_id"),
    actor_platform_administrator_id: uuid("actor_platform_administrator_id"),
    actor_display_name: text("actor_display_name"),
    actor_roles: text("actor_roles").array().notNull(),
    action: varchar("action", { length: 100 }).notNull(),
    target_entity: varchar("target_entity", { length: 50 }).notNull(),
    target_entity_id: uuid("target_entity_id"),
    target_label: varchar("target_label", { length: 255 }),
    metadata: jsonb("metadata"),
    created_at: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Composite index for keyset pagination: tenant + timestamp + id ordering
    index("audit_logs_institution_timestamp_idx").on(
      table.institution_id,
      table.created_at.desc(),
      table.id.desc(),
    ),
    // Index for action-filtered keyset pagination (filter prefix + keyset order)
    index("audit_logs_institution_action_idx").on(
      table.institution_id,
      table.action,
      table.created_at.desc(),
      table.id.desc(),
    ),
    // Index for actor-filtered keyset pagination (filter prefix + keyset order)
    index("audit_logs_institution_actor_idx").on(
      table.institution_id,
      table.actor_membership_id,
      table.created_at.desc(),
      table.id.desc(),
    ),
    // Index for target entity filtering with timestamp ordering
    index("audit_logs_institution_target_entity_idx").on(
      table.institution_id,
      table.target_entity,
      table.created_at.desc(),
      table.id.desc(),
    ),
    // Foreign key: institution_id → institutions(id)
  uniqueIndex("audit_logs_institution_id_id_unique").on(table.institution_id, table.id),
    foreignKey({
      columns: [table.institution_id],
      foreignColumns: [institutions.id],
      name: "audit_logs_institution_fk",
    }).onDelete("restrict"),
    // Composite FK: (institution_id, actor_membership_id) → institution_memberships(institution_id, id)
    foreignKey({
      columns: [table.institution_id, table.actor_membership_id],
      foreignColumns: [
        institution_memberships.institution_id,
        institution_memberships.id,
      ],
      name: "audit_logs_actor_fk",
    }).onDelete("restrict"),
    // Foreign key: actor_platform_administrator_id → platform_administrators(id)
    foreignKey({
      columns: [table.actor_platform_administrator_id],
      foreignColumns: [platform_administrators.id],
      name: "audit_logs_platform_actor_fk",
    }).onDelete("restrict"),
    // CHECK: at least one actor is present (tenant membership OR platform admin)
    check(
      "audit_logs_actor_present_check",
      sql`(${table.actor_membership_id} IS NOT NULL OR ${table.actor_platform_administrator_id} IS NOT NULL)`,
    ),
    // CHECK: action values from frozen V1 catalog
    check(
      "audit_logs_action_check",
      sql`${table.action} IN (${sql.join([
        sql`'announcement.create'`,
        sql`'announcement.update'`,
        sql`'announcement.publish'`,
        sql`'announcement.archive'`,
        sql`'announcement.delete'`,
        sql`'assessment.create'`,
        sql`'assessment.update'`,
        sql`'assessment.delete'`,
        sql`'assessment_question.create'`,
        sql`'assessment_question.update'`,
        sql`'assessment_question.delete'`,
        sql`'assessment_question.reorder'`,
        sql`'assessment_choice.create'`,
        sql`'assessment_choice.update'`,
        sql`'assessment_choice.delete'`,
        sql`'assessment_attempt.start'`,
        sql`'assessment_attempt.save_answers'`,
        sql`'assessment_attempt.submit'`,
        sql`'assignment.create'`,
        sql`'assignment.update'`,
        sql`'assignment.delete'`,
        sql`'assignment.submit'`,
        sql`'attendance.record'`,
        sql`'content_item.create'`,
        sql`'content_item.update'`,
        sql`'content_item.publish'`,
        sql`'content_item.archive'`,
        sql`'content_attachment.create'`,
        sql`'content_attachment.confirm'`,
        sql`'grade_item.create'`,
        sql`'grade_item.update'`,
        sql`'grade_item.delete'`,
        sql`'grade_item.sync'`,
        sql`'grade_entry.save'`,
        sql`'grade_entry.update'`,
        sql`'academic_year.create'`,
        sql`'academic_year.update'`,
        sql`'academic_year.delete'`,
        sql`'academic_term.create'`,
        sql`'academic_term.update'`,
        sql`'academic_term.delete'`,
        sql`'academic_program.create'`,
        sql`'academic_program.update'`,
        sql`'academic_program.delete'`,
        sql`'academic_level.create'`,
        sql`'academic_level.update'`,
        sql`'academic_level.delete'`,
        sql`'academic_cohort.create'`,
        sql`'academic_cohort.update'`,
        sql`'academic_cohort.delete'`,
        sql`'academic_enrollment.create'`,
        sql`'academic_enrollment.update'`,
        sql`'academic_enrollment.delete'`,
        sql`'subject.create'`,
        sql`'subject.update'`,
        sql`'subject.delete'`,
        sql`'subject_offering.create'`,
        sql`'subject_offering.update'`,
        sql`'subject_offering.delete'`,
        sql`'offering_enrollment.create'`,
        sql`'offering_enrollment.update'`,
        sql`'offering_enrollment.delete'`,
        sql`'teaching_assignment.create'`,
        sql`'teaching_assignment.delete'`,
        sql`'scheduled_session.create'`,
        sql`'scheduled_session.update'`,
        sql`'scheduled_session.delete'`,
        sql`'recurrence_rule.create'`,
        sql`'session_type.create'`,
        sql`'session_type.update'`,
        sql`'room.create'`,
        sql`'room.update'`,
        sql`'invitation.create'`,
        sql`'invitation.revoke'`,
        sql`'invitation.reissue'`,
        sql`'notification.mark_read'`,
        sql`'notification.mark_all_read'`,
        sql`'institution_config.update'`,
        sql`'institution.create'`,
        sql`'institution.suspended'`,
        sql`'institution.reactivated'`,
        sql`'institution.archived'`,
        sql`'calendar_event.create'`,
        sql`'calendar_event.update'`,
        sql`'calendar_event.delete'`,
      ], sql`, `)})`,
    ),
    // CHECK: target_entity_id nullability rule for bulk vs singular events
    check(
      "audit_logs_target_entity_id_check",
      sql`(${table.action} = 'notification.mark_all_read' AND ${table.target_entity_id} IS NULL) OR (${table.action} != 'notification.mark_all_read' AND ${table.target_entity_id} IS NOT NULL)`,
    ),
    // CHECK: target_entity values from frozen V1 resource type catalog
    check(
      "audit_logs_target_entity_check",
      sql`${table.target_entity} IN (${sql.join([
        sql`'announcement'`,
        sql`'assessment'`,
        sql`'assessment_question'`,
        sql`'assessment_choice'`,
        sql`'assessment_attempt'`,
        sql`'assignment'`,
        sql`'assignment_submission'`,
        sql`'attendance_record'`,
        sql`'content_item'`,
        sql`'content_attachment'`,
        sql`'grade_item'`,
        sql`'grade_entry'`,
        sql`'academic_year'`,
        sql`'academic_term'`,
        sql`'academic_program'`,
        sql`'academic_level'`,
        sql`'academic_cohort'`,
        sql`'academic_enrollment'`,
        sql`'subject'`,
        sql`'subject_offering'`,
        sql`'offering_enrollment'`,
        sql`'teaching_assignment'`,
        sql`'scheduled_session'`,
        sql`'recurrence_rule'`,
        sql`'session_type'`,
        sql`'room'`,
        sql`'invitation'`,
        sql`'notification'`,
        sql`'institution_config'`,
        sql`'institution'`,
        sql`'calendar_event'`,
      ], sql`, `)})`,
    ),
  ],
);

export type AuditLog = typeof audit_logs.$inferSelect;
export type NewAuditLog = typeof audit_logs.$inferInsert;
