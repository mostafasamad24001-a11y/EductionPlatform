import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq, sql, and, inArray } from "drizzle-orm";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
  uniqueEmail,
} from "@education-template/database/tests/helpers";
import {
  audit_logs,
  institutions,
  application_users,
  institution_memberships,
  academic_years,
  academic_terms,
  academic_programs,
  academic_levels,
  academic_cohorts,
  academic_enrollments,
  subjects,
  subject_offerings,
  offering_enrollments,
  teaching_assignments,
  assessments,
  assessment_questions,
  assessment_question_choices,
  assessment_attempts,
  assessment_attempt_answers,
  assessment_attempt_answer_choices,
  assignments,
  assignment_submissions,
  announcements,
  scheduled_sessions,
  scheduled_session_teachers,
  scheduled_session_recurrence_rules,
  scheduled_session_recurrence_rule_weekdays,
  scheduled_session_recurrence_rule_teachers,
  rooms,
  session_types,
  invitations,
  notifications,
  notification_recipients,
  content_items,
  content_attachments,
  grade_items,
  grade_entries,
  grade_entry_history,
  attendance_records,
} from "@education-template/database/schema";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { FAMILY_METADATA_ALLOWLIST } from "./audit-log.metadata.js";
import {
  cleanupDisposableAuthUsersFromDb,
  createTrustedRequestDbProxy,
  insertDisposableAuthUser,
  type TrustedRequestIdentity,
} from "../../test-helpers/live-db.fixture.js";

let db: PostgresJsDatabase<typeof schema>;
let trustedDb: PostgresJsDatabase<typeof schema>;
let useTrustedDb = false;

const { trustedIdentity } = vi.hoisted(() => ({
  trustedIdentity: { current: null as TrustedRequestIdentity | null },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => (useTrustedDb ? trustedDb : db),
  closeDb: vi.fn(),
}));

const mockStorageAdapter = {
  createObjectKey: vi.fn().mockImplementation(() => `test/${randomUuid()}.bin`),
  createSignedUploadUrl: vi.fn().mockResolvedValue({
    uploadUrl: "https://storage.example.com/upload",
    expiresAt: new Date(Date.now() + 7200_000).toISOString(),
    requiredHeaders: {},
  }),
  createSignedDownloadUrl: vi.fn().mockResolvedValue({
    url: "https://storage.example.com/download",
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
  }),
  statObject: vi.fn().mockResolvedValue({ exists: true, byteSize: 1024, contentType: "application/pdf" }),
  readObjectPrefix: vi.fn().mockResolvedValue(
    new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
  ),
  readObjectIntegrity: vi.fn().mockResolvedValue({
    sha256: "b".repeat(64), byteSize: 1024, contentType: "application/pdf",
    prefix: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
  }),
  deleteObject: vi.fn().mockResolvedValue(undefined),
};
vi.mock("../content/content-storage.js", () => ({
  contentStorageAdapter: mockStorageAdapter,
}));

const { announcementManagementService } = await import(
  "../announcements/announcement.service.js"
);
const { assessmentManagementService } = await import(
  "../assessments/assessment-management.service.js"
);
const { questionManagementService } = await import(
  "../assessments/assessment-question.service.js"
);
const { attemptService } = await import(
  "../assessments/assessment-attempt.service.js"
);
const { assignmentManagementService } = await import(
  "../assignments/assignment-management.service.js"
);
const { attendanceService } = await import(
  "../attendance/attendance.service.js"
);
const { contentManagementService } = await import(
  "../content/content.service.js"
);
const { contentUploadService } = await import(
  "../content/content-upload.service.js"
);
const { createGradeItem } = await import(
  "../grades/grade-item.create.service.js"
);
const { patchGradeItem, deleteGradeItem } = await import(
  "../grades/grade-item.lifecycle.service.js"
);
const { syncGradeItemEntries } = await import(
  "../grades/grade-sync.service.js"
);
const { saveSingleGradeEntry } = await import(
  "../grades/grade-entry.service.js"
);
const { saveBulkGradeEntries } = await import(
  "../grades/grade-entry.service.js"
);
const { academicYearService } = await import(
  "../academic-years/academic-year.service.js"
);
const { academicTermService } = await import(
  "../academic-terms/academic-term.service.js"
);
const { academicProgramService } = await import(
  "../academic-programs/academic-program.service.js"
);
const { academicLevelService } = await import(
  "../academic-levels/academic-level.service.js"
);
const { academicCohortService } = await import(
  "../academic-cohorts/academic-cohort.service.js"
);
const { academicEnrollmentService } = await import(
  "../academic-enrollments/academic-enrollment.service.js"
);
const { subjectService } = await import("../subjects/subject.service.js");
const { subjectOfferingService } = await import(
  "../subject-offerings/subject-offering.service.js"
);
const { offeringEnrollmentService } = await import(
  "../offering-enrollments/offering-enrollment.service.js"
);
const { teachingAssignmentService } = await import(
  "../teaching-assignments/teaching-assignment.service.js"
);
const { scheduledSessionService } = await import(
  "../scheduled-sessions/scheduled-session.service.js"
);
const { recurrenceService } = await import(
  "../scheduled-sessions/recurrence.service.js"
);
const { roomService } = await import("../rooms/room.service.js");
const { sessionTypeService } = await import(
  "../session-types/session-type.service.js"
);
const { invitationService } = await import(
  "../invitations/invitation.service.js"
);
const notificationService = await import(
  "../notification/notification.service.js"
);

const institutionIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const authUserIds: string[] = [];
const membershipAuthSubjects = new Map<string, string>();

