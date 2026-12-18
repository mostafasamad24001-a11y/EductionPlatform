/**
 * Demo seed — deterministic, idempotent local development universe.
 *
 * Contract:
 *   - inputs are fixed: every row uses a UUID from ./demo-data.ts (or the
 *     published local persona UUIDs), so re-running never moves the universe
 *   - every insert is ON CONFLICT DO NOTHING on the primary key => running the
 *     seed twice produces byte-identical row counts
 *   - no timestamps other than the fixed DEMO_SEED_TS are written explicitly;
 *     audit-style columns (created_at / updated_at) take their DB defaults
 *   - requires the system seed first (`pnpm db:seed:system`): roles are looked
 *     up by key and a missing role aborts the whole transaction
 *   - local development only: it provisions the local identity subject
 *     registry (auth.users) which is a project-owned stub table in this repo,
 *     used exclusively when AUTH_MODE=local
 *
 * Never called by the API server — CLI entry point is ./seed-demo.ts.
 */

import { type SQL, count, eq, inArray, sql } from "drizzle-orm";
import type { AnyPgTable } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { LOCAL_PERSONAS } from "@education-template/shared";
import * as schema from "../schema/index.js";
import {
  DEMO_INSTITUTION_ID,
  DEMO_ACADEMIC_YEAR_ID,
  DEMO_MEMBERSHIP_IDS,
  demoAcademicCohorts,
  demoAcademicEnrollments,
  demoAcademicLevels,
  demoAcademicPrograms,
  demoAcademicTerms,
  demoAcademicYears,
  demoAnnouncements,
  demoApplicationUsers,
  demoAssignmentSubmissions,
  demoAssignments,
  demoAssessments,
  demoAssessmentQuestionChoices,
  demoAssessmentQuestions,
  demoAttendanceRecords,
  demoAuditLogs,
  demoContentItems,
  demoGradeEntries,
  demoGradeEntryHistory,
  demoGradeItems,
  demoInstitutionMemberships,
  demoInstitutions,
  demoNotificationRecipients,
  demoNotifications,
  demoOfferingEnrollments,
  demoPlatformAdministrators,
  demoRooms,
  demoScheduledSessionTeachers,
  demoScheduledSessions,
  demoSessionTypes,
  demoSubjectOfferings,
  demoSubjects,
  demoTeachingAssignments,
} from "./demo-data.js";

export type DemoSeedDb = PostgresJsDatabase<typeof schema>;

export type DemoSeedErrorCode = "DEMO_SEED_ROLE_MISSING";

/** Plain Error subclass carrying a stable operator-facing `code`. */
export class DemoSeedError extends Error {
  readonly code: DemoSeedErrorCode;

  constructor(code: DemoSeedErrorCode, message: string) {
    super(message);
    this.name = "DemoSeedError";
    this.code = code;
  }
}

export interface DemoSeedResult {
  /** Row count per seeded table, scoped to the demo institution/personas. */
  counts: Readonly<Record<string, number>>;
}

/** Structural subset shared by the database handle and its transactions. */
type CountDb = Pick<DemoSeedDb, "select">;

async function countRows(
  db: CountDb,
  table: AnyPgTable,
  where?: SQL,
): Promise<number> {
  const query = db.select({ value: count() }).from(table);
  const rows = where === undefined ? await query : await query.where(where);
  return rows[0]?.value ?? 0;
}

const PERSONA_USER_IDS: string[] = LOCAL_PERSONAS.map(
  (persona) => persona.userId,
);

const MEMBERSHIP_IDS: string[] = [...DEMO_MEMBERSHIP_IDS];

const ADMIN_USER_ID: string = PERSONA_USER_IDS[0] ?? "";

async function readAuthSubjectCount(db: Pick<DemoSeedDb, "execute">): Promise<number> {
  const result = (await db.execute(sql`
    select count(*)::int as count
    from auth.users
    where id in (${sql.join(PERSONA_USER_IDS.map((id) => sql`${id}`), sql`, `)})
  `)) as unknown as Array<{ count: number | string }>;

  return Number(result[0]?.count ?? 0);
}

