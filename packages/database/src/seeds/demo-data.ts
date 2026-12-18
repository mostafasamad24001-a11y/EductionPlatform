import { LOCAL_PERSONAS } from "@education-template/shared";
import type * as schema from "../schema/index.js";

/**
 * Deterministic demo universe — data only (no I/O, no side effects).
 *
 * Every row is identified by a fixed UUID so the seed can be re-run against
 * the same database forever: every insert uses ON CONFLICT DO NOTHING on the
 * primary key, which makes the whole seed idempotent and byte-stable.
 *
 * The personas (application_users) come from @education-template/shared so the
 * local auth allowlist, this seed and the web login picker cannot drift apart.
 *
 * IDs are namespaced by the `d0000000-...` prefix; persona IDs use the
 * `10000000-...` prefix published by the shared persona list.
 */

type Insert<T extends { $inferInsert: unknown }> = T["$inferInsert"];

/** Fixed business timestamp for every seeded event (created_at still defaults). */
export const DEMO_SEED_TS = new Date(Date.UTC(2025, 8, 1, 8, 0, 0));

/** Deterministic UUID builder: did("0001") -> d0000000-0000-4000-8000-000000000001 */
export function did(suffix: string): string {
  return `d0000000-0000-4000-8000-00000000${suffix}`;
}

export const DEMO_INSTITUTION_ID = did("0001");
export const DEMO_ACADEMIC_YEAR_ID = did("0002");

/**
 * Four terms and four cohorts.
 *
 * The schema enforces `UNIQUE (institution, term, status)` and
 * `UNIQUE (cohort, status)` on subject_offerings, so an institution can run at
 * most one active offering per term AND per cohort. The demo therefore places
 * one offering in each term/cohort pair and enrolls every student in each
 * cohort, so every offering enrollment points at an academic enrollment whose
 * cohort matches the offering's cohort.
 */
export const DEMO_TERM_IDS: readonly string[] = [
  did("0003"),
  did("0004"),
  did("0005"),
  did("0006"),
];

export const DEMO_PROGRAM_ID = did("0007");
export const DEMO_LEVEL_ID = did("0008");

export const DEMO_COHORT_IDS: readonly string[] = [
  did("0009"),
  did("000a"),
  did("000b"),
  did("000c"),
];

export const DEMO_SUBJECT_IDS = {
  mathematics: did("0010"),
  physics: did("0011"),
  computerScience: did("0012"),
  english: did("0013"),
} as const;

export const DEMO_ROOM_IDS = {
  hallA: did("0014"),
  lab1: did("0015"),
} as const;

export const DEMO_SESSION_TYPE_IDS = {
  lecture: did("0016"),
  laboratory: did("0017"),
} as const;

export const DEMO_OFFERING_IDS = {
  mathematics: did("0020"),
  physics: did("0021"),
  computerScience: did("0022"),
  english: did("0023"),
} as const;

/** Membership id per persona (index aligned with LOCAL_PERSONAS order). */
export const DEMO_MEMBERSHIP_IDS: readonly string[] = [
  did("0030"),
  did("0031"),
  did("0032"),
  did("0033"),
  did("0034"),
  did("0035"),
  did("0036"),
  did("0037"),
];

export const DEMO_PLATFORM_ADMIN_ID = did("0150");

const PERSONA_BY_INDEX = LOCAL_PERSONAS;

export function personaUserId(index: number): string {
  const persona = PERSONA_BY_INDEX[index];
  if (!persona) {
    throw new Error(`demo seed: unknown persona index ${index}`);
  }
  return persona.userId;
}

export function membershipId(index: number): string {
  const id = DEMO_MEMBERSHIP_IDS[index];
  if (!id) {
    throw new Error(`demo seed: unknown membership index ${index}`);
  }
  return id;
}

const ADMIN = 0;
const TEACHER_1 = 1;
const TEACHER_2 = 2;
const STUDENTS = [3, 4, 5, 6, 7];