beforeAll(() => {
  db = getTestDb();
  trustedDb = createTrustedRequestDbProxy(
    db,
    () => {
      if (!trustedIdentity.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedIdentity.current;
    },
  );
});

afterAll(async () => {
  if (institutionIds.length) {
    await db
      .delete(audit_logs)
      .where(inArray(audit_logs.institution_id, institutionIds));
    await db
      .delete(attendance_records)
      .where(inArray(attendance_records.institution_id, institutionIds));
    await db
      .delete(grade_entry_history)
      .where(inArray(grade_entry_history.institution_id, institutionIds));
    await db
      .delete(grade_entries)
      .where(inArray(grade_entries.institution_id, institutionIds));
    await db
      .delete(grade_items)
      .where(inArray(grade_items.institution_id, institutionIds));
    await db
      .delete(content_attachments)
      .where(inArray(content_attachments.institution_id, institutionIds));
    await db
      .delete(content_items)
      .where(inArray(content_items.institution_id, institutionIds));
    await db
      .delete(notification_recipients)
      .where(inArray(notification_recipients.institution_id, institutionIds));
    await db
      .delete(notifications)
      .where(inArray(notifications.institution_id, institutionIds));
    await db
      .delete(assignment_submissions)
      .where(inArray(assignment_submissions.institution_id, institutionIds));
    await db
      .delete(assignments)
      .where(inArray(assignments.institution_id, institutionIds));
    await db
      .delete(announcements)
      .where(inArray(announcements.institution_id, institutionIds));
    await db
      .delete(assessment_attempt_answer_choices)
      .where(inArray(assessment_attempt_answer_choices.institution_id, institutionIds));
    await db
      .delete(assessment_attempt_answers)
      .where(inArray(assessment_attempt_answers.institution_id, institutionIds));
    await db
      .delete(assessment_attempts)
      .where(inArray(assessment_attempts.institution_id, institutionIds));
    await db
      .delete(assessment_question_choices)
      .where(
        inArray(assessment_question_choices.institution_id, institutionIds),
      );
    await db
      .delete(assessment_questions)
      .where(inArray(assessment_questions.institution_id, institutionIds));
    await db
      .delete(assessments)
      .where(inArray(assessments.institution_id, institutionIds));
    await db
      .delete(scheduled_session_teachers)
      .where(inArray(scheduled_session_teachers.institution_id, institutionIds));
    await db
      .delete(scheduled_sessions)
      .where(inArray(scheduled_sessions.institution_id, institutionIds));
    await db
      .delete(scheduled_session_recurrence_rule_teachers)
      .where(inArray(scheduled_session_recurrence_rule_teachers.institution_id, institutionIds));
    await db
      .delete(scheduled_session_recurrence_rule_weekdays)
      .where(inArray(scheduled_session_recurrence_rule_weekdays.institution_id, institutionIds));
    await db
      .delete(scheduled_session_recurrence_rules)
      .where(inArray(scheduled_session_recurrence_rules.institution_id, institutionIds));
    await db
      .delete(session_types)
      .where(inArray(session_types.institution_id, institutionIds));
    await db
      .delete(rooms)
      .where(inArray(rooms.institution_id, institutionIds));
    await db
      .delete(invitations)
      .where(
        membershipIds.length
          ? sql`(${inArray(invitations.membership_id, membershipIds)} OR ${inArray(invitations.created_by_membership_id, membershipIds)})`
          : sql`false`,
      );
    await db
      .delete(offering_enrollments)
      .where(inArray(offering_enrollments.institution_id, institutionIds));
    await db
      .delete(teaching_assignments)
      .where(inArray(teaching_assignments.institution_id, institutionIds));
    await db
      .delete(subject_offerings)
      .where(inArray(subject_offerings.institution_id, institutionIds));
    await db
      .delete(subjects)
      .where(inArray(subjects.institution_id, institutionIds));
    await db
      .delete(academic_enrollments)
      .where(inArray(academic_enrollments.institution_id, institutionIds));
    await db
      .delete(academic_cohorts)
      .where(inArray(academic_cohorts.institution_id, institutionIds));
    await db
      .delete(academic_levels)
      .where(inArray(academic_levels.institution_id, institutionIds));
    await db
      .delete(academic_programs)
      .where(inArray(academic_programs.institution_id, institutionIds));
    await db
      .delete(academic_terms)
      .where(inArray(academic_terms.institution_id, institutionIds));
    await db
      .delete(academic_years)
      .where(inArray(academic_years.institution_id, institutionIds));
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db
      .delete(institutions)
      .where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length) {
    await db
      .delete(application_users)
      .where(inArray(application_users.id, userIds));
  }
  await cleanupDisposableAuthUsersFromDb(
    db as Parameters<typeof cleanupDisposableAuthUsersFromDb>[0],
    authUserIds,
  );
  await closeTestDb();
});

async function createInstitution(label: string) {
  const id = randomUuid();
  await db.insert(institutions).values({
    id,
    name: `${label} Inst ${id.slice(0, 8)}`,
    slug: `audit-test-${id.slice(0, 8)}`,
    timezone: "UTC",
  });
  institutionIds.push(id);
  return id;
}

async function createUser(prefix: string) {
  const id = randomUuid();
  const authSubjectId = await insertDisposableAuthUser(
    db as Parameters<typeof insertDisposableAuthUser>[0],
  );
  await db.insert(application_users).values({
    id,
    auth_user_id: authSubjectId,
    email: uniqueEmail(prefix),
    first_name: "Test",
    last_name: "User",
    status: "active",
  });
  userIds.push(id);
  authUserIds.push(authSubjectId);
  return id;
}

async function createMembership(
  institutionId: string,
  userId: string,
  status: "invited" | "active" | "suspended" | "archived" = "active",
  roleKey?: string,
) {
  const id = randomUuid();
  await db.insert(institution_memberships).values({
    id,
    institution_id: institutionId,
    user_id: userId,
    status,
  });
  membershipIds.push(id);
  const authSubjectId = await db
    .select({ authUserId: application_users.auth_user_id })
    .from(application_users)
    .where(eq(application_users.id, userId))
    .limit(1)
    .then((rows) => rows[0]?.authUserId ?? null);
  if (authSubjectId) {
    membershipAuthSubjects.set(id, authSubjectId);
  }
  if (roleKey) {
    await db.execute(sql`
      INSERT INTO membership_roles (membership_id, role_id)
      SELECT ${id}, r.id FROM roles r WHERE r.key = ${roleKey}
    `);
  }
  return id;
}

function actor(institutionId: string, membershipId: string) {
  const authUserId = membershipAuthSubjects.get(membershipId);
  if (authUserId) {
    trustedIdentity.current = {
      authUserId,
      tenant: { institutionId, membershipId },
    };
  }
  return {
    institutionId,
    actorMembershipId: membershipId,
    actorDisplayName: "Test User",
    actorRoles: ["institution_manager"],
  };
}

/**
 * Teaching-assignment creation resolves the target membership's RBAC through
 * the trusted claim bridge. Other audited operations keep the fixture owner
 * handle they already used successfully; only this call needs verified claims.
 */
async function createTeachingAssignment(
  ...args: Parameters<typeof teachingAssignmentService.createTeachingAssignment>
) {
  const [, institutionId, auditActor] = args;
  const authUserId = membershipAuthSubjects.get(auditActor.actorMembershipId);
  if (!authUserId) {
    throw new Error("No trusted identity mapped for teaching assignment actor");
  }
  trustedIdentity.current = {
    authUserId,
    tenant: { institutionId, membershipId: auditActor.actorMembershipId },
  };
  useTrustedDb = true;
  try {
    return await teachingAssignmentService.createTeachingAssignment(...args);
  } finally {
    useTrustedDb = false;
  }
}

async function findAuditLog(
  institutionId: string,
  action: string,
  targetEntityId?: string | null,
) {
  const conditions = [
    eq(audit_logs.institution_id, institutionId),
    eq(audit_logs.action, action),
  ];
  if (targetEntityId !== undefined) {
    conditions.push(eq(audit_logs.target_entity_id, targetEntityId as string));
  }
  const [row] = await db
    .select()
    .from(audit_logs)
    .where(and(...conditions))
    .orderBy(sql`${audit_logs.created_at} DESC`)
    .limit(1);

  if (!row) return null;

  // Invariant (§29): every audit row carries the authenticated actor context.
  expect(row.actor_roles).toEqual(["institution_manager"]);
  expect(row.actor_membership_id).toBeTruthy();

  // Invariant (§10): persisted metadata is a subset of the frozen family
  // allowlist; forbidden raw-content / grade-value fields never persist.
  if (row.metadata) {
    const family = row.action.split(".")[0] ?? "";
    const allowed = FAMILY_METADATA_ALLOWLIST[family];
    expect(allowed, `unknown audit family: ${family}`).toBeTruthy();
    for (const key of Object.keys(row.metadata as Record<string, unknown>)) {
      expect(allowed!.has(key), `forbidden metadata key: ${key}`).toBe(true);
    }
    const keys = Object.keys(row.metadata as Record<string, unknown>);
    for (const forbidden of [
      "questionText",
      "choiceText",
      "answerText",
      "score",
      "before",
      "after",
      "email",
      "body",
      "password",
      "token",
    ]) {
      expect(keys).not.toContain(forbidden);
    }
  }

  return row;
}

async function setupAcademicChain(institutionId: string) {
  const userId = await createUser("chain");
  const membershipId = await createMembership(institutionId, userId, "active", "teacher");
  const a = actor(institutionId, membershipId);

  const year = await academicYearService.createAcademicYear(
    {
      name: `Year ${randomUuid().slice(0, 8)}`,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
    },
    institutionId,
    a,
  );

  const term = await academicTermService.createAcademicTerm(
    {
      academicYearId: year.id,
      sequence: 1,
      name: "Term 1",
      startDate: "2026-01-01",
      endDate: "2026-06-30",
    },
    institutionId,
    a,
  );

  const program = await academicProgramService.createAcademicProgram(
    { name: `Program ${randomUuid().slice(0, 8)}` },
    institutionId,
    a,
  );

  const level = await academicLevelService.create(
    {
      institution_id: institutionId,
      academic_program_id: program.id,
      sequence: 1,
      name: "Level 1",
    },
    a,
  );

  const cohort = await academicCohortService.createAcademicCohort(
    {
      academic_year_id: year.id,
      academic_program_id: program.id,
      academic_level_id: level.id,
      name: `Cohort ${randomUuid().slice(0, 8)}`,
    },
    institutionId,
    a,
  );

  const subject = await subjectService.create(
    { name: `Subject ${randomUuid().slice(0, 8)}` },
    institutionId,
    a,
  );

  const offering = await subjectOfferingService.create({
    institution_id: institutionId,
    subject_id: subject.id,
    academic_term_id: term.id,
    academic_cohort_id: cohort.id,
  }, a);

  const academicEnrollment =
    await academicEnrollmentService.createAcademicEnrollment(
      {
        institutionMembershipId: membershipId,
        academicCohortId: cohort.id,
      },
      institutionId,
      a,
    );

  const offeringEnrollment =
    await offeringEnrollmentService.createOfferingEnrollment(
      {
        academicEnrollmentId: academicEnrollment.id,
        subjectOfferingId: offering.id,
      },
      institutionId,
      a,
    );

  return {
    userId,
    membershipId,
    year,
    term,
    program,
    level,
    cohort,
    subject,
    offering,
    academicEnrollment,
    offeringEnrollment,
  };
}

describe("Audit Log Instrumentation — Announcements", () => {
  let institutionId: string;
  let membershipId: string;
  let policy: { callerMembershipId: string; isManager: boolean };

  beforeAll(async () => {
    institutionId = await createInstitution("AnnouncementAudit");
    const userId = await createUser("ann-audit");
    membershipId = await createMembership(institutionId, userId);
    policy = { callerMembershipId: membershipId, isManager: true };
  });

  it("announcement.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await announcementManagementService.create(
      institutionId,
      policy,
      { title: "Test Announcement", body: "Body" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "announcement.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("announcement.create");
    expect(log!.target_entity).toBe("announcement");
    expect(log!.target_entity_id).toBe(result.id);
    expect(log!.institution_id).toBe(institutionId);
    expect(log!.actor_membership_id).toBe(membershipId);
  });

  it("announcement.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await announcementManagementService.create(
      institutionId,
      policy,
      { title: "Original", body: "Body" },
      a
    );
    await announcementManagementService.patch(
      institutionId,
      created.id,
      policy,
      { title: "Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "announcement.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("announcement.update");
    expect(log!.target_entity).toBe("announcement");
  });

  it("announcement.publish emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await announcementManagementService.create(
      institutionId,
      policy,
      { title: "To Publish", body: "Body" },
      a
    );
    await announcementManagementService.publish(
      institutionId,
      created.id,
      policy,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "announcement.publish",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("announcement.publish");
  });

  it("announcement.archive emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await announcementManagementService.create(
      institutionId,
      policy,
      { title: "To Archive", body: "Body" },
      a
    );
    await announcementManagementService.publish(
      institutionId,
      created.id,
      policy,
      a
    );
    await announcementManagementService.archive(
      institutionId,
      created.id,
      policy,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "announcement.archive",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("announcement.archive");
  });

  it("announcement.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await announcementManagementService.create(
      institutionId,
      policy,
      { title: "To Delete", body: "Body" },
      a
    );
    const deletedId = created.id;
    await announcementManagementService.delete(
      institutionId,
      deletedId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "announcement.delete",
      deletedId,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("announcement.delete");
    expect(log!.target_entity_id).toBe(deletedId);
  });
});

