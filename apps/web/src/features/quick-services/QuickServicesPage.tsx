import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useInstitutionCapabilities } from "@/features/institution-config";
import { resolveQuickServices, type QuickServiceIcon } from "./quick-services";
import "./quick-services.css";

const ICONS: Record<QuickServiceIcon, React.ReactNode> = {
  calendar: <><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M8 3v4M16 3v4M3.5 10h17M8 14h3M8 17h6" /></>,
  attendance: <><circle cx="8.5" cy="8" r="3" /><path d="M2.5 20v-1a6 6 0 0 1 12 0v1M16 12l2 2 4-5" /></>,
  assignment: <><path d="M8 4H5.5A2.5 2.5 0 0 0 3 6.5v13A2.5 2.5 0 0 0 5.5 22h13a2.5 2.5 0 0 0 2.5-2.5V9l-5-5h-3" /><path d="M15 4v5h5M8 13h8M8 17h6" /></>,
  assessment: <><path d="M5 3.5h10l4 4v13A1.5 1.5 0 0 1 17.5 22h-12A1.5 1.5 0 0 1 4 20.5v-15A2 2 0 0 1 6 3.5Z" /><path d="M14 4v5h5M8 14l2.3 2.3L15.5 11" /></>,
  grades: <><path d="M4 20V5M4 20h17M7 15l4-4 3 2 5-7" /><circle cx="19" cy="6" r="1.3" /></>,
  content: <><path d="M5 4h13a2 2 0 0 1 2 2v14H7a3 3 0 0 0-3 2V6a2 2 0 0 1 2-2Z" /><path d="M4 18a3 3 0 0 1 3-2h13M8 8h8M8 11h6" /></>,
  reports: <><path d="M4 20V4M4 20h17" /><path d="M8 16v-3M13 16V9M18 16V6" /></>,
  notifications: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  users: <><circle cx="9" cy="8" r="3" /><path d="M2.5 20v-1a6.5 6.5 0 0 1 13 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3.5 4.8V20" /></>,
  academic: <><path d="m2.5 9 9.5-5 9.5 5-9.5 5-9.5-5Z" /><path d="M6 11v5l6 3.5 6-3.5v-5M21.5 9v6" /></>,
  announcements: <><path d="M4 10v4a2 2 0 0 0 2 2h2l5 4V4l-5 4H6a2 2 0 0 0-2 2Z" /><path d="M17 9a5 5 0 0 1 0 6M19.5 6.5a8.5 8.5 0 0 1 0 11" /></>,
  support: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.7A2.5 2.5 0 0 1 4 13.5v-8Z" /><path d="M8 8h8M8 11.5h5" /></>,
};

export function QuickServicesPage(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const authorization = useAuthorization();
  const { capabilities } = useInstitutionCapabilities();
  const services = resolveQuickServices({
    can: authorization.can,
    roles: authorization.roles,
    capabilities,
  });

  if (authorization.isLoading) {
    return (
      <main className="campus-quick-services" aria-busy="true">
        <header className="quick-services-heading">
          <div>
            <span className="page-kicker">{t("quickServices.eyebrow")}</span>
            <h1>{t("quickServices.title")}</h1>
            <p>{t("quickServices.subtitle")}</p>
          </div>
        </header>
        <div className="quick-services-grid" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div className="quick-service-skeleton" key={item} />
          ))}
        </div>
        <p className="sr-only">{t("quickServices.loading")}</p>
      </main>
    );
  }

  if (authorization.isError) {
    return (
      <main className="campus-quick-services">
        <header className="quick-services-heading">
          <div>
            <span className="page-kicker">{t("quickServices.eyebrow")}</span>
            <h1>{t("quickServices.title")}</h1>
            <p>{t("quickServices.subtitle")}</p>
          </div>
        </header>
        <section className="quick-services-state" role="alert">
          <h2>{t("quickServices.loadErrorTitle")}</h2>
          <p>{t("quickServices.loadError")}</p>
          <button
            type="button"
            className="quick-services-retry"
            onClick={() => void authorization.invalidateAuthorization()}
          >
            {t("quickServices.retry")}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="campus-quick-services">
      <header className="quick-services-heading">
        <div>
          <span className="page-kicker">{t("quickServices.eyebrow")}</span>
          <h1>{t("quickServices.title")}</h1>
          <p>{t("quickServices.subtitle")}</p>
        </div>
        <Link className="quick-services-back" to="/">
          {t("quickServices.backToDashboard")}
        </Link>
      </header>

      {services.length === 0 ? (
        <section className="quick-services-state">
          <span className="quick-services-empty-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 5h16v14H4zM8 9h8M8 13h5" />
            </svg>
          </span>
          <h2>{t("quickServices.emptyTitle")}</h2>
          <p>{t("quickServices.emptyDescription")}</p>
        </section>
      ) : (
        <ul className="quick-services-grid">
          {services.map((service) => (
            <li key={service.id}>
              <Link className="quick-service-card" to={service.to}>
                <span className={`quick-service-icon quick-service-icon--${service.icon}`} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    {ICONS[service.icon]}
                  </svg>
                </span>
                <span className="quick-service-label">{t(service.labelKey)}</span>
                <span className="quick-service-arrow" aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
