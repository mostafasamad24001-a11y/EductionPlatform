import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { CampusBrand } from "@/components/CampusBrand";
import { useAuthorization } from "@/features/authorization/use-authorization";
import "./about-page.css";

export function AboutPlatformPage(): React.JSX.Element {
  const { t } = useTranslation("common");
  const { can } = useAuthorization();

  return (
    <main className="campus-about-page" aria-labelledby="about-platform-title">
      <header className="about-platform-heading">
        <div>
          <span className="page-kicker">{t("about.productLabel")}</span>
          <h1 id="about-platform-title">{t("about.title")}</h1>
          <p>{t("about.subtitle")}</p>
        </div>
      </header>

      <section className="about-platform-card" aria-label={t("about.productInformation")}>
        <div className="about-platform-identity">
          <CampusBrand variant="wordmark" decorative className="about-platform-logo" />
          <div>
            <span className="about-platform-product-label">{t("about.productLabel")}</span>
            <h2>{t("appTitle")}</h2>
            <p>{t("about.description")}</p>
          </div>
        </div>

        <dl className="about-platform-metadata">
          <div>
            <dt>{t("about.version")}</dt>
            <dd><bdi dir="ltr">{import.meta.env["VITE_APP_VERSION"]}</bdi></dd>
          </div>
        </dl>

        {can("support.cases.create") && (
          <Link className="about-platform-support-link" to="/support">
            {t("about.supportLink")}
            <span aria-hidden="true">›</span>
          </Link>
        )}
      </section>
    </main>
  );
}