describe("Audit Log Instrumentation — Assignments", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let policy: { callerMembershipId: string; broad: boolean };

  beforeAll(async () => {
    institutionId = await createInstitution("AssignmentAudit");
    chain = await setupAcademicChain(institutionId);
    policy = { callerMembershipId: chain.membershipId, broad: false };
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId),
    );
  });

  it("assignment.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await assignmentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Test Assignment",
        dueAt: "2026-12-01T12:00:00.000Z",
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "assignment.create",
      result.assignment.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assignment.create");
    expect(log!.target_entity).toBe("assignment");
  });

  it("assignment.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await assignmentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Original",
        dueAt: "2026-12-01T12:00:00.000Z",
      },
      a
    );
    await assignmentManagementService.patch(
      institutionId,
      created.assignment.id,
      policy,
      { title: "Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "assignment.update",
      created.assignment.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assignment.update");
  });

  it("assignment.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await assignmentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "To Delete",
        dueAt: "2026-12-01T12:00:00.000Z",
      },
      a
    );
    const deletedId = created.assignment.id;
    await assignmentManagementService.remove(
      institutionId,
      deletedId,
      policy,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "assignment.delete",
      deletedId,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assignment.delete");
  });

  it("assignment.submit emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await assignmentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Submittable",
        dueAt: "2026-12-01T12:00:00.000Z",
      },
      a
    );
    await assignmentManagementService.patch(
      institutionId,
      created.assignment.id,
      policy,
      { status: "published" },
      a
    );
    const { assignmentSubmissionService: subService } = await import(
      "../assignments/assignment-submission.service.js"
    );
    const studentUser = await createUser("assign-student");
    const studentMembership = await createMembership(
      institutionId,
      studentUser,
    );
    const ae = await academicEnrollmentService.createAcademicEnrollment(
      {
        institutionMembershipId: studentMembership,
        academicCohortId: chain.cohort.id,
      },
      institutionId,
      a,
    );
    await offeringEnrollmentService.createOfferingEnrollment(
      {
        academicEnrollmentId: ae.id,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      a,
    );
    await subService.put(
      institutionId,
      created.assignment.id,
      studentMembership,
      { textContent: "My answer" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "assignment.submit",
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assignment.submit");
    expect(log!.target_entity).toBe("assignment_submission");
  });
});

describe("Audit Log Instrumentation — Attendance", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let session: { id: string };

  beforeAll(async () => {
    institutionId = await createInstitution("AttendanceAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId),
    );
    session = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: chain.offering.id,
        date: "2026-03-15",
        startTime: "09:00",
        endTime: "10:00",
        teacherMembershipIds: [chain.membershipId],
      },
      institutionId,
      actor(institutionId, chain.membershipId),
    );
  });

  it("attendance.record emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const policy = {
      callerMembershipId: chain.membershipId,
      broad: false,
    };
    await attendanceService.update(
      institutionId,
      session.id,
      policy,
      {
        entries: [
          {
            offeringEnrollmentId: chain.offeringEnrollment.id,
            status: "present",
          },
        ],
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "attendance.record",
      session.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("attendance.record");
    expect(log!.target_entity).toBe("attendance_record");
  });
});

describe("Audit Log Instrumentation — Content", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let policy: { callerMembershipId: string; broad: boolean };

  beforeAll(async () => {
    institutionId = await createInstitution("ContentAudit");
    chain = await setupAcademicChain(institutionId);
    policy = { callerMembershipId: chain.membershipId, broad: false };
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId),
    );
  });

  it("content_item.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Content Item",
        contentType: "url",
        externalUrl: "https://example.com/content",
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "content_item.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_item.create");
    expect(log!.target_entity).toBe("content_item");
  });

  it("content_item.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Original",
        contentType: "url",
        externalUrl: "https://example.com/original",
      },
      a
    );
    await contentManagementService.patch(
      institutionId,
      created.id,
      policy,
      { title: "Updated Content" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "content_item.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_item.update");
  });

  it("content_item.publish emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "To Publish",
        contentType: "url",
        externalUrl: "https://example.com/publish",
      },
      a
    );
    await contentManagementService.publish(
      institutionId,
      created.id,
      policy,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "content_item.publish",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_item.publish");
  });

  it("content_item.archive emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "To Archive",
        contentType: "url",
        externalUrl: "https://example.com/archive",
      },
      a
    );
    await contentManagementService.publish(
      institutionId,
      created.id,
      policy,
      a
    );
    await contentManagementService.archive(
      institutionId,
      created.id,
      policy,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "content_item.archive",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_item.archive");
  });

  it("content_attachment.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "File Content",
        contentType: "file",
      },
      a
    );
    await contentUploadService.reserveAttachment(
      institutionId,
      created.id,
      policy,
      {
        originalFilename: "test.pdf",
        mimeType: "application/pdf",
        byteSize: 1024,
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "content_attachment.create",
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_attachment.create");
    expect(log!.target_entity).toBe("content_attachment");
  });
});