// ---------------------------------------------------------------------------
// Identity + tenancy
// ---------------------------------------------------------------------------

export const demoInstitutions: Insert<typeof schema.institutions>[] = [
  {
    id: DEMO_INSTITUTION_ID,
    name: "Riverside Academy",
    slug: "riverside-academy",
    status: "active",
    default_language: "en",
    timezone: "UTC",
  },
];

export const demoApplicationUsers: Insert<typeof schema.application_users>[] =
  PERSONA_BY_INDEX.map((persona) => ({
    id: persona.userId,
    auth_user_id: persona.userId,
    email: persona.email,
    display_name: persona.displayName,
    first_name: persona.firstName,
    last_name: persona.lastName,
    preferred_language: "en" as const,
    status: "active" as const,
  }));

export const demoInstitutionMemberships: Insert<
  typeof schema.institution_memberships
>[] = PERSONA_BY_INDEX.map((persona, index) => ({
  id: membershipId(index),
  user_id: persona.userId,
  institution_id: DEMO_INSTITUTION_ID,
  status: "active" as const,
  joined_at: DEMO_SEED_TS,
}));

export const demoPlatformAdministrators: Insert<
  typeof schema.platform_administrators
>[] = [
  {
    id: DEMO_PLATFORM_ADMIN_ID,
    user_id: personaUserId(ADMIN),
    status: "active",
    granted_at: DEMO_SEED_TS,
  },
];

// ---------------------------------------------------------------------------
// Academic structure
// ---------------------------------------------------------------------------

export const demoAcademicYears: Insert<typeof schema.academic_years>[] = [
  {
    id: DEMO_ACADEMIC_YEAR_ID,
    institution_id: DEMO_INSTITUTION_ID,
    name: "2025/2026",
    start_date: "2025-09-01",
    end_date: "2026-06-30",
    status: "active",
    lifecycle_status: "current",
  },
];

export const demoAcademicTerms: Insert<typeof schema.academic_terms>[] = [
  {
    id: DEMO_TERM_IDS[0] as string,
    institution_id: DEMO_INSTITUTION_ID,
    academic_year_id: DEMO_ACADEMIC_YEAR_ID,
    sequence: 1,
    name: "Term 1",
    start_date: "2025-09-01",
    end_date: "2025-10-31",
    status: "active",
  },
  {
    id: DEMO_TERM_IDS[1] as string,
    institution_id: DEMO_INSTITUTION_ID,
    academic_year_id: DEMO_ACADEMIC_YEAR_ID,
    sequence: 2,
    name: "Term 2",
    start_date: "2025-11-01",
    end_date: "2025-12-31",
    status: "active",
  },
  {
    id: DEMO_TERM_IDS[2] as string,
    institution_id: DEMO_INSTITUTION_ID,
    academic_year_id: DEMO_ACADEMIC_YEAR_ID,
    sequence: 3,
    name: "Term 3",
    start_date: "2026-01-01",
    end_date: "2026-02-28",
    status: "active",
  },
  {
    id: DEMO_TERM_IDS[3] as string,
    institution_id: DEMO_INSTITUTION_ID,
    academic_year_id: DEMO_ACADEMIC_YEAR_ID,
    sequence: 4,
    name: "Term 4",
    start_date: "2026-03-01",
    end_date: "2026-06-30",
    status: "active",
  },
];

export const demoAcademicPrograms: Insert<typeof schema.academic_programs>[] = [
  {
    id: DEMO_PROGRAM_ID,
    institution_id: DEMO_INSTITUTION_ID,
    code: "CS-BS",
    name: "B.Sc. Computer Science",
    description: "Demo undergraduate programme",
    status: "active",
  },
];

export const demoAcademicLevels: Insert<typeof schema.academic_levels>[] = [
  {
    id: DEMO_LEVEL_ID,
    institution_id: DEMO_INSTITUTION_ID,
    academic_program_id: DEMO_PROGRAM_ID,
    sequence: 1,
    name: "Level 1",
    status: "active",
  },
];

