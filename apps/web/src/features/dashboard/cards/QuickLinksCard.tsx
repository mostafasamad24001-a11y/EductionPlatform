import { useTranslation } from "react-i18next";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { useInstitutionCapabilities } from "@/features/institution-config";
import { Link } from "react-router";
import { resolveQuickServices } from "@/features/quick-services/quick-services";
import "@/features/quick-services/quick-services.css";

/**
 * QuickLinksCard — positive capability-gated navigation links.
 * No data requests. No negative pseudo-role inference.
 */
export function QuickLinksCard(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const authorization = useAuthorization();
  const { capabilities } = useInstitutionCapabilities();
  const links = resolveQuickServices({
    can: authorization.can,
    roles: authorization.roles,
    capabilities,
  });

  return (
    <section className="quick-links-card">
      <header className="quick-links-header">
        <div>
          <h3>{t("quickLinks.title")}</h3>
          <p>{t("quickLinks.description")}</p>
        </div>
        <Link to="/quick-services" className="quick-links-all">
          {t("quickLinks.allServices")}
          <span aria-hidden="true">›</span>
        </Link>
      </header>
      {links.length === 0 ? (
        <p className="quick-links-empty">{t("quickLinks.empty")}</p>
      ) : (
        <ul className="quick-links-list">
          {links.slice(0, 6).map((link) => (
            <li key={link.id}>
              <Link
                to={link.to}
                className="quick-links-item"
              >
                <span>{t(link.labelKey)}</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