describe("Audit Log Instrumentation — Grades", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let callerMembershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("GradeAudit");
    chain = await setupAcademicChain(institutionId);
    callerMembershipId = chain.membershipId;
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
  });

  it("grade_item.create emits audit", async () => {
    const a = actor(institutionId, callerMembershipId);
    const result = await createGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      chain.offering.id,
      { name: "Homework 1", sourceType: "manual", maxPoints: 100 },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "grade_item.create",
      result.gradeItemId,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_item.create");
    expect(log!.target_entity).toBe("grade_item");
  });

  it("grade_item.update emits audit", async () => {
    const a = actor(institutionId, callerMembershipId);
    const created = await createGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      chain.offering.id,
      { name: "Quiz 1", sourceType: "manual", maxPoints: 50 },
      a
    );
    await patchGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      created.gradeItemId,
      { name: "Quiz 1 Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "grade_item.update",
      created.gradeItemId,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_item.update");
  });

  it("grade_item.delete emits audit", async () => {
    const a = actor(institutionId, callerMembershipId);
    const created = await createGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      chain.offering.id,
      { name: "To Delete", sourceType: "manual", maxPoints: 10 },
      a
    );
    const deletedId = created.gradeItemId;
    await deleteGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      deletedId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "grade_item.delete",
      deletedId,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_item.delete");
  });

  it("grade_entry.save emits audit", async () => {
    const a = actor(institutionId, callerMembershipId);
    const item = await createGradeItem(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      chain.offering.id,
      { name: "Manual Grade", sourceType: "manual", maxPoints: 100 },
      a
    );
    await saveSingleGradeEntry(
      institutionId,
      callerMembershipId,
      new Set(["grades.manage"]),
      item.gradeItemId,
      chain.offeringEnrollment.id,
      { points: 85 },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "grade_entry.save",
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_entry.save");
    expect(log!.target_entity).toBe("grade_entry");
  });
});

describe("Audit Log Instrumentation — Academic Year", () => {
  let institutionId: string;
  let membershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicYearAudit");
    const userId = await createUser("year-audit");
    membershipId = await createMembership(institutionId, userId);
  });

  const events = [
    {
      name: "academic_year.create",
      run: async () => {
        const a = actor(institutionId, membershipId);
        return academicYearService.createAcademicYear(
          { name: "Year A", start_date: "2026-01-01", end_date: "2026-12-31" },
          institutionId,
          a,
        );
      },
    },
    {
      name: "academic_year.update",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await academicYearService.createAcademicYear(
          { name: "Year B", start_date: "2027-01-01", end_date: "2027-12-31" },
          institutionId,
          a,
        );
        await academicYearService.updateAcademicYear(
          created.id,
          institutionId,
          { name: "Year B Updated" },
          a,
        );
        return created;
      },
    },
    {
      name: "academic_year.delete",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await academicYearService.createAcademicYear(
          { name: "Year C", start_date: "2028-01-01", end_date: "2028-12-31" },
          institutionId,
          a,
        );
        await academicYearService.deleteAcademicYear(
          created.id,
          institutionId,
          a,
        );
        return created;
      },
    },
  ];

  it.each(events)("$name emits audit", async ({ name, run }) => {
    const result = await run();
    const log = await findAuditLog(institutionId, name, result.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe(name);
    expect(log!.target_entity).toBe("academic_year");
    expect(log!.institution_id).toBe(institutionId);
  });
});

describe("Audit Log Instrumentation — Academic Term", () => {
  let institutionId: string;
  let membershipId: string;
  let yearId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicTermAudit");
    const userId = await createUser("term-audit");
    membershipId = await createMembership(institutionId, userId);
    const year = await academicYearService.createAcademicYear(
      { name: "TermYear", start_date: "2026-01-01", end_date: "2026-12-31" },
      institutionId,
      actor(institutionId, membershipId),
    );
    yearId = year.id;
  });

  it("academic_term.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await academicTermService.createAcademicTerm(
      {
        academicYearId: yearId,
        sequence: 1,
        name: "Term 1",
        startDate: "2026-01-01",
        endDate: "2026-06-30",
      },
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_term.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_term.create");
    expect(log!.target_entity).toBe("academic_term");
  });

  it("academic_term.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await academicTermService.createAcademicTerm(
      {
        academicYearId: yearId,
        sequence: 2,
        name: "Term 2",
        startDate: "2026-07-01",
        endDate: "2026-12-31",
      },
      institutionId,
      a,
    );
    await academicTermService.updateAcademicTerm(
      created.id,
      institutionId,
      { name: "Term 2 Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_term.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_term.update");
  });

  it("academic_term.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const year2 = await academicYearService.createAcademicYear(
      { name: "TermDeleteYear", start_date: "2029-01-01", end_date: "2029-12-31" },
      institutionId,
      a,
    );
    const created = await academicTermService.createAcademicTerm(
      {
        academicYearId: year2.id,
        sequence: 1,
        name: "Term Delete",
        startDate: "2029-01-01",
        endDate: "2029-06-30",
      },
      institutionId,
      a,
    );
    await academicTermService.deleteAcademicTerm(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_term.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_term.delete");
  });
});

describe("Audit Log Instrumentation — Academic Program", () => {
  let institutionId: string;
  let membershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicProgramAudit");
    const userId = await createUser("program-audit");
    membershipId = await createMembership(institutionId, userId);
  });

  const events = [
    {
      name: "academic_program.create",
      run: async () => {
        const a = actor(institutionId, membershipId);
        return academicProgramService.createAcademicProgram(
          { name: "Program A" },
          institutionId,
          a,
        );
      },
    },
    {
      name: "academic_program.update",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await academicProgramService.createAcademicProgram(
          { name: "Program B" },
          institutionId,
          a,
        );
        await academicProgramService.updateAcademicProgram(
          created.id,
          institutionId,
          { name: "Program B Updated" },
          a,
        );
        return created;
      },
    },
    {
      name: "academic_program.delete",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await academicProgramService.createAcademicProgram(
          { name: "Program C" },
          institutionId,
          a,
        );
        await academicProgramService.deleteAcademicProgram(
          created.id,
          institutionId,
          a,
        );
        return created;
      },
    },
  ];

  it.each(events)("$name emits audit", async ({ name, run }) => {
    const result = await run();
    const log = await findAuditLog(institutionId, name, result.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe(name);
    expect(log!.target_entity).toBe("academic_program");
  });
});

describe("Audit Log Instrumentation — Academic Level", () => {
  let institutionId: string;
  let membershipId: string;
  let programId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicLevelAudit");
    const userId = await createUser("level-audit");
    membershipId = await createMembership(institutionId, userId);
    const program = await academicProgramService.createAcademicProgram(
      { name: "LevelProgram" },
      institutionId,
      actor(institutionId, membershipId),
    );
    programId = program.id;
  });

  it("academic_level.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await academicLevelService.create(
      {
        institution_id: institutionId,
        academic_program_id: programId,
        sequence: 1,
        name: "Level 1",
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_level.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_level.create");
    expect(log!.target_entity).toBe("academic_level");
  });

  it("academic_level.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await academicLevelService.create(
      {
        institution_id: institutionId,
        academic_program_id: programId,
        sequence: 2,
        name: "Level 2",
      },
      a,
    );
    await academicLevelService.update(
      created.id,
      institutionId,
      { name: "Level 2 Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_level.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_level.update");
  });

  it("academic_level.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await academicLevelService.create(
      {
        institution_id: institutionId,
        academic_program_id: programId,
        sequence: 3,
        name: "Level 3",
      },
      a,
    );
    await academicLevelService.delete(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_level.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_level.delete");
  });
});

