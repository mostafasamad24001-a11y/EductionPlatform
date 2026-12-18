/**
 * Frozen V1 metadata allowlist — plan §10 (29 families for 82 events; the
 * 28th family, `institution_config`, was added by Phase 3 — Prompt 1; the
 * 29th family, `institution`, was added by Phase 3 — Prompt 3; the 30th
 * family, `calendar_event`, was added by Phase 4 — Prompt 4; the 31st
 * family, `support_case`, was added by Phase 8 — Prompt 7).
 *
 * Two enforcement layers:
 * 1. Builders construct only family-approved keys (explicit construction,
 *    never a generic object spread of request/body/input).
 * 2. The central writer sanitizes every payload per family through
 *    FAMILY_METADATA_ALLOWLIST before persistence (fail closed).
 *
 * NOT allowed anywhere: questionText, choiceText, score / before-after grade
 * values, raw bodies, answer content, uploaded binary, auth tokens,
 * full invitation email.
 */

import type { AuditLogAction } from "@education-template/shared";

/** Mask an email for audit metadata: "john.doe@example.com" -> "j***@example.com". */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  return `${email.charAt(0)}***${email.slice(at)}`;
}

/** Plan §10 — allowed metadata fields per family (keyed by action prefix). */
export const FAMILY_METADATA_ALLOWLIST: Readonly<Record<string, ReadonlySet<string>>> = {
  announcement: new Set(["title", "targetAudience"]),
  assessment: new Set(["title", "type", "totalPoints"]),
  assessment_question: new Set(["questionType", "order"]),
  assessment_choice: new Set(["isCorrect", "order"]),
  assessment_attempt: new Set(["assessmentId", "status", "startedAt"]),
  assignment: new Set(["title", "type", "dueDate"]),
  attendance: new Set(["sessionId", "status", "recordedAt"]),
  content_item: new Set(["title", "type", "status"]),
  content_attachment: new Set(["fileName", "fileSize", "mimeType"]),
  grade_item: new Set(["title", "type", "maxScore"]),
  grade_entry: new Set(["gradeItemId", "offeringEnrollmentId", "enrollmentId", "feedback"]),
  academic_year: new Set(["name", "startDate", "endDate"]),
  academic_term: new Set(["name", "startDate", "endDate"]),
  academic_program: new Set(["name", "code"]),
  academic_level: new Set(["name", "level"]),
  academic_cohort: new Set(["name", "size"]),
  academic_enrollment: new Set(["studentId", "cohortId", "status"]),
  subject: new Set(["name", "code"]),
  subject_offering: new Set(["subjectId", "academicYearId"]),
  offering_enrollment: new Set(["studentId", "subjectOfferingId"]),
  teaching_assignment: new Set(["membershipId", "subjectOfferingId"]),
  scheduled_session: new Set(["title", "startAt", "endAt"]),
  recurrence_rule: new Set(["frequency", "startDate", "endDate"]),
  session_type: new Set(["name", "color"]),
  room: new Set(["name", "capacity"]),
  invitation: new Set(["maskedEmail", "status"]),
  notification: new Set(["type", "sourceType"]),
  institution_config: new Set(["changedSections"]),
  institution: new Set(["reason", "previousStatus", "newStatus"]),
  calendar_event: new Set(["title", "eventType"]),
  // Support V2 (Phase 8, Prompt 7): ids + status + case reference only.
  // Message bodies, internal notes, requester contact data, attachment
  // filenames and object keys are deliberately NEVER audit-persisted.
  support_case: new Set([
    "caseNumber",
    "status",
    "fromStatus",
    "toStatus",
    "visibility",
    "attachmentCount",
  ]),
};

const SENSITIVE_METADATA_KEY_PARTS = [
  "password",
  "token",
  "secret",
  "authorization",
  "cookie",
  "csrf",
  "jwt",
  "apikey",
  "api-key",
  "signedurl",
  "signature",
  "verifier",
  "credential",
  "privatekey",
  "sessionid",
  "servicerole",
  "service-role",
  "clientsecret",
  "client-secret",
  "accesskey",
  "access-key",
] as const;

export function isSensitiveAuditMetadataKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return SENSITIVE_METADATA_KEY_PARTS.some((part) => normalized.includes(part));
}