export const demoAcademicCohorts: Insert<typeof schema.academic_cohorts>[] = [
  "Cohort 1",
  "Cohort 2",
  "Cohort 3",
  "Cohort 4",
].map((name, index) => ({
  id: DEMO_COHORT_IDS[index] as string,
  institution_id: DEMO_INSTITUTION_ID,
  academic_year_id: DEMO_ACADEMIC_YEAR_ID,
  academic_program_id: DEMO_PROGRAM_ID,
  academic_level_id: DEMO_LEVEL_ID,
  name,
  capacity: 40,
  status: "active" as const,
}));

// ---------------------------------------------------------------------------
// Catalogues + offerings
// ---------------------------------------------------------------------------

export const demoSubjects: Insert<typeof schema.subjects>[] = [
  {
    id: DEMO_SUBJECT_IDS.mathematics,
    institution_id: DEMO_INSTITUTION_ID,
    code: "MATH101",
    name: "Mathematics",
    status: "active",
  },
  {
    id: DEMO_SUBJECT_IDS.physics,
    institution_id: DEMO_INSTITUTION_ID,
    code: "PHY101",
    name: "Physics",
    status: "active",
  },
  {
    id: DEMO_SUBJECT_IDS.computerScience,
    institution_id: DEMO_INSTITUTION_ID,
    code: "CS101",
    name: "Computer Science",
    status: "active",
  },
  {
    id: DEMO_SUBJECT_IDS.english,
    institution_id: DEMO_INSTITUTION_ID,
    code: "ENG101",
    name: "English",
    status: "active",
  },
];

export const demoRooms: Insert<typeof schema.rooms>[] = [
  {
    id: DEMO_ROOM_IDS.hallA,
    institution_id: DEMO_INSTITUTION_ID,
    name: "Hall A",
    code: "A-101",
    building: "Main",
    floor: "1",
    status: "active",
  },
  {
    id: DEMO_ROOM_IDS.lab1,
    institution_id: DEMO_INSTITUTION_ID,
    name: "Lab 1",
    code: "L-01",
    building: "Science",
    floor: "G",
    status: "active",
  },
];

export const demoSessionTypes: Insert<typeof schema.session_types>[] = [
  {
    id: DEMO_SESSION_TYPE_IDS.lecture,
    institution_id: DEMO_INSTITUTION_ID,
    name: "Lecture",
    code: "LEC",
    status: "active",
  },
  {
    id: DEMO_SESSION_TYPE_IDS.laboratory,
    institution_id: DEMO_INSTITUTION_ID,
    name: "Laboratory",
    code: "LAB",
    status: "active",
  },
];

export const demoSubjectOfferings: Insert<typeof schema.subject_offerings>[] =
  [
    {
      id: DEMO_OFFERING_IDS.mathematics,
      subjectId: DEMO_SUBJECT_IDS.mathematics,
    },
    { id: DEMO_OFFERING_IDS.physics, subjectId: DEMO_SUBJECT_IDS.physics },
    {
      id: DEMO_OFFERING_IDS.computerScience,
      subjectId: DEMO_SUBJECT_IDS.computerScience,
    },
    { id: DEMO_OFFERING_IDS.english, subjectId: DEMO_SUBJECT_IDS.english },
  ].map(({ id, subjectId }, index) => ({
    id,
    institution_id: DEMO_INSTITUTION_ID,
    subject_id: subjectId,
    academic_term_id: DEMO_TERM_IDS[index] as string,
    academic_cohort_id: DEMO_COHORT_IDS[index] as string,
    status: "active" as const,
  }));

// ---------------------------------------------------------------------------
// Participation: teaching, enrollment, scheduling
// ---------------------------------------------------------------------------