describe("Audit Log Instrumentation — Academic Cohort", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicCohortAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("academic_cohort.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await academicCohortService.createAcademicCohort(
      {
        academic_year_id: chain.year.id,
        name: `Cohort ${randomUuid().slice(0, 8)}`,
      },
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_cohort.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_cohort.create");
    expect(log!.target_entity).toBe("academic_cohort");
  });

  it("academic_cohort.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await academicCohortService.createAcademicCohort(
      {
        academic_year_id: chain.year.id,
        name: `Cohort ${randomUuid().slice(0, 8)}`,
      },
      institutionId,
      a,
    );
    await academicCohortService.updateAcademicCohort(
      created.id,
      institutionId,
      { name: "Updated Cohort" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_cohort.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_cohort.update");
  });

  it("academic_cohort.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await academicCohortService.createAcademicCohort(
      {
        academic_year_id: chain.year.id,
        name: `Cohort ${randomUuid().slice(0, 8)}`,
      },
      institutionId,
      a,
    );
    await academicCohortService.deleteAcademicCohort(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_cohort.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_cohort.delete");
  });
});

describe("Audit Log Instrumentation — Academic Enrollment", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("AcademicEnrollmentAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("academic_enrollment.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("enroll-create");
    const newMembership = await createMembership(institutionId, newUser);
    const result =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a,
      );
    const log = await findAuditLog(
      institutionId,
      "academic_enrollment.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_enrollment.create");
    expect(log!.target_entity).toBe("academic_enrollment");
  });

  it("academic_enrollment.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("enroll-update");
    const newMembership = await createMembership(institutionId, newUser);
    const created =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a,
      );
    await academicEnrollmentService.updateAcademicEnrollment(
      created.id,
      institutionId,
      { status: "withdrawn" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_enrollment.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_enrollment.update");
  });

  it("academic_enrollment.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("enroll-delete");
    const newMembership = await createMembership(institutionId, newUser);
    const created =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a,
      );
    await academicEnrollmentService.deleteAcademicEnrollment(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "academic_enrollment.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("academic_enrollment.delete");
  });
});

describe("Audit Log Instrumentation — Subject", () => {
  let institutionId: string;
  let membershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("SubjectAudit");
    const userId = await createUser("subject-audit");
    membershipId = await createMembership(institutionId, userId);
  });

  const events = [
    {
      name: "subject.create",
      run: async () => {
        const a = actor(institutionId, membershipId);
        return subjectService.create(
          { name: `Subject ${randomUuid().slice(0, 8)}` },
          institutionId,
          a,
        );
      },
    },
    {
      name: "subject.update",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await subjectService.create(
          { name: `Subject ${randomUuid().slice(0, 8)}` },
          institutionId,
          a,
        );
        await subjectService.update(
          created.id,
          institutionId,
          { name: "Updated Subject" },
          a,
        );
        return created;
      },
    },
    {
      name: "subject.delete",
      run: async () => {
        const a = actor(institutionId, membershipId);
        const created = await subjectService.create(
          { name: `Subject ${randomUuid().slice(0, 8)}` },
          institutionId,
          a,
        );
        await subjectService.delete(created.id, institutionId, a);
        return created;
      },
    },
  ];

  it.each(events)("$name emits audit", async ({ name, run }) => {
    const result = await run();
    const log = await findAuditLog(institutionId, name, result.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe(name);
    expect(log!.target_entity).toBe("subject");
  });
});

describe("Audit Log Instrumentation — Subject Offering", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let createdOfferingId: string | null = null;

  beforeAll(async () => {
    institutionId = await createInstitution("SubjectOfferingAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("subject_offering.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const subject2 = await subjectService.create(
      { name: `SO ${randomUuid().slice(0, 8)}` },
      institutionId,
      a,
    );
    const result = await subjectOfferingService.create({
      institution_id: institutionId,
      subject_id: subject2.id,
      academic_term_id: chain.term.id,
      academic_cohort_id: chain.cohort.id,
      status: "archived",
    }, a);
    createdOfferingId = result.id;
    const log = await findAuditLog(
      institutionId,
      "subject_offering.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("subject_offering.create");
    expect(log!.target_entity).toBe("subject_offering");
  });

  it("subject_offering.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const subject3 = await subjectService.create(
      { name: `SOUpd ${randomUuid().slice(0, 8)}` },
      institutionId,
      a,
    );
    await subjectOfferingService.update(
      createdOfferingId!,
      institutionId,
      { subject_id: subject3.id },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "subject_offering.update",
      createdOfferingId!,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("subject_offering.update");
    expect(log!.target_entity).toBe("subject_offering");
  });
});

describe("Audit Log Instrumentation — Offering Enrollment", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("OfferingEnrollmentAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("offering_enrollment.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("oe-create");
    const newMembership = await createMembership(institutionId, newUser);
    const ae =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a
      );
    const result =
      await offeringEnrollmentService.createOfferingEnrollment(
        {
          academicEnrollmentId: ae.id,
          subjectOfferingId: chain.offering.id,
        },
        institutionId,
        a,
      );
    const log = await findAuditLog(
      institutionId,
      "offering_enrollment.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("offering_enrollment.create");
    expect(log!.target_entity).toBe("offering_enrollment");
  });

  it("offering_enrollment.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("oe-update");
    const newMembership = await createMembership(institutionId, newUser);
    const ae =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a
      );
    const created =
      await offeringEnrollmentService.createOfferingEnrollment(
        {
          academicEnrollmentId: ae.id,
          subjectOfferingId: chain.offering.id,
        },
        institutionId,
        a
      );
    await offeringEnrollmentService.updateOfferingEnrollment(
      created.id,
      institutionId,
      { status: "withdrawn" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "offering_enrollment.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("offering_enrollment.update");
  });

  it("offering_enrollment.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const newUser = await createUser("oe-delete");
    const newMembership = await createMembership(institutionId, newUser);
    const ae =
      await academicEnrollmentService.createAcademicEnrollment(
        {
          institutionMembershipId: newMembership,
          academicCohortId: chain.cohort.id,
        },
        institutionId,
        a
      );
    const created =
      await offeringEnrollmentService.createOfferingEnrollment(
        {
          academicEnrollmentId: ae.id,
          subjectOfferingId: chain.offering.id,
        },
        institutionId,
        a
      );
    await offeringEnrollmentService.deleteOfferingEnrollment(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "offering_enrollment.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("offering_enrollment.delete");
  });
});

describe("Audit Log Instrumentation — Teaching Assignment", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("TeachingAssignmentAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("teaching_assignment.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "teaching_assignment.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("teaching_assignment.create");
    expect(log!.target_entity).toBe("teaching_assignment");
  });

  it("teaching_assignment.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const delUser = await createUser("ta-del");
    const delMembership = await createMembership(
      institutionId,
      delUser,
      "active",
      "teacher",
    );
    const created = await createTeachingAssignment(
      {
        institutionMembershipId: delMembership,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, delMembership)
    );
    await teachingAssignmentService.deleteTeachingAssignment(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "teaching_assignment.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("teaching_assignment.delete");
  });
});

describe("Audit Log Instrumentation — Scheduled Sessions", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("ScheduledSessionAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
  });

  it("scheduled_session.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: chain.offering.id,
        date: "2026-04-01",
        startTime: "09:00",
        endTime: "10:00",
        teacherMembershipIds: [chain.membershipId],
      },
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "scheduled_session.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("scheduled_session.create");
    expect(log!.target_entity).toBe("scheduled_session");
  });

  it("scheduled_session.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: chain.offering.id,
        date: "2026-04-02",
        startTime: "09:00",
        endTime: "10:00",
        teacherMembershipIds: [chain.membershipId],
      },
      institutionId,
      a
    );
    await scheduledSessionService.updateScheduledSession(
      created.id,
      institutionId,
      { location: "Room 202" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "scheduled_session.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("scheduled_session.update");
  });

  it("scheduled_session.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const created = await scheduledSessionService.createScheduledSession(
      {
        subjectOfferingId: chain.offering.id,
        date: "2026-04-03",
        startTime: "09:00",
        endTime: "10:00",
        teacherMembershipIds: [chain.membershipId],
      },
      institutionId,
      a
    );
    await scheduledSessionService.deleteScheduledSession(
      created.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "scheduled_session.delete",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("scheduled_session.delete");
  });
});