function sanitizeAuditMetadataValue(value: unknown): unknown {
  if (typeof value === "string") return value.slice(0, 1000);
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean" || value === null) return value;
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(
      (item): item is string | number | boolean | null =>
        item === null ||
        typeof item === "boolean" ||
        (typeof item === "string") ||
        (typeof item === "number" && Number.isFinite(item)),
    )
    .slice(0, 50)
    .map((item) => (typeof item === "string" ? item.slice(0, 1000) : item));
}

/**
 * Per-family allowlist sanitizer (central writer enforcement, fail closed).
 * Unknown families and unknown fields are dropped entirely.
 */
export function sanitizeMetadata(
  action: AuditLogAction | string,
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (
    metadata === null ||
    metadata === undefined ||
    typeof metadata !== "object" ||
    Array.isArray(metadata) ||
    Object.prototype.toString.call(metadata) !== "[object Object]"
  ) return null;
  const family = action.split(".")[0] ?? "";
  const allowed = FAMILY_METADATA_ALLOWLIST[family];
  if (!allowed) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!allowed.has(key) || isSensitiveAuditMetadataKey(key)) continue;
    const sanitized = sanitizeAuditMetadataValue(value);
    if (sanitized !== undefined) out[key] = sanitized;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function announcementMetadata(
  title?: string,
): Record<string, unknown> | null {
  if (!title) return null;
  return { title };
}

export function assessmentMetadata(
  title?: string,
): Record<string, unknown> | null {
  if (!title) return null;
  return { title };
}

export function assessmentQuestionMetadata(
  questionNumber?: number,
): Record<string, unknown> | null {
  if (questionNumber === undefined) return null;
  return { order: questionNumber };
}

export function assessmentChoiceMetadata(
  choiceIndex?: number,
): Record<string, unknown> | null {
  if (choiceIndex === undefined) return null;
  return { order: choiceIndex };
}

export function assessmentAttemptMetadata(
  assessmentId?: string,
): Record<string, unknown> | null {
  if (!assessmentId) return null;
  return { assessmentId };
}

export function assignmentMetadata(
  title?: string,
): Record<string, unknown> | null {
  if (!title) return null;
  return { title };
}

export function attendanceMetadata(
  scheduledSessionId?: string,
  status?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (scheduledSessionId) m.sessionId = scheduledSessionId;
  if (status) m.status = status;
  return Object.keys(m).length > 0 ? m : null;
}

export function contentItemMetadata(
  title?: string,
): Record<string, unknown> | null {
  if (!title) return null;
  return { title };
}

export function contentAttachmentMetadata(
  fileName?: string,
  contentType?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (fileName) m.fileName = fileName;
  if (contentType) m.mimeType = contentType;
  return Object.keys(m).length > 0 ? m : null;
}

export function gradeItemMetadata(
  name?: string,
  maxPoints?: number,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (name) m.title = name;
  if (maxPoints !== undefined) m.maxScore = maxPoints;
  return Object.keys(m).length > 0 ? m : null;
}

export function gradeEntryMetadata(
  gradeItemId?: string,
  offeringEnrollmentId?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (gradeItemId) m.gradeItemId = gradeItemId;
  if (offeringEnrollmentId) m.offeringEnrollmentId = offeringEnrollmentId;
  return Object.keys(m).length > 0 ? m : null;
}

export function gradeEntryFeedbackMetadata(
  feedback?: string,
): Record<string, unknown> | null {
  if (!feedback) return null;
  return { feedback };
}

export function academicEntityMetadata(
  name?: string,
): Record<string, unknown> | null {
  if (!name) return null;
  return { name };
}

export function enrollmentMetadata(
  status?: string,
): Record<string, unknown> | null {
  if (!status) return null;
  return { status };
}

export function subjectMetadata(
  name?: string,
  code?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (name) m.name = name;
  if (code) m.code = code;
  return Object.keys(m).length > 0 ? m : null;
}

export function subjectOfferingMetadata(
  subjectId?: string,
  academicYearId?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (subjectId) m.subjectId = subjectId;
  if (academicYearId) m.academicYearId = academicYearId;
  return Object.keys(m).length > 0 ? m : null;
}