export const DEMO_OFFERING_ID_LIST: readonly string[] = [
  DEMO_OFFERING_IDS.mathematics,
  DEMO_OFFERING_IDS.physics,
  DEMO_OFFERING_IDS.computerScience,
  DEMO_OFFERING_IDS.english,
];

/** teacher1 teaches Mathematics + Physics; teacher2 teaches CS + English. */
export const demoTeachingAssignments: Insert<
  typeof schema.teaching_assignments
>[] = [
  {
    id: did("0070"),
    institution_id: DEMO_INSTITUTION_ID,
    institution_membership_id: membershipId(TEACHER_1),
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
  },
  {
    id: did("0071"),
    institution_id: DEMO_INSTITUTION_ID,
    institution_membership_id: membershipId(TEACHER_1),
    subject_offering_id: DEMO_OFFERING_IDS.physics,
  },
  {
    id: did("0072"),
    institution_id: DEMO_INSTITUTION_ID,
    institution_membership_id: membershipId(TEACHER_2),
    subject_offering_id: DEMO_OFFERING_IDS.computerScience,
  },
  {
    id: did("0073"),
    institution_id: DEMO_INSTITUTION_ID,
    institution_membership_id: membershipId(TEACHER_2),
    subject_offering_id: DEMO_OFFERING_IDS.english,
  },
];

/** Academic enrollment id: one per (student, cohort) pair. */
function enrollmentId(studentIndex: number, cohortIndex: number): string {
  return did((0x40 + studentIndex * 4 + cohortIndex)
    .toString(16)
    .padStart(4, "0"));
}

/** Offering enrollment id: one per (student, offering) pair. */
function offeringEnrollmentId(
  studentIndex: number,
  offeringIndex: number,
): string {
  return did((0x54 + studentIndex * 4 + offeringIndex)
    .toString(16)
    .padStart(4, "0"));
}

/** Offering index n is hosted by cohort index n, so the pair indexes match. */
export const demoAcademicEnrollments: Insert<
  typeof schema.academic_enrollments
>[] = STUDENTS.flatMap((personaIndex, studentIndex) =>
  DEMO_COHORT_IDS.map((cohortId, cohortIndex) => ({
    id: enrollmentId(studentIndex, cohortIndex),
    institution_id: DEMO_INSTITUTION_ID,
    institution_membership_id: membershipId(personaIndex),
    academic_cohort_id: cohortId,
    status: "active" as const,
  })),
);

export const demoOfferingEnrollments: Insert<
  typeof schema.offering_enrollments
>[] = STUDENTS.flatMap((personaIndex, studentIndex) =>
  DEMO_OFFERING_ID_LIST.map((offeringId, offeringIndex) => ({
    id: offeringEnrollmentId(studentIndex, offeringIndex),
    institution_id: DEMO_INSTITUTION_ID,
    academic_enrollment_id: enrollmentId(studentIndex, offeringIndex),
    institution_membership_id: membershipId(personaIndex),
    subject_offering_id: offeringId,
    status: "active" as const,
  })),
);

/** One session per offering, dated inside that offering's term. */
const DEMO_SESSION_DATES = [
  "2025-09-08",
  "2025-11-10",
  "2026-01-12",
  "2026-03-09",
] as const;

export const demoScheduledSessions: Insert<typeof schema.scheduled_sessions>[] =
  DEMO_OFFERING_ID_LIST.map((offeringId, index) => ({
    id: did((0x80 + index).toString(16).padStart(4, "0")),
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: offeringId,
    date: DEMO_SESSION_DATES[index] as string,
    start_time: index === 2 ? "11:00:00" : "09:00:00",
    end_time: index === 2 ? "12:30:00" : "10:30:00",
    room_id: index === 2 ? DEMO_ROOM_IDS.lab1 : DEMO_ROOM_IDS.hallA,
    session_type_id:
      index === 2
        ? DEMO_SESSION_TYPE_IDS.laboratory
        : DEMO_SESSION_TYPE_IDS.lecture,
    location: index === 2 ? "Lab 1" : "Hall A",
    status: "scheduled" as const,
  }));

