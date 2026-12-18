import { lazyRouteModule } from "./route-lazy";

/**
 * Lazy route page bindings.
 *
 * This module is the ONLY place where feature route modules are imported
 * dynamically, and `lazyRouteModule` (React.lazy + Suspense) is the only
 * loading strategy — no component-level ad-hoc `import()` calls exist
 * elsewhere in the app.
 *
 * Every binding lives behind a dynamic `import()`, so Vite splits each
 * feature module into its own chunk that is fetched only when its route
 * actually renders — after the auth gate has resolved. The eager allowlist
 * (guards, shell, login page) stays in `App.tsx` with per-import
 * justification comments.
 */

// --- Public / entry flows -------------------------------------------------

const accountActivation = lazyRouteModule(() =>
  import("@/features/account-activation"),
);
export const ActivationPage = accountActivation("ActivationPage");

const adminInvitations = lazyRouteModule(() =>
  import("@/features/admin-invitations"),
);
export const AdminInvitationsPage = adminInvitations("AdminInvitationsPage");

const passwordRecovery = lazyRouteModule(() =>
  import("@/features/password-recovery"),
);
export const ForgotPasswordPage = passwordRecovery("ForgotPasswordPage");
export const ResetPasswordPage = passwordRecovery("ResetPasswordPage");

// --- Authenticated application --------------------------------------------

const dashboard = lazyRouteModule(() => import("@/features/dashboard"));
export const DashboardPage = dashboard("DashboardPage");

const academics = lazyRouteModule(() => import("@/features/academics"));
export const AcademicOverviewPage = academics("AcademicOverviewPage");
export const AcademicYearsPage = academics("AcademicYearsPage");
export const AcademicYearDetailPage = academics("AcademicYearDetailPage");
export const AcademicYearRolloverPage = academics("AcademicYearRolloverPage");
export const AcademicProgramsPage = academics("AcademicProgramsPage");
export const AcademicProgramDetailPage = academics("AcademicProgramDetailPage");
export const AcademicCohortsPage = academics("AcademicCohortsPage");
export const AcademicCohortDetailPage = academics("AcademicCohortDetailPage");
export const AcademicSubjectsPage = academics("AcademicSubjectsPage");
export const AcademicSubjectDetailPage = academics("AcademicSubjectDetailPage");
export const SubjectOfferingsPage = academics("SubjectOfferingsPage");
export const SubjectOfferingDetailPage = academics("SubjectOfferingDetailPage");
export const CreateAcademicYearPage = academics("CreateAcademicYearPage");
export const EditAcademicYearPage = academics("EditAcademicYearPage");
export const CreateAcademicTermPage = academics("CreateAcademicTermPage");
export const EditAcademicTermPage = academics("EditAcademicTermPage");
export const CreateAcademicProgramPage = academics("CreateAcademicProgramPage");
export const EditAcademicProgramPage = academics("EditAcademicProgramPage");
export const CreateAcademicLevelPage = academics("CreateAcademicLevelPage");
export const EditAcademicLevelPage = academics("EditAcademicLevelPage");
export const CreateAcademicCohortPage = academics("CreateAcademicCohortPage");
export const EditAcademicCohortPage = academics("EditAcademicCohortPage");
export const CreateSubjectPage = academics("CreateSubjectPage");
export const EditSubjectPage = academics("EditSubjectPage");
export const CreateSubjectOfferingPage = academics("CreateSubjectOfferingPage");
export const EditSubjectOfferingPage = academics("EditSubjectOfferingPage");

const participation = lazyRouteModule(() => import("@/features/participation"));
export const ParticipationOverviewPage =
  participation("ParticipationOverviewPage");
export const AcademicEnrollmentsPage = participation("AcademicEnrollmentsPage");
export const AcademicEnrollmentDetailPage = participation(
  "AcademicEnrollmentDetailPage",
);
export const CreateAcademicEnrollmentPage = participation(
  "CreateAcademicEnrollmentPage",
);
export const OfferingEnrollmentsPage = participation("OfferingEnrollmentsPage");
export const OfferingEnrollmentDetailPage = participation(
  "OfferingEnrollmentDetailPage",
);
export const CreateOfferingEnrollmentPage = participation(
  "CreateOfferingEnrollmentPage",
);
export const TeachingAssignmentsPage = participation("TeachingAssignmentsPage");
export const TeachingAssignmentDetailPage = participation(
  "TeachingAssignmentDetailPage",
);
export const CreateTeachingAssignmentPage = participation(
  "CreateTeachingAssignmentPage",
);

const timetable = lazyRouteModule(() => import("@/features/timetable"));
export const TimetablePage = timetable("TimetablePage");

const calendar = lazyRouteModule(() => import("@/features/calendar"));
export const CalendarPage = calendar("CalendarPage");

const roomManagement = lazyRouteModule(() =>
  import("@/features/timetable/rooms/RoomManagementPage"),
);
export const RoomManagementPage = roomManagement("RoomManagementPage");

const sessionTypeManagement = lazyRouteModule(() =>
  import("@/features/timetable/session-types/SessionTypeManagementPage"),
);
export const SessionTypeManagementPage = sessionTypeManagement(
  "SessionTypeManagementPage",
);

const recurrenceHistory = lazyRouteModule(() =>
  import("@/features/timetable/recurrences/RecurrenceHistoryPage"),
);
export const RecurrenceHistoryPage =
  recurrenceHistory("RecurrenceHistoryPage");

const attendance = lazyRouteModule(() => import("@/features/attendance"));
export const AttendanceRosterPage = attendance("AttendanceRosterPage");
export const MyAttendancePage = attendance("MyAttendancePage");