describe("Audit Log Instrumentation — Recurrence Rule", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("RecurrenceRuleAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
  });

  it("recurrence_rule.create emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await recurrenceService.create(
      institutionId,
      randomUuid(),
      {
        subjectOfferingId: chain.offering.id,
        frequency: "weekly",
        intervalWeeks: 1,
        weekdays: [1],
        startsOn: "2026-05-04",
        termination: { type: "occurrenceCount", occurrenceCount: 4 },
        startTime: "09:00",
        endTime: "10:00",
        teacherMembershipIds: [chain.membershipId],
        location: null,
        notes: null,
        roomId: null,
        sessionTypeId: null,
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "recurrence_rule.create",
      result.recurrenceRule.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("recurrence_rule.create");
    expect(log!.target_entity).toBe("recurrence_rule");
  });
});

describe("Audit Log Instrumentation — Rooms", () => {
  let institutionId: string;
  let membershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("RoomAudit");
    const userId = await createUser("room-audit");
    membershipId = await createMembership(institutionId, userId);
  });

  it("room.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await roomService.create(
      institutionId,
      { name: "Room A" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "room.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("room.create");
    expect(log!.target_entity).toBe("room");
  });

  it("room.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await roomService.create(institutionId, {
      name: "Room B",
    },      a);
    await roomService.update(
      institutionId,
      created.id,
      { name: "Room B Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "room.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("room.update");
  });
});

describe("Audit Log Instrumentation — Session Types", () => {
  let institutionId: string;
  let membershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("SessionTypeAudit");
    const userId = await createUser("stype-audit");
    membershipId = await createMembership(institutionId, userId);
  });

  it("session_type.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await sessionTypeService.create(
      institutionId,
      { name: "Lecture" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "session_type.create",
      result.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("session_type.create");
    expect(log!.target_entity).toBe("session_type");
  });

  it("session_type.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await sessionTypeService.create(institutionId, {
      name: "Tutorial",
    },      a);
    await sessionTypeService.update(
      institutionId,
      created.id,
      { name: "Tutorial Updated" },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "session_type.update",
      created.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("session_type.update");
  });
});

describe("Audit Log Instrumentation — Invitations", () => {
  let institutionId: string;
  let managerUserId: string;
  let managerMembershipId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("InvitationAudit");
    managerUserId = await createUser("inv-manager");
    managerMembershipId = await createMembership(
      institutionId,
      managerUserId,
    );
    await db.execute(sql`
      INSERT INTO membership_roles (membership_id, role_id)
      SELECT ${managerMembershipId}, r.id FROM roles r WHERE r.key = 'admin' AND r.is_system = true
    `);
  });

  it("invitation.create emits audit", async () => {
    const a = actor(institutionId, managerMembershipId);
    const result = await invitationService.provisionUser(
      {
        email: uniqueEmail("inv-create"),
        displayName: "Invitee",
        roleKeys: ["student"],
      },
      {
        applicationUserId: managerUserId,
        membershipId: managerMembershipId,
        institutionId,
      },
      {
        roles: ["institution_manager"],
        permissions: new Set(["users.manage", "memberships.manage"]),
      },
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "invitation.create",
      result.invitation.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("invitation.create");
    expect(log!.target_entity).toBe("invitation");
  });

  it("invitation.revoke emits audit", async () => {
    const a = actor(institutionId, managerMembershipId);
    const provisioned = await invitationService.provisionUser(
      {
        email: uniqueEmail("inv-revoke"),
        displayName: "Revokee",
        roleKeys: ["student"],
      },
      {
        applicationUserId: managerUserId,
        membershipId: managerMembershipId,
        institutionId,
      },
      {
        roles: ["institution_manager"],
        permissions: new Set(["users.manage", "memberships.manage"]),
      },
      a
    );
    await invitationService.revokeInvitation(
      provisioned.invitation.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "invitation.revoke",
      provisioned.invitation.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("invitation.revoke");
  });

  it("invitation.reissue emits audit", async () => {
    const a = actor(institutionId, managerMembershipId);
    const provisioned = await invitationService.provisionUser(
      {
        email: uniqueEmail("inv-reissue"),
        displayName: "Reissuee",
        roleKeys: ["student"],
      },
      {
        applicationUserId: managerUserId,
        membershipId: managerMembershipId,
        institutionId,
      },
      {
        roles: ["institution_manager"],
        permissions: new Set(["users.manage", "memberships.manage"]),
      },
      a
    );
    const reissued = await invitationService.reissueInvitation(
      provisioned.invitation.id,
      institutionId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "invitation.reissue",
      reissued.id,
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("invitation.reissue");
  });
});

describe("Audit Log Instrumentation — Notifications", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("NotificationAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
  });

  it("notification.mark_read emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId,
      institution_id: institutionId,
      event_type: "test",
      title: "Test",
      body: "Body",
      target_path: "/test",
      actor_membership_id: null,
      source_entity_type: "test",
      source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      id: randomUuid(),
      institution_id: institutionId,
      notification_id: notifId,
      membership_id: chain.membershipId,
      read_at: null,
    });
    await notificationService.markOneRead(
      institutionId,
      chain.membershipId,
      notifId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "notification.mark_read",
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("notification.mark_read");
    expect(log!.target_entity).toBe("notification");
  });

  it("notification.mark_all_read emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const nId1 = randomUuid();
    const nId2 = randomUuid();
    await db.insert(notifications).values([
      {
        id: nId1,
        institution_id: institutionId,
        event_type: "test",
        title: "Test 1",
        body: "Body",
        target_path: "/test",
        actor_membership_id: null,
        source_entity_type: "test",
        source_entity_id: randomUuid(),
      },
      {
        id: nId2,
        institution_id: institutionId,
        event_type: "test",
        title: "Test 2",
        body: "Body",
        target_path: "/test",
        actor_membership_id: null,
        source_entity_type: "test",
        source_entity_id: randomUuid(),
      },
    ]);
    await db.insert(notification_recipients).values([
      {
        id: randomUuid(),
        institution_id: institutionId,
        notification_id: nId1,
        membership_id: chain.membershipId,
        read_at: null,
      },
      {
        id: randomUuid(),
        institution_id: institutionId,
        notification_id: nId2,
        membership_id: chain.membershipId,
        read_at: null,
      },
    ]);
    await notificationService.markAllRead(
      institutionId,
      chain.membershipId,
      a,
    );
    const log = await findAuditLog(
      institutionId,
      "notification.mark_all_read",
    );
    expect(log).toBeTruthy();
    expect(log!.action).toBe("notification.mark_all_read");
    expect(log!.target_entity).toBe("notification");
    expect(log!.target_entity_id).toBeNull();
  });
});

describe("Audit Log Instrumentation — Assessments", () => {
  let institutionId: string;
  let membershipId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("AssessmentAudit");
    chain = await setupAcademicChain(institutionId);
    membershipId = chain.membershipId;
    await db.insert(teaching_assignments).values({
      id: randomUuid(),
      institution_id: institutionId,
      subject_offering_id: chain.offering.id,
      institution_membership_id: membershipId,
    });
  });

  const perms = new Set(["assessments.manage" as const]);

  it("assessment.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const result = await assessmentManagementService.create(
      institutionId,
      membershipId,
      perms,
      { subjectOfferingId: chain.offering.id, title: "Test Assessment" },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment.create", result.row.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment.create");
    expect(log!.target_entity).toBe("assessment");
    expect(log!.institution_id).toBe(institutionId);
  });

  it("assessment.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await assessmentManagementService.create(
      institutionId,
      membershipId,
      perms,
      { subjectOfferingId: chain.offering.id, title: "To Update" },
      a
    );
    await assessmentManagementService.patch(
      institutionId,
      membershipId,
      perms,
      created.row.id,
      { title: "Updated Title" },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment.update", created.row.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment.update");
    expect(log!.target_entity).toBe("assessment");
  });

  it("assessment.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const created = await assessmentManagementService.create(
      institutionId,
      membershipId,
      perms,
      { subjectOfferingId: chain.offering.id, title: "To Delete" },
      a
    );
    await assessmentManagementService.delete(
      institutionId,
      membershipId,
      perms,
      created.row.id,
      a,
    );
    const log = await findAuditLog(institutionId, "assessment.delete", created.row.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment.delete");
    expect(log!.target_entity).toBe("assessment");
  });
});