export const demoScheduledSessionTeachers: Insert<
  typeof schema.scheduled_session_teachers
>[] = DEMO_OFFERING_ID_LIST.map((_offeringId, index) => ({
  id: did((0x90 + index).toString(16).padStart(4, "0")),
  institution_id: DEMO_INSTITUTION_ID,
  scheduled_session_id: did((0x80 + index).toString(16).padStart(4, "0")),
  institution_membership_id: membershipId(index < 2 ? TEACHER_1 : TEACHER_2),
}));

// ---------------------------------------------------------------------------
// Coursework: assignments, submissions, assessment
// ---------------------------------------------------------------------------

export const DEMO_ASSIGNMENT_IDS = {
  problemSet: did("00a0"),
  labReport: did("00a1"),
} as const;

export const demoAssignments: Insert<typeof schema.assignments>[] = [
  {
    id: DEMO_ASSIGNMENT_IDS.problemSet,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    title: "Problem Set 1",
    instructions: "Solve exercises 1-8 from chapter 1.",
    status: "published",
    opens_at: new Date(Date.UTC(2025, 9, 1, 8, 0, 0)),
    due_at: new Date(Date.UTC(2025, 9, 15, 23, 59, 0)),
    closes_at: new Date(Date.UTC(2025, 9, 15, 23, 59, 0)),
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
  {
    id: DEMO_ASSIGNMENT_IDS.labReport,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.computerScience,
    title: "Lab 1 Report",
    instructions: "Submit the report for the first laboratory session.",
    status: "published",
    opens_at: new Date(Date.UTC(2026, 0, 5, 8, 0, 0)),
    due_at: new Date(Date.UTC(2026, 0, 26, 23, 59, 0)),
    closes_at: new Date(Date.UTC(2026, 0, 26, 23, 59, 0)),
    created_by_membership_id: membershipId(TEACHER_2),
    updated_by_membership_id: membershipId(TEACHER_2),
  },
];

export const demoAssignmentSubmissions: Insert<
  typeof schema.assignment_submissions
>[] = [
  { studentIndex: 0, assignmentId: DEMO_ASSIGNMENT_IDS.problemSet, offeringId: DEMO_OFFERING_IDS.mathematics, offeringIndex: 0 },
  { studentIndex: 1, assignmentId: DEMO_ASSIGNMENT_IDS.problemSet, offeringId: DEMO_OFFERING_IDS.mathematics, offeringIndex: 0 },
  { studentIndex: 2, assignmentId: DEMO_ASSIGNMENT_IDS.problemSet, offeringId: DEMO_OFFERING_IDS.mathematics, offeringIndex: 0 },
  { studentIndex: 0, assignmentId: DEMO_ASSIGNMENT_IDS.labReport, offeringId: DEMO_OFFERING_IDS.computerScience, offeringIndex: 2 },
  { studentIndex: 1, assignmentId: DEMO_ASSIGNMENT_IDS.labReport, offeringId: DEMO_OFFERING_IDS.computerScience, offeringIndex: 2 },
].map((row, index) => ({
  id: did((0xb0 + index).toString(16).padStart(4, "0")),
  institution_id: DEMO_INSTITUTION_ID,
  subject_offering_id: row.offeringId,
  assignment_id: row.assignmentId,
  offering_enrollment_id: offeringEnrollmentId(row.studentIndex, row.offeringIndex),
  text_content: "Submitted work for the demo assignment.",
  submitted_at:
    row.offeringIndex === 2
      ? new Date(Date.UTC(2026, 0, 25, 18, 0, 0))
      : new Date(Date.UTC(2025, 8, 14, 18, 0, 0)),
}));

export const DEMO_ASSESSMENT_ID = did("00c0");

export const demoAssessments: Insert<typeof schema.assessments>[] = [
  {
    id: DEMO_ASSESSMENT_ID,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    title: "Unit Quiz 1",
    instructions: "Answer every question. You have one attempt.",
    status: "published",
    opens_at: new Date(Date.UTC(2025, 9, 20, 8, 0, 0)),
    due_at: new Date(Date.UTC(2025, 9, 22, 23, 59, 0)),
    closes_at: new Date(Date.UTC(2025, 9, 22, 23, 59, 0)),
    time_limit_minutes: 30,
    max_attempts: 2,
    shuffle_questions: false,
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
];

export const DEMO_QUESTION_IDS = {
  trueFalse: did("00c1"),
  singleChoice: did("00c2"),
} as const;

export const demoAssessmentQuestions: Insert<
  typeof schema.assessment_questions
>[] = [
  {
    id: DEMO_QUESTION_IDS.trueFalse,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    assessment_id: DEMO_ASSESSMENT_ID,
    question_type: "true_false",
    text: "The derivative of x squared is 2x.",
    points: "5.00",
    sequence: 1,
    correct_boolean: true,
  },
  {
    id: DEMO_QUESTION_IDS.singleChoice,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    assessment_id: DEMO_ASSESSMENT_ID,
    question_type: "single_choice",
    text: "Which of these is a prime number?",
    points: "5.00",
    sequence: 2,
    correct_boolean: null,
  },
];

export const demoAssessmentQuestionChoices: Insert<
  typeof schema.assessment_question_choices
>[] = [
  { suffix: "00c3", text: "21", isCorrect: false, sequence: 1 },
  { suffix: "00c4", text: "23", isCorrect: true, sequence: 2 },
].map((choice) => ({
  id: did(choice.suffix),
  institution_id: DEMO_INSTITUTION_ID,
  subject_offering_id: DEMO_OFFERING_IDS.mathematics,
  assessment_id: DEMO_ASSESSMENT_ID,
  question_id: DEMO_QUESTION_IDS.singleChoice,
  text: choice.text,
  sequence: choice.sequence,
  is_correct: choice.isCorrect,
}));

// ---------------------------------------------------------------------------
// Grades
// ---------------------------------------------------------------------------

export const DEMO_GRADE_ITEM_IDS = {
  homework: did("00d0"),
  quiz: did("00d1"),
} as const;

export const demoGradeItems: Insert<typeof schema.grade_items>[] = [
  {
    id: DEMO_GRADE_ITEM_IDS.homework,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    name: "Homework Total",
    source_type: "manual",
    max_points: "100.00",
    status: "released",
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
  {
    id: DEMO_GRADE_ITEM_IDS.quiz,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    name: "Unit Quiz 1",
    source_type: "assessment",
    source_assessment_id: DEMO_ASSESSMENT_ID,
    max_points: "10.00",
    status: "released",
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
];

const DEMO_HOMEWORK_POINTS = ["88.00", "92.00", "79.50", "85.00", "90.00"];

/** grade entry id -> the row it records (used for history + audit). */
export const DEMO_GRADE_ENTRY_IDS: readonly string[] = DEMO_HOMEWORK_POINTS.map(
  (_points, index) => did((0xe0 + index).toString(16).padStart(4, "0")),
);
export const DEMO_QUIZ_GRADE_ENTRY_ID = did("00e5");

export const demoGradeEntries: Insert<typeof schema.grade_entries>[] = [
  ...DEMO_HOMEWORK_POINTS.map((points, index) => ({
    id: DEMO_GRADE_ENTRY_IDS[index] as string,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    grade_item_id: DEMO_GRADE_ITEM_IDS.homework,
    offering_enrollment_id: offeringEnrollmentId(index, 0),
    points,
    source_attempt_id: null,
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  })),
  {
    id: DEMO_QUIZ_GRADE_ENTRY_ID,
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    grade_item_id: DEMO_GRADE_ITEM_IDS.quiz,
    offering_enrollment_id: offeringEnrollmentId(0, 0),
    points: "8.50",
    source_attempt_id: null,
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
];

export const demoGradeEntryHistory: Insert<
  typeof schema.grade_entry_history
>[] = [
  ...DEMO_GRADE_ENTRY_IDS.map((entryId, index) => ({
    entryId,
    gradeItemId: DEMO_GRADE_ITEM_IDS.homework,
    offeringEnrollmentId: offeringEnrollmentId(index, 0),
    pointsAfter: DEMO_HOMEWORK_POINTS[index] as string,
  })),
  {
    entryId: DEMO_QUIZ_GRADE_ENTRY_ID,
    gradeItemId: DEMO_GRADE_ITEM_IDS.quiz,
    offeringEnrollmentId: offeringEnrollmentId(0, 0),
    pointsAfter: "8.50",
  },
].map((row, index) => ({
  id: did((0xf0 + index).toString(16).padStart(4, "0")),
  institution_id: DEMO_INSTITUTION_ID,
  subject_offering_id: DEMO_OFFERING_IDS.mathematics,
  grade_item_id: row.gradeItemId,
  offering_enrollment_id: row.offeringEnrollmentId,
  grade_entry_id: row.entryId,
  action: "created" as const,
  change_origin: "manual" as const,
  points_before: null,
  points_after: row.pointsAfter,
  source_attempt_id_before: null,
  source_attempt_id_after: null,
  actor_membership_id: membershipId(TEACHER_1),
  occurred_at: DEMO_SEED_TS,
}));

// ---------------------------------------------------------------------------
// Content, announcements, notifications, attendance, audit
// ---------------------------------------------------------------------------

export const demoContentItems: Insert<typeof schema.content_items>[] = [
  {
    id: did("0100"),
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.mathematics,
    title: "Course Syllabus",
    description: "Term 1 syllabus and weekly plan.",
    content_type: "url",
    external_url: "https://example.com/syllabus",
    status: "published",
    created_by_membership_id: membershipId(TEACHER_1),
    updated_by_membership_id: membershipId(TEACHER_1),
  },
  {
    id: did("0101"),
    institution_id: DEMO_INSTITUTION_ID,
    subject_offering_id: DEMO_OFFERING_IDS.computerScience,
    title: "Week 1 Slides",
    description: "Introduction slides.",
    content_type: "file",
    external_url: null,
    status: "published",
    created_by_membership_id: membershipId(TEACHER_2),
    updated_by_membership_id: membershipId(TEACHER_2),
  },
];

export const DEMO_ANNOUNCEMENT_IDS = {
  welcome: did("0110"),
  midterm: did("0111"),
} as const;

export const demoAnnouncements: Insert<typeof schema.announcements>[] = [
  {
    id: DEMO_ANNOUNCEMENT_IDS.welcome,
    institution_id: DEMO_INSTITUTION_ID,
    author_id: membershipId(TEACHER_1),
    title: "Welcome to Term 1",
    body: "Classes start on 6 October. Check your timetable.",
    status: "published",
    visibility: "all",
    pinned: true,
    published_at: DEMO_SEED_TS,
  },
  {
    id: DEMO_ANNOUNCEMENT_IDS.midterm,
    institution_id: DEMO_INSTITUTION_ID,
    author_id: membershipId(ADMIN),
    title: "Midterm Schedule",
    body: "Midterm assessments run during week 8.",
    status: "published",
    visibility: "students",
    pinned: false,
    published_at: DEMO_SEED_TS,
  },
];

export const demoNotifications: Insert<typeof schema.notifications>[] = [
  {
    id: did("0120"),
    institution_id: DEMO_INSTITUTION_ID,
    event_type: "assignment_published",
    title: "New assignment: Problem Set 1",
    body: "Problem Set 1 is open for submissions.",
    target_path: "/courses/MATH101/assignments",
    actor_membership_id: membershipId(TEACHER_1),
    source_entity_type: "assignment",
    source_entity_id: DEMO_ASSIGNMENT_IDS.problemSet,
    created_at: DEMO_SEED_TS,
  },
  {
    id: did("0121"),
    institution_id: DEMO_INSTITUTION_ID,
    event_type: "grade_released",
    title: "Grades released: Homework Total",
    body: "Homework Total grades are now visible.",
    target_path: "/courses/MATH101/grades",
    actor_membership_id: membershipId(TEACHER_1),
    source_entity_type: "grade_entry",
    source_entity_id: DEMO_GRADE_ENTRY_IDS[0] as string,
    created_at: DEMO_SEED_TS,
  },
];

export const demoNotificationRecipients: Insert<
  typeof schema.notification_recipients
>[] = [did("0120"), did("0121")].flatMap((notificationId, notificationIndex) =>
  STUDENTS.map((personaIndex, studentIndex) => ({
    id: did(
      (0x130 + notificationIndex * STUDENTS.length + studentIndex)
        .toString(16)
        .padStart(4, "0"),
    ),
    institution_id: DEMO_INSTITUTION_ID,
    notification_id: notificationId,
    membership_id: membershipId(personaIndex),
    read_at: null,
    created_at: DEMO_SEED_TS,
  })),
);

export const demoAttendanceRecords: Insert<typeof schema.attendance_records>[] =
  (["present", "present", "late", "absent", "present"] as const).map(
    (status, studentIndex) => ({
      id: did((0x160 + studentIndex).toString(16).padStart(4, "0")),
      institution_id: DEMO_INSTITUTION_ID,
      subject_offering_id: DEMO_OFFERING_IDS.mathematics,
      scheduled_session_id: did("0080"),
      offering_enrollment_id: offeringEnrollmentId(studentIndex, 0),
      status,
      recorded_by_membership_id: membershipId(TEACHER_1),
      created_at: DEMO_SEED_TS,
    }),
  );

export const demoAuditLogs: Insert<typeof schema.audit_logs>[] = [
  {
    id: did("0140"),
    institution_id: DEMO_INSTITUTION_ID,
    actor_membership_id: membershipId(ADMIN),
    actor_display_name: "Amal Admin",
    actor_roles: ["admin"],
    action: "academic_year.create",
    target_entity: "academic_year",
    target_entity_id: DEMO_ACADEMIC_YEAR_ID,
    target_label: "2025/2026",
    metadata: null,
    created_at: DEMO_SEED_TS,
  },
  {
    id: did("0141"),
    institution_id: DEMO_INSTITUTION_ID,
    actor_membership_id: membershipId(ADMIN),
    actor_display_name: "Amal Admin",
    actor_roles: ["admin"],
    action: "subject_offering.create",
    target_entity: "subject_offering",
    target_entity_id: DEMO_OFFERING_IDS.mathematics,
    target_label: "MATH101",
    metadata: null,
    created_at: DEMO_SEED_TS,
  },
  {
    id: did("0142"),
    institution_id: DEMO_INSTITUTION_ID,
    actor_membership_id: membershipId(TEACHER_1),
    actor_display_name: "Tariq Teacher",
    actor_roles: ["teacher"],
    action: "assignment.create",
    target_entity: "assignment",
    target_entity_id: DEMO_ASSIGNMENT_IDS.problemSet,
    target_label: "Problem Set 1",
    metadata: null,
    created_at: DEMO_SEED_TS,
  },
  {
    id: did("0143"),
    institution_id: DEMO_INSTITUTION_ID,
    actor_membership_id: membershipId(TEACHER_1),
    actor_display_name: "Tariq Teacher",
    actor_roles: ["teacher"],
    action: "grade_entry.save",
    target_entity: "grade_entry",
    target_entity_id: DEMO_GRADE_ENTRY_IDS[0] as string,
    target_label: "Homework Total",
    metadata: null,
    created_at: DEMO_SEED_TS,
  },
];