const assignments = lazyRouteModule(() => import("@/features/assignments"));
export const AssignmentsPage = assignments("AssignmentsPage");
export const StudentAssignmentDetailPage = assignments(
  "StudentAssignmentDetailPage",
);
export const AssignmentManagementPage = assignments("AssignmentManagementPage");
export const AssignmentManagementDetailPage = assignments(
  "AssignmentManagementDetailPage",
);
export const CreateAssignmentPage = assignments("CreateAssignmentPage");
export const EditAssignmentPage = assignments("EditAssignmentPage");
export const SubmissionRosterPage = assignments("SubmissionRosterPage");

const assessments = lazyRouteModule(() => import("@/features/assessments"));
export const AssessmentsPage = assessments("AssessmentsPage");
export const AssessmentManagementPage = assessments(
  "AssessmentManagementPage",
);
export const StudentAssessmentDetailPage = assessments(
  "StudentAssessmentDetailPage",
);
export const StudentAttemptPage = assessments("StudentAttemptPage");
export const StudentAttemptHistoryPage = assessments(
  "StudentAttemptHistoryPage",
);
export const CreateAssessmentPage = assessments("CreateAssessmentPage");
export const EditAssessmentPage = assessments("EditAssessmentPage");
export const AssessmentManagementDetailPage = assessments(
  "AssessmentManagementDetailPage",
);
export const QuestionManagementPage = assessments("QuestionManagementPage");
export const AttemptRosterPage = assessments("AttemptRosterPage");
export const AttemptDetailPage = assessments("AttemptDetailPage");

const grades = lazyRouteModule(() => import("@/features/grades"));
export const GradesPage = grades("GradesPage");
export const AcademicRecordPage = grades("AcademicRecordPage");
export const GradebookPage = grades("GradebookPage");
export const ManageGradesPage = grades("ManageGradesPage");
export const ManagerGradebookPage = grades("ManagerGradebookPage");

const academicProfile = lazyRouteModule(() => import("@/features/academic-profile"));
export const AcademicProfilePage = academicProfile("AcademicProfilePage");

const content = lazyRouteModule(() => import("@/features/content"));
export const ContentStudentListPage = content("ContentStudentListPage");
export const ContentStudentDetailPage = content("ContentStudentDetailPage");
export const ContentManageListPage = content("ContentManageListPage");
export const ContentCreatePage = content("ContentCreatePage");
export const ContentManageDetailPage = content("ContentManageDetailPage");

const notifications = lazyRouteModule(() => import("@/features/notifications"));
export const NotificationListPage = notifications("NotificationListPage");

const quickServices = lazyRouteModule(() => import("@/features/quick-services"));
export const QuickServicesPage = quickServices("QuickServicesPage");

const about = lazyRouteModule(() => import("@/features/about"));
export const AboutPlatformPage = about("AboutPlatformPage");

const announcements = lazyRouteModule(() => import("@/features/announcements"));
export const AnnouncementListPage = announcements("AnnouncementListPage");
export const AnnouncementDetailPage = announcements("AnnouncementDetailPage");
export const AnnouncementManageListPage = announcements(
  "AnnouncementManageListPage",
);
export const AnnouncementCreatePage = announcements("AnnouncementCreatePage");
export const AnnouncementEditPage = announcements("AnnouncementEditPage");
export const AnnouncementManageDetailPage = announcements(
  "AnnouncementManageDetailPage",
);

const reports = lazyRouteModule(() => import("@/features/reports"));
export const ReportsPage = reports("ReportsPage");
export const StudentAttendanceReportPage = reports("StudentAttendanceReportPage");

const auditLogs = lazyRouteModule(() => import("@/features/audit-logs"));
export const AuditLogPage = auditLogs("AuditLogPage");

const support = lazyRouteModule(() => import("@/features/support"));
export const SupportPage = support("SupportPage");
export const SupportCaseCreatePage = support("SupportCaseCreatePage");
export const SupportCasePage = support("SupportCasePage");
export const SupportManageListPage = support("SupportManageListPage");
export const SupportManageCasePage = support("SupportManageCasePage");

const institutionConfig = lazyRouteModule(() =>
  import("@/features/institution-config"),
);
export const InstitutionSettingsPage = institutionConfig(
  "InstitutionSettingsPage",
);

const adminGovernance = lazyRouteModule(() =>
  import("@/features/admin-governance/governance-pages"),
);
export const SecurityOverviewPage = adminGovernance("SecurityOverviewPage");
export const RolesPermissionsPage = adminGovernance("RolesPermissionsPage");
export const InstitutionGovernanceSettingsPage = adminGovernance("InstitutionGovernanceSettingsPage");
export const AppearanceLanguagePage = adminGovernance("AppearanceLanguagePage");

// --- Platform admin (global plane) ----------------------------------------

const platformAdmin = lazyRouteModule(() => import("@/features/platform-admin"));
export const PlatformAdminOverviewPage = platformAdmin(
  "PlatformAdminOverviewPage",
);
export const PlatformAdministratorsPage = platformAdmin(
  "PlatformAdministratorsPage",
);
export const PlatformInstitutionsPage = platformAdmin(
  "PlatformInstitutionsPage",
);
export const PlatformInstitutionDetailPage = platformAdmin(
  "PlatformInstitutionDetailPage",
);
export const PlatformUsersPage = platformAdmin("PlatformUsersPage");
export const PlatformUserDetailPage = platformAdmin("PlatformUserDetailPage");