export function offeringEnrollmentMetadata(
  subjectOfferingId?: string,
): Record<string, unknown> | null {
  if (!subjectOfferingId) return null;
  return { subjectOfferingId };
}

export function teachingAssignmentMetadata(
  membershipId?: string | null,
  subjectOfferingId?: string | null,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (membershipId) m.membershipId = membershipId;
  if (subjectOfferingId) m.subjectOfferingId = subjectOfferingId;
  return Object.keys(m).length > 0 ? m : null;
}

export function scheduledSessionMetadata(
  title?: string,
  startTime?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (title) m.title = title;
  if (startTime) m.startAt = startTime;
  return Object.keys(m).length > 0 ? m : null;
}

export function recurrenceRuleMetadata(
  frequency?: string,
): Record<string, unknown> | null {
  if (!frequency) return null;
  return { frequency };
}

export function roomMetadata(
  name?: string,
): Record<string, unknown> | null {
  if (!name) return null;
  return { name };
}

export function sessionTypeMetadata(
  name?: string,
): Record<string, unknown> | null {
  if (!name) return null;
  return { name };
}

/**
 * Invitation metadata — plan §10 allows `maskedEmail` (and `status`) only.
 * The full invitation email is never persisted.
 */
export function invitationMetadata(
  email?: string,
): Record<string, unknown> | null {
  if (!email) return null;
  return { maskedEmail: maskEmail(email) };
}

export function notificationMetadata(): Record<string, unknown> | null {
  return null;
}

/**
 * Institution configuration metadata — only the NAMES of the sections that
 * changed are recorded. Setting values (colours, emails, URLs, flags) are
 * deliberately never persisted in the audit trail.
 */
export function institutionConfigMetadata(
  changedSections: readonly string[],
): Record<string, unknown> | null {
  if (changedSections.length === 0) return null;
  return { changedSections: [...changedSections] };
}

/**
 * Institution lifecycle metadata — reason is stored here (audit trail only),
 * never in institution responses. Statuses are the lifecycle transitions.
 */
export function institutionLifecycleMetadata(
  reason: string,
  previousStatus: string,
  newStatus: string,
): Record<string, unknown> {
  return { reason, previousStatus, newStatus };
}

/**
 * Calendar event metadata — the event title and its closed-set event type.
 * Temporal fields (dates/instants) and academic associations are
 * deliberately not duplicated into the audit metadata; the audit row
 * already records the target entity and timestamp.
 */
export function calendarEventMetadata(
  title?: string,
  eventType?: string,
): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (title) m.title = title;
  if (eventType) m.eventType = eventType;
  return Object.keys(m).length > 0 ? m : null;
}

/**
 * Academic year rollover metadata — safe summary of the rollover outcome.
 */
export function academicYearAuditMetadata(params: {
  sourceAcademicYearId: string;
  destinationAcademicYearId: string;
  cohortsProgressed: number;
  cohortsGraduated: number;
  offeringsCreated: number;
  offeringsReused: number;
}): Record<string, unknown> {
  return {
    sourceAcademicYearId: params.sourceAcademicYearId,
    destinationAcademicYearId: params.destinationAcademicYearId,
    cohortsProgressed: params.cohortsProgressed,
    cohortsGraduated: params.cohortsGraduated,
    offeringsCreated: params.offeringsCreated,
    offeringsReused: params.offeringsReused,
  };
}

/**
 * Support V2 metadata — ids, the case reference, status transitions and
 * attachment COUNTS only. Message bodies, internal notes, subjects of
 * replies, requester contact data and object keys are deliberately never
 * persisted here (family allowlist: `support_case`).
 */
export function supportCaseAuditMetadata(params: {
  caseNumber?: string;
  status?: string;
  fromStatus?: string;
  toStatus?: string;
  visibility?: string;
  attachmentCount?: number;
}): Record<string, unknown> | null {
  const m: Record<string, unknown> = {};
  if (params.caseNumber) m.caseNumber = params.caseNumber;
  if (params.status) m.status = params.status;
  if (params.fromStatus) m.fromStatus = params.fromStatus;
  if (params.toStatus) m.toStatus = params.toStatus;
  if (params.visibility) m.visibility = params.visibility;
  if (params.attachmentCount !== undefined) m.attachmentCount = params.attachmentCount;
  return Object.keys(m).length > 0 ? m : null;
}
