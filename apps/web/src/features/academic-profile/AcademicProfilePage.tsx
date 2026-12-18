import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useGradeGate } from "@/features/grades/grade-gate";
import { useStudentGrades } from "@/features/grades/use-student-grades";
import { useReportGate } from "@/features/reports/report-gate";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { formatPercentage, formatPoints } from "@/features/grades/grade-format";
import "./academic-profile.css";

export function AcademicProfilePage(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const { isAuthenticated } = useAuth();
  const me = useMeBootstrap(isAuthenticated);
  const authorization = useAuthorization();
  const gradeGate = useGradeGate();
  const reportGate = useReportGate();
  const grades = useStudentGrades({ limit: 5, offset: 0 });

  if (me.isLoading || authorization.isLoading) {
    return <div className="campus-page academic-profile-page" aria-busy="true">
      <div className="academic-profile-skeleton" /><div className="academic-profile-skeleton academic-profile-skeleton-short" />
    </div>;
  }

  if (!me.applicationUser || me.isBlocked || !authorization.roles.includes("student")) {
    return <div className="work-state work-state-error" role="alert">
      <span>{t("academicProfile.unavailable")}</span>
      <button type="button" onClick={() => { void me.refetch(); void authorization.invalidateAuthorization(); }}>{t("academicProfile.retry")}</button>
    </div>;
  }

  const user = me.applicationUser;
  return (
    <div className="campus-page academic-profile-page">
      <AcademicPageHero icon="campus" title={t("academicProfile.title")} description={t("academicProfile.description")} />
      <section className="academic-profile-identity" aria-labelledby="academic-profile-name">
        <div className="academic-profile-identity-copy">
          <h2 id="academic-profile-name" dir="auto">{user.displayName}</h2>
        </div>
        <span className="academic-profile-role">{t("academicProfile.studentRole")}</span>
      </section>

      <section className="academic-profile-links" aria-label={t("academicProfile.learningLinks")}>
        {authorization.can("attendance.read") && <ProfileLink to="/attendance" icon="attendance" label={t("academicProfile.attendance")} detail={t("academicProfile.attendanceDetail")} />}
        {reportGate.ownAttendanceRead && <ProfileLink to="/attendance/report" icon="grades" label={t("academicProfile.attendanceReport")} detail={t("academicProfile.attendanceReportDetail")} />}
        {authorization.can("timetable.read") && <ProfileLink to="/timetable" icon="timetable" label={t("academicProfile.timetable")} detail={t("academicProfile.timetableDetail")} />}
        {gradeGate.canReadOwn && <ProfileLink to="/grades" icon="grades" label={t("academicProfile.grades")} detail={t("academicProfile.gradesDetail")} />}
        {gradeGate.canReadOwn && <ProfileLink to="/academic-record" icon="grades" label={t("academicProfile.academicRecord")} detail={t("academicProfile.academicRecordDetail")} />}
      </section>

      {gradeGate.canReadOwn && (
        <section className="academic-profile-results">
          <div className="academic-profile-section-heading">
            <div><span className="academic-profile-kicker">{t("academicProfile.resultsEyebrow")}</span><h2>{t("academicProfile.resultsTitle")}</h2></div>
            <Link to="/grades">{t("academicProfile.allGrades")}<AcademicIcon name="forward" size={16} /></Link>
          </div>
          {grades.isPending ? <div className="academic-profile-grade-skeletons" aria-busy="true"><i /><i /><i /></div>
            : grades.isError ? <div className="work-state work-state-error" role="alert"><span>{t("academicProfile.gradesError")}</span><button type="button" onClick={() => void grades.refetch()}>{t("academicProfile.retry")}</button></div>
              : grades.data?.offerings.length ? <ul className="academic-profile-grade-list">
                {grades.data.offerings.map((offering) => <li key={offering.subjectOfferingId}>
                  <Link to={`/grades/${offering.subjectOfferingId}`} dir="auto">
                    <span className="academic-profile-grade-mark"><AcademicIcon name="book" size={19} /></span>
                    <span className="academic-profile-grade-copy">
                      <span className="academic-profile-grade-name">{offering.subjectName}</span>
                      <small>{offering.academicYear.name} · {offering.term.name}</small>
                    </span>
                    <span className="academic-profile-grade-value">
                      {offering.overall ? <><strong>{formatPoints(offering.overall.earnedPoints)} / {formatPoints(offering.overall.maxPoints)}</strong><small>{formatPercentage(offering.overall.percentage)}</small></> : <small>{t("academicProfile.noReleasedSummary")}</small>}
                    </span>
                    <AcademicIcon name="forward" size={16} />
                  </Link>
                </li>)}
              </ul> : <p className="academic-profile-empty">{t("academicProfile.noGrades")}</p>}
        </section>
      )}
    </div>
  );
}

function ProfileLink({ to, icon, label, detail }: { to: string; icon: "attendance" | "grades" | "timetable"; label: string; detail: string }): React.JSX.Element {
  return <Link className="academic-profile-link" to={to}><span className="academic-profile-link-icon"><AcademicIcon name={icon} size={21} /></span><span><strong>{label}</strong><small>{detail}</small></span><AcademicIcon className="academic-profile-arrow" name="forward" size={16} /></Link>;
}
