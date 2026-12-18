import { z } from "zod";

/**
 * Audit Log V1 — shared Zod schemas for request/response validation.
 *
 * Read-only admin access. Institution-scoped.
 * All events are append-only; no UPDATE or DELETE.
 *
 * Actor model: actor_membership_id (tenant actors) OR
 * actor_platform_administrator_id (platform lifecycle actions); exactly one
 * present. Frozen V1 resource types: 31 entity types (28 V1 +
 * institution_config + institution + calendar_event).
 * Frozen V1 action catalog: 85 actions (77 V1 + institution_config.update +
 * 4 institution lifecycle + academic_year.rollover.completed +
 * 3 calendar_event lifecycle actions).
 */

// --- Enums ---

export const auditLogActionSchema = z.enum([
  "announcement.create",
  "announcement.update",
  "announcement.publish",
  "announcement.archive",
  "announcement.delete",
  "assessment.create",
  "assessment.update",
  "assessment.delete",
  "assessment_question.create",
  "assessment_question.update",
  "assessment_question.delete",
  "assessment_question.reorder",
  "assessment_choice.create",
  "assessment_choice.update",
  "assessment_choice.delete",
  "assessment_attempt.start",
  "assessment_attempt.save_answers",
  "assessment_attempt.submit",
  "assignment.create",
  "assignment.update",
  "assignment.delete",
  "assignment.submit",
  "attendance.record",
  "content_item.create",
  "content_item.update",
  "content_item.publish",
  "content_item.archive",
  "content_attachment.create",
  "content_attachment.confirm",
  "grade_item.create",
  "grade_item.update",
  "grade_item.delete",
  "grade_item.sync",
  "grade_entry.save",
  "grade_entry.update",
  "academic_year.create",
  "academic_year.update",
  "academic_year.delete",
  "academic_term.create",
  "academic_term.update",
  "academic_term.delete",
  "academic_program.create",
  "academic_program.update",
  "academic_program.delete",
  "academic_level.create",
  "academic_level.update",
  "academic_level.delete",
  "academic_cohort.create",
  "academic_cohort.update",
  "academic_cohort.delete",
  "academic_enrollment.create",
  "academic_enrollment.update",
  "academic_enrollment.delete",
  "subject.create",
  "subject.update",
  "subject.delete",
  "subject_offering.create",
  "subject_offering.update",
  "subject_offering.delete",
  "offering_enrollment.create",
  "offering_enrollment.update",
  "offering_enrollment.delete",
  "teaching_assignment.create",
  "teaching_assignment.delete",
  "scheduled_session.create",
  "scheduled_session.update",
  "scheduled_session.delete",
  "recurrence_rule.create",
  "session_type.create",
  "session_type.update",
  "room.create",
  "room.update",
  "invitation.create",
  "invitation.revoke",
  "invitation.reissue",
  "notification.mark_read",
  "notification.mark_all_read",
  "institution_config.update",
  "institution.create",
  "institution.suspended",
  "institution.reactivated",
  "institution.archived",
  "academic_year.rollover.completed",
  "calendar_event.create",
  "calendar_event.update",
  "calendar_event.delete",
  "support_case.create",
  "support_case.reply",
  "support_case.internal_note",
  "support_case.status_change",
  "support_case.attachment_access",
] as const);

export type AuditLogAction = z.infer<typeof auditLogActionSchema>;

export const auditLogResourceTypeSchema = z.enum([
  "announcement",
  "assessment",
  "assessment_question",
  "assessment_choice",
  "assessment_attempt",
  "assignment",
  "assignment_submission",
  "attendance_record",
  "content_item",
  "content_attachment",
  "grade_item",
  "grade_entry",
  "academic_year",
  "academic_term",
  "academic_program",
  "academic_level",
  "academic_cohort",
  "academic_enrollment",
  "subject",
  "subject_offering",
  "offering_enrollment",
  "teaching_assignment",
  "scheduled_session",
  "recurrence_rule",
  "session_type",
  "room",
  "invitation",
  "notification",
  "institution_config",
  "institution",
  "calendar_event",
  "support_case",
] as const);

export type AuditLogResourceType = z.infer<typeof auditLogResourceTypeSchema>;

// --- Response schemas ---

export const auditLogEntrySchema = z.object({
  id: z.string().guid(),
  institutionId: z.string().guid(),
  actorMembershipId: z.string().guid().nullable(),
  actorDisplayName: z.string().nullable(),
  actorRoles: z.array(z.string()),
  action: auditLogActionSchema,
  targetEntity: auditLogResourceTypeSchema,
  targetEntityId: z.string().guid().nullable(),
  targetLabel: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string().datetime(),
});

export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;

// --- List query ---

export const listAuditLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
  action: auditLogActionSchema.optional(),
  resourceType: auditLogResourceTypeSchema.optional(),
  actorMembershipId: z.string().guid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

// --- List response ---

export const auditLogListResponseSchema = z.object({
  entries: z.array(auditLogEntrySchema),
  nextCursor: z.string().nullable(),
});

export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>;

// --- Params ---

export const auditLogIdParamsSchema = z.object({
  auditLogId: z.string().guid(),
});

export type AuditLogIdParams = z.infer<typeof auditLogIdParamsSchema>;

// --- Cursor payload (base64-encoded JSON inside nextCursor) ---

export const auditLogCursorPayloadSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().guid(),
});

export type AuditLogCursorPayload = z.infer<typeof auditLogCursorPayloadSchema>;