describe("Audit Log Instrumentation — Assessment Questions", () => {
  let institutionId: string;
  let membershipId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let assessmentId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AssessmentQuestionAudit");
    chain = await setupAcademicChain(institutionId);
    membershipId = chain.membershipId;
    await db.insert(teaching_assignments).values({
      id: randomUuid(),
      institution_id: institutionId,
      subject_offering_id: chain.offering.id,
      institution_membership_id: membershipId,
    });
    const perms = new Set(["assessments.manage" as const]);
    const created = await assessmentManagementService.create(
      institutionId,
      membershipId,
      perms,
      { subjectOfferingId: chain.offering.id, title: "Question Test Assessment" },
      actor(institutionId, membershipId)
    );
    assessmentId = created.row.id;
  });

  const perms = new Set(["assessments.manage" as const]);

  it("assessment_question.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const q = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "Q1?",
        choices: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_question.create", q.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_question.create");
    expect(log!.target_entity).toBe("assessment_question");
  });

  it("assessment_question.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const q = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "To Update?",
        choices: [
          { text: "X", isCorrect: true },
          { text: "Y", isCorrect: false },
        ],
      },
      a
    );
    await questionManagementService.patchQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      q.id,
      { text: "Updated Q?" },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_question.update", q.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_question.update");
    expect(log!.target_entity).toBe("assessment_question");
  });

  it("assessment_question.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const q = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "To Delete?",
        choices: [
          { text: "P", isCorrect: true },
          { text: "Q", isCorrect: false },
        ],
      },
      a
    );
    await questionManagementService.deleteQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      q.id,
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_question.delete", q.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_question.delete");
    expect(log!.target_entity).toBe("assessment_question");
  });

  it("assessment_question.reorder emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const q1 = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "R1?",
        choices: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
        ],
      },
      a
    );
    const q2 = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "R2?",
        choices: [
          { text: "C", isCorrect: true },
          { text: "D", isCorrect: false },
        ],
      },
      a
    );
    const allRows = await db
      .select({ id: assessment_questions.id })
      .from(assessment_questions)
      .where(
        and(
          eq(assessment_questions.institution_id, institutionId),
          eq(assessment_questions.assessment_id, assessmentId),
        ),
      );
    const allIds = allRows.map((r) => r.id);
    const reordered = [q2.id, q1.id, ...allIds.filter((id) => id !== q1.id && id !== q2.id)];
    await questionManagementService.reorderQuestions(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      reordered,
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_question.reorder");
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_question.reorder");
    expect(log!.target_entity).toBe("assessment_question");
  });
});

describe("Audit Log Instrumentation — Assessment Choices", () => {
  let institutionId: string;
  let membershipId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let assessmentId: string;
  let questionId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("AssessmentChoiceAudit");
    chain = await setupAcademicChain(institutionId);
    membershipId = chain.membershipId;
    await db.insert(teaching_assignments).values({
      id: randomUuid(),
      institution_id: institutionId,
      subject_offering_id: chain.offering.id,
      institution_membership_id: membershipId,
    });
    const perms = new Set(["assessments.manage" as const]);
    const created = await assessmentManagementService.create(
      institutionId,
      membershipId,
      perms,
      { subjectOfferingId: chain.offering.id, title: "Choice Test" },
      actor(institutionId, membershipId)
    );
    assessmentId = created.row.id;
    const q = await questionManagementService.createQuestion(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "Multi-choice?",
        choices: [
          { text: "A", isCorrect: true },
          { text: "B", isCorrect: false },
          { text: "C", isCorrect: false },
        ],
      },
      actor(institutionId, membershipId)
    );
    questionId = q.id;
  });

  const perms = new Set(["assessments.manage" as const]);

  it("assessment_choice.create emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const choice = await questionManagementService.createChoice(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      questionId,
      { text: "New Choice" },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_choice.create", choice.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_choice.create");
    expect(log!.target_entity).toBe("assessment_choice");
  });

  it("assessment_choice.update emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const existing = await db
      .select()
      .from(assessment_question_choices)
      .where(
        and(
          eq(assessment_question_choices.institution_id, institutionId),
          eq(assessment_question_choices.question_id, questionId),
        ),
      )
      .limit(1);
    await questionManagementService.patchChoice(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      questionId,
      existing[0]!.id,
      { text: "Updated Choice" },
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_choice.update", existing[0]!.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_choice.update");
    expect(log!.target_entity).toBe("assessment_choice");
  });

  it("assessment_choice.delete emits audit", async () => {
    const a = actor(institutionId, membershipId);
    const extra = await questionManagementService.createChoice(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      questionId,
      { text: "Extra to delete" },
      a
    );
    await questionManagementService.deleteChoice(
      institutionId,
      membershipId,
      perms,
      assessmentId,
      questionId,
      extra.id,
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_choice.delete", extra.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_choice.delete");
    expect(log!.target_entity).toBe("assessment_choice");
  });
});

describe("Audit Log Instrumentation — Assessment Attempts", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let assessmentId: string;
  let questionId: string;
  let choiceIds: string[];

  beforeAll(async () => {
    institutionId = await createInstitution("AssessmentAttemptAudit");
    chain = await setupAcademicChain(institutionId);
    await db.insert(teaching_assignments).values({
      id: randomUuid(),
      institution_id: institutionId,
      subject_offering_id: chain.offering.id,
      institution_membership_id: chain.membershipId,
    });
    const perms = new Set(["assessments.manage" as const]);
    const created = await assessmentManagementService.create(
      institutionId,
      chain.membershipId,
      perms,
      {
        subjectOfferingId: chain.offering.id,
        title: "Attempt Test",
        opensAt: "2020-01-01T00:00:00.000Z",
        closesAt: "2030-12-31T23:59:59.000Z",
        maxAttempts: 10,
      },
      actor(institutionId, chain.membershipId)
    );
    assessmentId = created.row.id;
    const q = await questionManagementService.createQuestion(
      institutionId,
      chain.membershipId,
      perms,
      assessmentId,
      {
        questionType: "single_choice",
        text: "A1?",
        choices: [
          { text: "Correct", isCorrect: true },
          { text: "Wrong", isCorrect: false },
        ],
      },
      actor(institutionId, chain.membershipId)
    );
    questionId = q.id;
    {
      const rows = await db
        .select()
        .from(assessment_question_choices)
        .where(
          and(
            eq(assessment_question_choices.institution_id, institutionId),
            eq(assessment_question_choices.question_id, questionId),
          ),
        )
        .orderBy(assessment_question_choices.sequence);
      choiceIds = rows.map((c) => c.id);
    }
    await assessmentManagementService.patch(
      institutionId,
      chain.membershipId,
      perms,
      assessmentId,
      { status: "published" },
      actor(institutionId, chain.membershipId)
    );
  });

  it("assessment_attempt.start emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const result = await attemptService.start(
      institutionId,
      chain.membershipId,
      assessmentId,
      new Date(),
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_attempt.start", result.attempt.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_attempt.start");
    expect(log!.target_entity).toBe("assessment_attempt");
    await attemptService.submit(
      institutionId,
      chain.membershipId,
      result.attempt.id,
      new Date(),
      a,
    );
  });

  it("assessment_attempt.save_answers emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const start = await attemptService.start(
      institutionId,
      chain.membershipId,
      assessmentId,
      new Date(),
      a
    );
    await attemptService.saveAnswers(
      institutionId,
      chain.membershipId,
      start.attempt.id,
      { answers: [{ questionId, selectedChoiceIds: [choiceIds[0]!] }] },
      new Date(),
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_attempt.save_answers", start.attempt.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_attempt.save_answers");
    expect(log!.target_entity).toBe("assessment_attempt");
    await attemptService.submit(
      institutionId,
      chain.membershipId,
      start.attempt.id,
      new Date(),
      a,
    );
  });

  it("assessment_attempt.submit emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const start = await attemptService.start(
      institutionId,
      chain.membershipId,
      assessmentId,
      new Date(),
      a
    );
    await attemptService.submit(
      institutionId,
      chain.membershipId,
      start.attempt.id,
      new Date(),
      a,
    );
    const log = await findAuditLog(institutionId, "assessment_attempt.submit", start.attempt.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("assessment_attempt.submit");
    expect(log!.target_entity).toBe("assessment_attempt");
  });
});