/**
 * Provision the demo universe in one transaction.
 *
 * Order matters: local identity subjects -> tenancy -> roles -> structure ->
 * offerings -> participation -> coursework -> grades -> content -> audit.
 */
export async function runDemoSeed(db: DemoSeedDb): Promise<DemoSeedResult> {
  return db.transaction(async (tx) => {
    // 0. System roles must already exist (pnpm db:seed:system).
    const roleRows = await tx
      .select({ id: schema.roles.id, key: schema.roles.key })
      .from(schema.roles);
    const roleIdByKey = new Map(roleRows.map((row) => [row.key, row.id]));

    const membershipRoleRows = LOCAL_PERSONAS.map((persona, index) => {
      const membershipId = DEMO_MEMBERSHIP_IDS[index];
      const roleId = roleIdByKey.get(persona.role);
      if (membershipId === undefined) {
        throw new DemoSeedError(
          "DEMO_SEED_ROLE_MISSING",
          `demo seed: missing membership id for persona ${persona.email}`,
        );
      }
      if (roleId === undefined) {
        throw new DemoSeedError(
          "DEMO_SEED_ROLE_MISSING",
          `system role "${persona.role}" not found - run pnpm db:seed:system first`,
        );
      }
      return { membership_id: membershipId, role_id: roleId };
    });

    // 1. Local identity subject registry (project-owned auth.users stub).
    for (const persona of LOCAL_PERSONAS) {
      await tx.execute(sql`
        insert into auth.users (id)
        values (${persona.userId})
        on conflict do nothing
      `);
    }

    // 2. Tenancy.
    await tx.insert(schema.institutions).values(demoInstitutions).onConflictDoNothing();
    await tx
      .insert(schema.application_users)
      .values(demoApplicationUsers)
      .onConflictDoNothing();
    await tx
      .insert(schema.institution_memberships)
      .values(demoInstitutionMemberships)
      .onConflictDoNothing();
    await tx
      .insert(schema.membership_roles)
      .values(membershipRoleRows)
      .onConflictDoNothing();
    await tx
      .insert(schema.platform_administrators)
      .values(demoPlatformAdministrators)
      .onConflictDoNothing();

    // 3. Academic structure.
    await tx.insert(schema.academic_years).values(demoAcademicYears).onConflictDoNothing();
    await tx.insert(schema.academic_terms).values(demoAcademicTerms).onConflictDoNothing();

    // Ensure the demo academic year has lifecycle_status = 'current' (migration backfill may have set it to 'closed')
    await tx.execute(sql`
      UPDATE academic_years
      SET lifecycle_status = 'current'::academic_year_lifecycle_status
      WHERE id = ${DEMO_ACADEMIC_YEAR_ID}
        AND institution_id = ${DEMO_INSTITUTION_ID}
    `);

    // Set default academic year for the demo institution config
    await tx.execute(sql`
      UPDATE institution_configs
      SET default_academic_year_id = ${DEMO_ACADEMIC_YEAR_ID},
          version = version + 1,
          updated_at = now()
      WHERE institution_id = ${DEMO_INSTITUTION_ID}
        AND (default_academic_year_id IS NULL OR default_academic_year_id != ${DEMO_ACADEMIC_YEAR_ID})
    `);
    await tx
      .insert(schema.academic_programs)
      .values(demoAcademicPrograms)
      .onConflictDoNothing();
    await tx.insert(schema.academic_levels).values(demoAcademicLevels).onConflictDoNothing();
    await tx
      .insert(schema.academic_cohorts)
      .values(demoAcademicCohorts)
      .onConflictDoNothing();

    // 4. Catalogues + offerings.
    await tx.insert(schema.subjects).values(demoSubjects).onConflictDoNothing();
    await tx.insert(schema.rooms).values(demoRooms).onConflictDoNothing();
    await tx.insert(schema.session_types).values(demoSessionTypes).onConflictDoNothing();
    await tx
      .insert(schema.subject_offerings)
      .values(demoSubjectOfferings)
      .onConflictDoNothing();

    // 5. Participation.
    await tx
      .insert(schema.teaching_assignments)
      .values(demoTeachingAssignments)
      .onConflictDoNothing();
    await tx
      .insert(schema.academic_enrollments)
      .values(demoAcademicEnrollments)
      .onConflictDoNothing();
    await tx
      .insert(schema.offering_enrollments)
      .values(demoOfferingEnrollments)
      .onConflictDoNothing();

    // 6. Scheduling.
    await tx
      .insert(schema.scheduled_sessions)
      .values(demoScheduledSessions)
      .onConflictDoNothing();
    await tx
      .insert(schema.scheduled_session_teachers)
      .values(demoScheduledSessionTeachers)
      .onConflictDoNothing();

    // 7. Coursework.
    await tx.insert(schema.assignments).values(demoAssignments).onConflictDoNothing();
    await tx
      .insert(schema.assignment_submissions)
      .values(demoAssignmentSubmissions)
      .onConflictDoNothing();
    await tx.insert(schema.assessments).values(demoAssessments).onConflictDoNothing();
    await tx
      .insert(schema.assessment_questions)
      .values(demoAssessmentQuestions)
      .onConflictDoNothing();
    await tx
      .insert(schema.assessment_question_choices)
      .values(demoAssessmentQuestionChoices)
      .onConflictDoNothing();

    // 8. Grades.
    await tx.insert(schema.grade_items).values(demoGradeItems).onConflictDoNothing();
    await tx.insert(schema.grade_entries).values(demoGradeEntries).onConflictDoNothing();
    await tx
      .insert(schema.grade_entry_history)
      .values(demoGradeEntryHistory)
      .onConflictDoNothing();

    // 9. Content + engagement.
    await tx.insert(schema.content_items).values(demoContentItems).onConflictDoNothing();
    await tx.insert(schema.announcements).values(demoAnnouncements).onConflictDoNothing();
    await tx.insert(schema.notifications).values(demoNotifications).onConflictDoNothing();
    await tx
      .insert(schema.notification_recipients)
      .values(demoNotificationRecipients)
      .onConflictDoNothing();
    await tx
      .insert(schema.attendance_records)
      .values(demoAttendanceRecords)
      .onConflictDoNothing();

    // 10. Audit trail.
    await tx.insert(schema.audit_logs).values(demoAuditLogs).onConflictDoNothing();

    // 11. Report counts (seed-scoped) — proof of idempotency when re-run.
    const counts: Record<string, number> = {
      authUsers: await readAuthSubjectCount(tx),
      applicationUsers: await countRows(
        tx,
        schema.application_users,
        inArray(schema.application_users.id, PERSONA_USER_IDS),
      ),
      membershipRoles: await countRows(
        tx,
        schema.membership_roles,
        inArray(schema.membership_roles.membership_id, MEMBERSHIP_IDS),
      ),
      platformAdministrators: await countRows(
        tx,
        schema.platform_administrators,
        eq(schema.platform_administrators.user_id, ADMIN_USER_ID),
      ),
    };

    const entries: Array<[string, Promise<number>]> = [
      ["institutions", countRows(tx, schema.institutions, eq(schema.institutions.id, DEMO_INSTITUTION_ID))],
      ["memberships", countRows(tx, schema.institution_memberships, eq(schema.institution_memberships.institution_id, DEMO_INSTITUTION_ID))],
      ["academicYears", countRows(tx, schema.academic_years, eq(schema.academic_years.institution_id, DEMO_INSTITUTION_ID))],
      ["academicTerms", countRows(tx, schema.academic_terms, eq(schema.academic_terms.institution_id, DEMO_INSTITUTION_ID))],
      ["academicPrograms", countRows(tx, schema.academic_programs, eq(schema.academic_programs.institution_id, DEMO_INSTITUTION_ID))],
      ["academicLevels", countRows(tx, schema.academic_levels, eq(schema.academic_levels.institution_id, DEMO_INSTITUTION_ID))],
      ["academicCohorts", countRows(tx, schema.academic_cohorts, eq(schema.academic_cohorts.institution_id, DEMO_INSTITUTION_ID))],
      ["subjects", countRows(tx, schema.subjects, eq(schema.subjects.institution_id, DEMO_INSTITUTION_ID))],
      ["rooms", countRows(tx, schema.rooms, eq(schema.rooms.institution_id, DEMO_INSTITUTION_ID))],
      ["sessionTypes", countRows(tx, schema.session_types, eq(schema.session_types.institution_id, DEMO_INSTITUTION_ID))],
      ["subjectOfferings", countRows(tx, schema.subject_offerings, eq(schema.subject_offerings.institution_id, DEMO_INSTITUTION_ID))],
      ["teachingAssignments", countRows(tx, schema.teaching_assignments, eq(schema.teaching_assignments.institution_id, DEMO_INSTITUTION_ID))],
      ["academicEnrollments", countRows(tx, schema.academic_enrollments, eq(schema.academic_enrollments.institution_id, DEMO_INSTITUTION_ID))],
      ["offeringEnrollments", countRows(tx, schema.offering_enrollments, eq(schema.offering_enrollments.institution_id, DEMO_INSTITUTION_ID))],
      ["scheduledSessions", countRows(tx, schema.scheduled_sessions, eq(schema.scheduled_sessions.institution_id, DEMO_INSTITUTION_ID))],
      ["scheduledSessionTeachers", countRows(tx, schema.scheduled_session_teachers, eq(schema.scheduled_session_teachers.institution_id, DEMO_INSTITUTION_ID))],
      ["assignments", countRows(tx, schema.assignments, eq(schema.assignments.institution_id, DEMO_INSTITUTION_ID))],
      ["assignmentSubmissions", countRows(tx, schema.assignment_submissions, eq(schema.assignment_submissions.institution_id, DEMO_INSTITUTION_ID))],
      ["assessments", countRows(tx, schema.assessments, eq(schema.assessments.institution_id, DEMO_INSTITUTION_ID))],
      ["assessmentQuestions", countRows(tx, schema.assessment_questions, eq(schema.assessment_questions.institution_id, DEMO_INSTITUTION_ID))],
      ["assessmentQuestionChoices", countRows(tx, schema.assessment_question_choices, eq(schema.assessment_question_choices.institution_id, DEMO_INSTITUTION_ID))],
      ["gradeItems", countRows(tx, schema.grade_items, eq(schema.grade_items.institution_id, DEMO_INSTITUTION_ID))],
      ["gradeEntries", countRows(tx, schema.grade_entries, eq(schema.grade_entries.institution_id, DEMO_INSTITUTION_ID))],
      ["gradeEntryHistory", countRows(tx, schema.grade_entry_history, eq(schema.grade_entry_history.institution_id, DEMO_INSTITUTION_ID))],
      ["contentItems", countRows(tx, schema.content_items, eq(schema.content_items.institution_id, DEMO_INSTITUTION_ID))],
      ["announcements", countRows(tx, schema.announcements, eq(schema.announcements.institution_id, DEMO_INSTITUTION_ID))],
      ["notifications", countRows(tx, schema.notifications, eq(schema.notifications.institution_id, DEMO_INSTITUTION_ID))],
      ["notificationRecipients", countRows(tx, schema.notification_recipients, eq(schema.notification_recipients.institution_id, DEMO_INSTITUTION_ID))],
      ["attendanceRecords", countRows(tx, schema.attendance_records, eq(schema.attendance_records.institution_id, DEMO_INSTITUTION_ID))],
      ["auditLogs", countRows(tx, schema.audit_logs, eq(schema.audit_logs.institution_id, DEMO_INSTITUTION_ID))],
    ];

    for (const [key, promise] of entries) {
      counts[key] = await promise;
    }

    return { counts };
  });
}
