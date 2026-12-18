import { Routes, Route, Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { RouteBoundary } from "./error-boundaries";

// ---------------------------------------------------------------------------
// EAGER ALLOWLIST — the only statically imported feature modules in this file.
// Every import below is justified; route pages are lazy (see `route-pages.ts`).
// ---------------------------------------------------------------------------

// Auth gate: must resolve before any protected route renders (no flash of
// protected content while the session is still initializing).
import { AuthGuard, PublicGuard } from "@/features/auth/AuthGuard";
// Route authorization wrappers: part of the router itself, must be present
// before any lazy page is evaluated.
import {
  PermissionGuard,
  AccessDenied,
  FeatureGuard,
} from "@/features/authorization";
import { PlatformAdminGuard } from "@/features/platform-authorization";
// Login: unauthenticated entry route — renders on first paint with no
// secondary chunk fetch so the auth path stays as fast as possible.
import { LoginPage } from "@/features/auth/LoginPage";
// Password-reset guard: validates the recovery session before the lazy
// ResetPasswordPage mounts.
import { RecoveryGuard } from "@/features/password-recovery/RecoveryGuard";
// Authenticated shell: persists across authenticated navigations (layout,
// never a route page).
import { AuthenticatedLayout } from "./AuthenticatedLayout";
// Lazy page bindings — single lazy strategy (React.lazy + Suspense via
// `lazyRouteModule`), one chunk per feature module.
import {
  ActivationPage,
  AdminInvitationsPage,
  ForgotPasswordPage,
  ResetPasswordPage,
  DashboardPage,
  CalendarPage,
  AcademicOverviewPage,
  AcademicYearsPage,
  AcademicYearDetailPage,
  AcademicYearRolloverPage,
  AcademicProgramsPage,
  AcademicProgramDetailPage,
  AcademicCohortsPage,
  AcademicCohortDetailPage,
  AcademicSubjectsPage,
  AcademicSubjectDetailPage,
  SubjectOfferingsPage,
  SubjectOfferingDetailPage,
  CreateAcademicYearPage,
  EditAcademicYearPage,
  CreateAcademicTermPage,
  EditAcademicTermPage,
  CreateAcademicProgramPage,
  EditAcademicProgramPage,
  CreateAcademicLevelPage,
  EditAcademicLevelPage,
  CreateAcademicCohortPage,
  EditAcademicCohortPage,
  CreateSubjectPage,
  EditSubjectPage,
  CreateSubjectOfferingPage,
  EditSubjectOfferingPage,
  ParticipationOverviewPage,
  AcademicEnrollmentsPage,
  AcademicEnrollmentDetailPage,
  CreateAcademicEnrollmentPage,
  OfferingEnrollmentsPage,
  OfferingEnrollmentDetailPage,
  CreateOfferingEnrollmentPage,
  TeachingAssignmentsPage,
  TeachingAssignmentDetailPage,
  CreateTeachingAssignmentPage,
  TimetablePage,
  RoomManagementPage,
  SessionTypeManagementPage,
  RecurrenceHistoryPage,
  AttendanceRosterPage,
  MyAttendancePage,
  AssignmentsPage,
  StudentAssignmentDetailPage,
  AssignmentManagementPage,
  AssignmentManagementDetailPage,
  CreateAssignmentPage,
  EditAssignmentPage,
  SubmissionRosterPage,
  AssessmentsPage,
  AssessmentManagementPage,
  StudentAssessmentDetailPage,
  StudentAttemptPage,
  StudentAttemptHistoryPage,
  CreateAssessmentPage,
  EditAssessmentPage,
  AssessmentManagementDetailPage,
  QuestionManagementPage,
  AttemptRosterPage,
  AttemptDetailPage,
  GradesPage,
  AcademicRecordPage,
  GradebookPage,
  AcademicProfilePage,
  ManageGradesPage,
  ManagerGradebookPage,
  ContentStudentListPage,
  ContentStudentDetailPage,
  ContentManageListPage,
  ContentCreatePage,
  ContentManageDetailPage,
  NotificationListPage,
  QuickServicesPage,
  AboutPlatformPage,
  AnnouncementListPage,
  AnnouncementDetailPage,
  AnnouncementManageListPage,
  AnnouncementCreatePage,
  AnnouncementEditPage,
  AnnouncementManageDetailPage,
  ReportsPage,
  StudentAttendanceReportPage,
  SecurityOverviewPage,
  RolesPermissionsPage,
  AuditLogPage,
  InstitutionGovernanceSettingsPage,
  AppearanceLanguagePage,
  SupportPage,
  SupportCaseCreatePage,
  SupportCasePage,
  SupportManageListPage,
  SupportManageCasePage,
  PlatformAdminOverviewPage,
  PlatformAdministratorsPage,
  PlatformInstitutionsPage,
  PlatformInstitutionDetailPage,
  PlatformUsersPage,
  PlatformUserDetailPage,
} from "./route-pages";

/**
 * Application root component.
 *
 * Routing structure (nested authenticated layout):
 * /forgot-password → PublicGuard → RouteBoundary → ForgotPasswordPage (outside shell)
 * /reset-password  → RecoveryGuard → RouteBoundary → ResetPasswordPage (outside shell)
 * /login           → PublicGuard → RouteBoundary → LoginPage (eager, outside shell)
 * /activate        → AuthGuard → RouteBoundary → ActivationPage (outside shell)
 *
 * Authenticated subtree — AuthGuard → AuthenticatedLayout → AppShell →
 * RouteBoundary → Outlet (RouteBoundary wraps <Outlet /> in AppShell so the
 * shell stays mounted while route chunks load or fail):
 * /                    → DashboardPage
 * /admin/users         → PermissionGuard(users.manage) → AdminInvitationsPage
 * /academic            → PermissionGuard(academics.read) → academic routes
 *   /academic                     AcademicOverviewPage
 *   /academic/years               AcademicYearsPage
 *   /academic/years/:yearId       AcademicYearDetailPage
 *   /academic/programs            AcademicProgramsPage
 *   /academic/programs/:programId AcademicProgramDetailPage
 *   /academic/cohorts             AcademicCohortsPage
 *   /academic/cohorts/:cohortId   AcademicCohortDetailPage
 *   /academic/subjects            AcademicSubjectsPage
 *   /academic/subjects/:subjectId AcademicSubjectDetailPage
 *   /academic/offerings           SubjectOfferingsPage
 *   /academic/offerings/:offeringId SubjectOfferingDetailPage
 * * → NotFoundPage
 *
 * ONE AppShell renders on every authenticated app route.
 * No location.pathname branching remains for application routing.
 *
 * Bundle strategy: pages are lazy (React.lazy + Suspense via
 * `route-pages.ts`); guards, the shell, and the login page are the eager
 * allowlist above. Each lazy route renders inside a `RouteBoundary`
 * (Suspense + error boundary keyed by pathname); `main.tsx` wraps the whole
 * tree in `AppErrorBoundary`.
 */
// Content and notifications have their own capabilities. Keep the historical
// /academic URLs, but also serve the destinations used by navigation and cards
// without accidentally requiring academics.read.
const contentRoutes = (
  <Route path="content" element={
    <FeatureGuard feature="content" fallback={<AccessDenied />}>
      <PermissionGuard permission="content.read" fallback={<AccessDenied />}><Outlet /></PermissionGuard>
    </FeatureGuard>
  }>
    <Route index element={<ContentStudentListPage />} />
    <Route path=":contentItemId" element={<ContentStudentDetailPage />} />
    <Route path="manage" element={
      <PermissionGuard permission="content.manage" fallback={<AccessDenied />}><Outlet /></PermissionGuard>
    }>
      <Route index element={<ContentManageListPage />} />
      <Route path="new" element={<ContentCreatePage />} />
      <Route path=":contentItemId" element={<ContentManageDetailPage />} />
    </Route>
  </Route>
);

export function App(): React.JSX.Element {
  return (
    <Routes>
      {/* Public / recovery flows — OUTSIDE the AppShell */}
      <Route
        path="/forgot-password"
        element={
          <PublicGuard>
            <RouteBoundary>
              <ForgotPasswordPage />
            </RouteBoundary>
          </PublicGuard>
        }
      />
      <Route
        path="/reset-password"
        element={
          <RecoveryGuard>
            <RouteBoundary>
              <ResetPasswordPage />
            </RouteBoundary>
          </RecoveryGuard>
        }
      />
      <Route
        path="/login"
        element={
          <PublicGuard>
            <RouteBoundary>
              <LoginPage />
            </RouteBoundary>
          </PublicGuard>
        }
      />

      {/* Activation — outside the normal application shell */}
      <Route
        path="/activate"
        element={
          <AuthGuard>
            <RouteBoundary>
              <ActivationPage />
            </RouteBoundary>
          </AuthGuard>
        }
      />

      {/* Authenticated application — ONE shared shell for all nested routes */}
      <Route
        element={
          <AuthGuard>
            <AuthenticatedLayout />
          </AuthGuard>
        }
      >
        <Route index element={<DashboardPage />} />
        {contentRoutes}
        <Route path="notifications" element={
          <PermissionGuard permission="notifications.read" fallback={<AccessDenied />}>
            <NotificationListPage />
          </PermissionGuard>
        } />
        <Route
          path="reports"
          element={
            <FeatureGuard feature="reports" fallback={<AccessDenied />}>
              <PermissionGuard permission="reports.read" fallback={<AccessDenied />}>
                <ReportsPage />
              </PermissionGuard>
            </FeatureGuard>
          }
        />
        <Route path="quick-services" element={<QuickServicesPage />} />
        <Route path="about" element={<AboutPlatformPage />} />
        <Route
          path="admin/users"
          element={
            <PermissionGuard
              permission="users.manage"
              fallback={<AccessDenied />}
            >
              <AdminInvitationsPage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/audit-logs"
          element={
            <PermissionGuard
              permission="audit.read"
              fallback={<AccessDenied />}
            >
              <AuditLogPage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/settings"
          element={
            <PermissionGuard
              permission="institutions.manage"
              fallback={<AccessDenied />}
            >
              <InstitutionGovernanceSettingsPage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/security"
          element={
            <PermissionGuard permission="institutions.manage" fallback={<AccessDenied />}>
              <SecurityOverviewPage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/roles"
          element={
            <PermissionGuard permission="users.manage" fallback={<AccessDenied />}>
              <RolesPermissionsPage />
            </PermissionGuard>
          }
        />
        <Route path="preferences/appearance" element={<AppearanceLanguagePage />} />

        {/* Support V2 (Phase 8, Prompt 7) — permission-gated, NOT feature-flagged */}
        <Route
          path="support"
          element={
            <PermissionGuard
              permission="support.cases.create"
              fallback={<AccessDenied />}
            >
              <SupportPage />
            </PermissionGuard>
          }
        />
        <Route
          path="support/new"
          element={
            <PermissionGuard
              permission="support.cases.create"
              fallback={<AccessDenied />}
            >
              <SupportCaseCreatePage />
            </PermissionGuard>
          }
        />
        <Route
          path="support/:caseId"
          element={
            <PermissionGuard
              permission="support.cases.create"
              fallback={<AccessDenied />}
            >
              <SupportCasePage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/support"
          element={
            <PermissionGuard
              permission="support.cases.manage"
              fallback={<AccessDenied />}
            >
              <SupportManageListPage />
            </PermissionGuard>
          }
        />
        <Route
          path="admin/support/:caseId"
          element={
            <PermissionGuard
              permission="support.cases.manage"
              fallback={<AccessDenied />}
            >
              <SupportManageCasePage />
            </PermissionGuard>
          }
        />

        {/* Platform Admin V1 — global plane, NOT under /admin (plan §21) */}
        <Route
          path="platform"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformAdminOverviewPage />
            </PlatformAdminGuard>
          }
        />
        <Route
          path="platform/administrators"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformAdministratorsPage />
            </PlatformAdminGuard>
          }
        />
        <Route
          path="platform/institutions"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformInstitutionsPage />
            </PlatformAdminGuard>
          }
        />
        <Route
          path="platform/institutions/:institutionId"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformInstitutionDetailPage />
            </PlatformAdminGuard>
          }
        />
        {/* Global user directory - read-only (Phase 3, Prompt 5) */}
        <Route
          path="platform/users"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformUsersPage />
            </PlatformAdminGuard>
          }
        />
        <Route
          path="platform/users/:applicationUserId"
          element={
            <PlatformAdminGuard fallback={<AccessDenied />}>
              <PlatformUserDetailPage />
            </PlatformAdminGuard>
          }
        />
        <Route
          path="attendance"
          element={<PermissionGuard permission="attendance.read" fallback={<AccessDenied />}><MyAttendancePage /></PermissionGuard>}
        />
        <Route
          path="academic-profile"
          element={<PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><AcademicProfilePage /></PermissionGuard>}
        />
        <Route
          path="attendance/report"
          element={
            <PermissionGuard permission="attendance.read" fallback={<AccessDenied />}>
              <FeatureGuard feature="reports" fallback={<AccessDenied />}>
                <StudentAttendanceReportPage />
              </FeatureGuard>
            </PermissionGuard>
          }
        />
        <Route path="assignments" element={<PermissionGuard permission="assignments.read" fallback={<AccessDenied />}><AssignmentsPage /></PermissionGuard>} />
        <Route path="assignments/:assignmentId" element={<PermissionGuard permission="assignments.read" fallback={<AccessDenied />}><StudentAssignmentDetailPage /></PermissionGuard>} />
        <Route path="assignments/manage" element={<PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><AssignmentManagementPage /></PermissionGuard>} />
        <Route path="assignments/manage/new" element={<PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><CreateAssignmentPage /></PermissionGuard>} />
        <Route path="assignments/manage/:assignmentId" element={<PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><AssignmentManagementDetailPage /></PermissionGuard>} />
        <Route path="assignments/manage/:assignmentId/edit" element={<PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><EditAssignmentPage /></PermissionGuard>} />
        <Route path="assignments/manage/:assignmentId/submissions" element={<PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><SubmissionRosterPage /></PermissionGuard>} />
        <Route path="assessments" element={<PermissionGuard permission="assessments.read" fallback={<AccessDenied />}><AssessmentsPage /></PermissionGuard>} />
        <Route path="assessments/manage" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><AssessmentManagementPage /></PermissionGuard>} />
        <Route path="assessments/manage/new" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><CreateAssessmentPage /></PermissionGuard>} />
        <Route path="assessments/manage/:assessmentId" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><AssessmentManagementDetailPage /></PermissionGuard>} />
        <Route path="assessments/manage/:assessmentId/edit" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><EditAssessmentPage /></PermissionGuard>} />
        <Route path="assessments/manage/:assessmentId/questions" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><QuestionManagementPage /></PermissionGuard>} />
        <Route path="assessments/manage/:assessmentId/attempts" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><AttemptRosterPage /></PermissionGuard>} />
        <Route path="assessments/manage/:assessmentId/attempts/:attemptId" element={<PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><AttemptDetailPage /></PermissionGuard>} />
        <Route path="assessments/:assessmentId" element={<PermissionGuard permission="assessments.read" fallback={<AccessDenied />}><StudentAssessmentDetailPage /></PermissionGuard>} />
        <Route path="assessments/:assessmentId/history" element={<PermissionGuard permission="assessments.read" fallback={<AccessDenied />}><StudentAttemptHistoryPage /></PermissionGuard>} />
        <Route path="assessments/:assessmentId/attempt/:attemptId" element={<PermissionGuard permission="assessments.read" fallback={<AccessDenied />}><StudentAttemptPage /></PermissionGuard>} />
        <Route path="grades" element={<PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><GradesPage /></PermissionGuard>} />
        <Route path="academic-record" element={<PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><AcademicRecordPage /></PermissionGuard>} />
        <Route path="grades/manage" element={<PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManageGradesPage /></PermissionGuard>} />
        <Route path="grades/manage/:subjectOfferingId" element={<PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>} />
        <Route path="grades/:subjectOfferingId" element={<PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><GradebookPage /></PermissionGuard>} />
        <Route
          path="timetable/sessions/:sessionId/attendance"
          element={<PermissionGuard permission="attendance.record" fallback={<AccessDenied />}><AttendanceRosterPage /></PermissionGuard>}
        />
        <Route
          path="timetable/rooms"
          element={
            <PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}>
              <RoomManagementPage />
            </PermissionGuard>
          }
        />
        <Route
          path="timetable/session-types"
          element={<PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}><SessionTypeManagementPage /></PermissionGuard>}
        />
        <Route
          path="timetable/recurrences"
          element={<PermissionGuard permission="timetable.manage" fallback={<AccessDenied />}><RecurrenceHistoryPage /></PermissionGuard>}
        />
        <Route
          path="timetable"
          element={
            <PermissionGuard
              permission="timetable.read"
              fallback={<AccessDenied />}
            >
              <TimetablePage />
            </PermissionGuard>
          }
        />
        <Route
          path="calendar"
          element={
            <PermissionGuard
              permission="academics.read"
              fallback={<AccessDenied />}
            >
              <CalendarPage />
            </PermissionGuard>
          }
        />
        <Route
          path="academic"
          element={
            <PermissionGuard
              permission="academics.read"
              fallback={<AccessDenied />}
            >
              <Outlet />
            </PermissionGuard>
          }
        >
          <Route index element={<AcademicOverviewPage />} />
          <Route path="years" element={<AcademicYearsPage />} />
          <Route path="years/rollover" element={<AcademicYearRolloverPage />} />
          <Route path="years/:yearId" element={<AcademicYearDetailPage />} />
          <Route
            path="years/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicYearPage />
              </PermissionGuard>
            }
          />
          <Route
            path="years/:yearId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditAcademicYearPage />
              </PermissionGuard>
            }
          />
          <Route
            path="years/:yearId/terms/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicTermPage />
              </PermissionGuard>
            }
          />
          <Route
            path="years/:yearId/terms/:termId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditAcademicTermPage />
              </PermissionGuard>
            }
          />
          <Route path="programs" element={<AcademicProgramsPage />} />
          <Route
            path="programs/:programId"
            element={<AcademicProgramDetailPage />}
          />
          <Route
            path="programs/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicProgramPage />
              </PermissionGuard>
            }
          />
          <Route
            path="programs/:programId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditAcademicProgramPage />
              </PermissionGuard>
            }
          />
          <Route
            path="programs/:programId/levels/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicLevelPage />
              </PermissionGuard>
            }
          />
          <Route
            path="programs/:programId/levels/:levelId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditAcademicLevelPage />
              </PermissionGuard>
            }
          />
          <Route path="cohorts" element={<AcademicCohortsPage />} />
          <Route
            path="cohorts/:cohortId"
            element={<AcademicCohortDetailPage />}
          />
          <Route
            path="cohorts/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicCohortPage />
              </PermissionGuard>
            }
          />
          <Route
            path="cohorts/:cohortId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditAcademicCohortPage />
              </PermissionGuard>
            }
          />
          <Route path="subjects" element={<AcademicSubjectsPage />} />
          <Route
            path="subjects/:subjectId"
            element={<AcademicSubjectDetailPage />}
          />
          <Route
            path="subjects/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateSubjectPage />
              </PermissionGuard>
            }
          />
          <Route
            path="subjects/:subjectId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditSubjectPage />
              </PermissionGuard>
            }
          />
          <Route path="offerings" element={<SubjectOfferingsPage />} />
          <Route
            path="offerings/:offeringId"
            element={<SubjectOfferingDetailPage />}
          />
          <Route
            path="offerings/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateSubjectOfferingPage />
              </PermissionGuard>
            }
          />
          <Route
            path="offerings/:offeringId/edit"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <EditSubjectOfferingPage />
              </PermissionGuard>
            }
          />

          {/* Participation routes — nested under /academic */}
          <Route path="participation" element={<ParticipationOverviewPage />} />
          <Route
            path="participation/enrollments"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <AcademicEnrollmentsPage />
              </PermissionGuard>
            }
          />
          <Route
            path="participation/enrollments/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateAcademicEnrollmentPage />
              </PermissionGuard>
            }
          />
          <Route
            path="participation/enrollments/:enrollmentId"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <AcademicEnrollmentDetailPage />
              </PermissionGuard>
            }
          />
          <Route
            path="participation/offerings"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <OfferingEnrollmentsPage />
              </PermissionGuard>
            }
          />
          <Route
            path="participation/offerings/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateOfferingEnrollmentPage />
              </PermissionGuard>
            }
          />
          <Route
            path="participation/offerings/:enrollmentId"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <OfferingEnrollmentDetailPage />
              </PermissionGuard>
            }
          />
          <Route path="participation/assignments" element={<TeachingAssignmentsPage />} />
          <Route
            path="participation/assignments/new"
            element={
              <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
                <CreateTeachingAssignmentPage />
              </PermissionGuard>
            }
          />
          <Route path="participation/assignments/:assignmentId" element={<TeachingAssignmentDetailPage />} />

          {contentRoutes}

          {/* Announcements — reader routes */}
          <Route
            path="announcements"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.read" fallback={<AccessDenied />}>
                  <AnnouncementListPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />
          <Route
            path="announcements/:announcementId"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.read" fallback={<AccessDenied />}>
                  <AnnouncementDetailPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />

          {/* Announcements — management routes */}
          <Route
            path="announcements/manage"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.manage" fallback={<AccessDenied />}>
                  <AnnouncementManageListPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />
          <Route
            path="announcements/manage/new"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.manage" fallback={<AccessDenied />}>
                  <AnnouncementCreatePage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />
          <Route
            path="announcements/manage/:announcementId"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.manage" fallback={<AccessDenied />}>
                  <AnnouncementManageDetailPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />
          <Route
            path="announcements/manage/:announcementId/edit"
            element={
              <FeatureGuard feature="announcements" fallback={<AccessDenied />}>
                <PermissionGuard permission="announcements.manage" fallback={<AccessDenied />}>
                  <AnnouncementEditPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />

          {/* Notifications */}
          <Route
            path="notifications"
            element={
              <PermissionGuard permission="notifications.read" fallback={<AccessDenied />}>
                <NotificationListPage />
              </PermissionGuard>
            }
          />

          {/* Reports */}
          <Route
            path="reports"
            element={
              <FeatureGuard feature="reports" fallback={<AccessDenied />}>
                <PermissionGuard permission="reports.read" fallback={<AccessDenied />}>
                  <ReportsPage />
                </PermissionGuard>
              </FeatureGuard>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

function NotFoundPage(): React.JSX.Element {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900">404</h1>
        <p className="mt-2 text-gray-600">{t("pageNotFound")}</p>
      </div>
    </div>
  );
}
