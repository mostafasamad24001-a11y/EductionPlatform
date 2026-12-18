import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { AcademicPageHeader } from "./AcademicPageHeader";

const AREAS = [
  {
    to: "/academic/years",
    titleKey: "overview.years",
    descriptionKey: "overview.yearsDescription",
    icon: "year",
  },
  {
    to: "/academic/programs",
    titleKey: "overview.programs",
    descriptionKey: "overview.programsDescription",
    icon: "program",
  },
  {
    to: "/academic/cohorts",
    titleKey: "overview.cohorts",
    descriptionKey: "overview.cohortsDescription",
    icon: "cohort",
  },
  {
    to: "/academic/subjects",
    titleKey: "overview.subjects",
    descriptionKey: "overview.subjectsDescription",
    icon: "subject",
  },
  {
    to: "/academic/offerings",
    titleKey: "overview.offerings",
    descriptionKey: "overview.offeringsDescription",
    icon: "offering",
  },
] as const;

/**
 * AcademicOverviewPage — navigation-centric hub.
 * ZERO API queries by design: no aggregate metrics, no counts.
 */
export function AcademicOverviewPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <div className="academic-overview-page">
      <AcademicPageHeader
        title={t("overview.title")}
        description={t("overview.description")}
      />
      <nav aria-label={t("overview.areas")}>
        <ul className="academic-module-grid">
          {AREAS.map((area) => (
            <li key={area.to}>
              <Link
                to={area.to}
                className="academic-module-card"
              >
                <span className={`academic-module-icon academic-module-icon-${area.icon}`} aria-hidden="true">
                  <AcademicIcon name={area.icon} />
                </span>
                <span className="academic-module-content">
                  <h2 className="academic-module-title">{t(area.titleKey)}</h2>
                  <span className="academic-module-description">{t(area.descriptionKey)}</span>
                </span>
                <span className="academic-module-arrow directional-arrow" aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function AcademicIcon({ name }: { name: string }): React.JSX.Element {
  const content: Record<string, React.ReactNode> = {
    year: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M8 14h8" /></>,
    program: <><path d="M3 7 12 3l9 4-9 4-9-4Z" /><path d="M5 11v6l7 4 7-4v-6M8 13v3" /></>,
    cohort: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M2 20v-1a7 7 0 0 1 14 0v1M15 15a5 5 0 0 1 7 4v1" /></>,
    subject: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /></>,
    offering: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{content[name]}</svg>;
}