describe("Audit Log Instrumentation — Content Attachment Confirm", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let policy: { callerMembershipId: string; broad: boolean };

  beforeAll(async () => {
    institutionId = await createInstitution("ContentAttachmentConfirmAudit");
    chain = await setupAcademicChain(institutionId);
    policy = { callerMembershipId: chain.membershipId, broad: false };
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
  });

  it("content_attachment.confirm emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const item = await contentManagementService.create(
      institutionId,
      policy,
      {
        subjectOfferingId: chain.offering.id,
        title: "Confirm Item",
        contentType: "file",
      },
      a,
    );
    await contentUploadService.reserveAttachment(
      institutionId,
      item.id,
      policy,
      {
        originalFilename: "test.pdf",
        mimeType: "application/pdf",
        byteSize: 1024,
      },
      a
    );
    await contentUploadService.confirmAttachment(
      institutionId,
      item.id,
      policy,
      a,
    );
    const log = await findAuditLog(institutionId, "content_attachment.confirm");
    expect(log).toBeTruthy();
    expect(log!.action).toBe("content_attachment.confirm");
    expect(log!.target_entity).toBe("content_attachment");
  });
});

describe("Audit Log Instrumentation — Grade Entry Update", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;
  let gradeItemId: string;

  beforeAll(async () => {
    institutionId = await createInstitution("GradeEntryUpdateAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
    const item = await createGradeItem(
      institutionId,
      chain.membershipId,
      new Set(["grades.manage"]),
      chain.offering.id,
      { name: "Midterm", sourceType: "manual", maxPoints: 100 },
      actor(institutionId, chain.membershipId)
    );
    gradeItemId = item.gradeItemId;
    await saveSingleGradeEntry(
      institutionId,
      chain.membershipId,
      new Set(["grades.manage"]),
      gradeItemId,
      chain.offeringEnrollment.id,
      { points: 50 },
      actor(institutionId, chain.membershipId)
    );
  });

  it("grade_entry.update emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    await saveBulkGradeEntries(
      institutionId,
      chain.membershipId,
      new Set(["grades.manage"]),
      gradeItemId,
      { entries: [{ offeringEnrollmentId: chain.offeringEnrollment.id, points: 75 }] },
      a,
    );
    const log = await findAuditLog(institutionId, "grade_entry.update");
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_entry.update");
    expect(log!.target_entity).toBe("grade_entry");
  });
});

describe("Audit Log Instrumentation — Grade Item Sync", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("GradeItemSyncAudit");
    chain = await setupAcademicChain(institutionId);
    await createTeachingAssignment(
      {
        institutionMembershipId: chain.membershipId,
        subjectOfferingId: chain.offering.id,
      },
      institutionId,
      actor(institutionId, chain.membershipId)
    );
    const perms = new Set(["assessments.manage" as const]);
    const assessment = await assessmentManagementService.create(
      institutionId,
      chain.membershipId,
      perms,
      {
        subjectOfferingId: chain.offering.id,
        title: "Sync Assessment",
        opensAt: "2020-01-01T00:00:00.000Z",
        closesAt: "2030-12-31T23:59:59.000Z",
        maxAttempts: 10,
      },
      actor(institutionId, chain.membershipId)
    );
    const q = await questionManagementService.createQuestion(
      institutionId,
      chain.membershipId,
      perms,
      assessment.row.id,
      {
        questionType: "single_choice",
        text: "S1?",
        choices: [
          { text: "Yes", isCorrect: true },
          { text: "No", isCorrect: false },
        ],
      },
      actor(institutionId, chain.membershipId)
    );
    await assessmentManagementService.patch(
      institutionId,
      chain.membershipId,
      perms,
      assessment.row.id,
      { status: "published" },
      actor(institutionId, chain.membershipId)
    );
    const start = await attemptService.start(
      institutionId,
      chain.membershipId,
      assessment.row.id,
      new Date(),
      actor(institutionId, chain.membershipId)
    );
    await attemptService.saveAnswers(
      institutionId,
      chain.membershipId,
      start.attempt.id,
      { answers: [{ questionId: q.id, selectedChoiceIds: [(await db.select({ id: assessment_question_choices.id }).from(assessment_question_choices).where(and(eq(assessment_question_choices.institution_id, institutionId), eq(assessment_question_choices.question_id, q.id))).orderBy(assessment_question_choices.sequence))[0]!.id] }] },
      new Date(),
      actor(institutionId, chain.membershipId)
    );
    await attemptService.submit(
      institutionId,
      chain.membershipId,
      start.attempt.id,
      new Date(),
      actor(institutionId, chain.membershipId)
    );
  });

  it("grade_item.sync emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    const gradePerms = new Set(["grades.manage" as const]);
    const assessment = (await db.select().from(assessments).where(eq(assessments.institution_id, institutionId)).limit(1))[0];
    await createGradeItem(
      institutionId,
      chain.membershipId,
      gradePerms,
      chain.offering.id,
      { name: "Sync Grade Item", sourceType: "assessment", sourceAssessmentId: assessment!.id },
      actor(institutionId, chain.membershipId)
    );
    const item = (await db.select().from(grade_items).where(eq(grade_items.institution_id, institutionId)).limit(1))[0];
    await syncGradeItemEntries(
      institutionId,
      chain.membershipId,
      gradePerms,
      item!.id,
      a,
    );
    const log = await findAuditLog(institutionId, "grade_item.sync");
    expect(log).toBeTruthy();
    expect(log!.action).toBe("grade_item.sync");
    expect(log!.target_entity).toBe("grade_item");
  });
});

describe("Audit Log Instrumentation — Subject Offering Delete", () => {
  let institutionId: string;
  let chain: Awaited<ReturnType<typeof setupAcademicChain>>;

  beforeAll(async () => {
    institutionId = await createInstitution("SubjectOfferingDeleteAudit");
    chain = await setupAcademicChain(institutionId);
  });

  it("subject_offering.delete emits audit", async () => {
    const a = actor(institutionId, chain.membershipId);
    await subjectOfferingService.update(
      chain.offering.id,
      institutionId,
      { status: "archived" },
      a,
    );
    const subject2 = await subjectService.create(
      { name: `SubDel ${randomUuid().slice(0, 8)}` },
      institutionId,
      a,
    );
    const offering2 = await subjectOfferingService.create(
      {
        institution_id: institutionId,
        subject_id: subject2.id,
        academic_term_id: chain.term.id,
        academic_cohort_id: chain.cohort.id,
      },
      a,
    );
    await subjectOfferingService.delete(offering2.id, institutionId, a);
    const log = await findAuditLog(institutionId, "subject_offering.delete", offering2.id);
    expect(log).toBeTruthy();
    expect(log!.action).toBe("subject_offering.delete");
    expect(log!.target_entity).toBe("subject_offering");
  });
});
