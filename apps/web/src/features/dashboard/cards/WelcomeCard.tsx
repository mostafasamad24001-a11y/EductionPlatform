import { useTranslation } from "react-i18next";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { CampusBrand } from "@/components/CampusBrand";

/**
 * WelcomeCard — displays a cached greeting using the authenticated
 * bootstrap identity. Zero extra network requests.
 */
export function WelcomeCard(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const { can } = useAuthorization();

  const displayName =
    applicationUser?.displayName ?? applicationUser?.email ?? "";
  const contextKey = can("users.manage") || can("institutions.manage")
    ? "context.admin"
    : can("assignments.manage") || can("attendance.record")
      ? "context.teacher"
      : can("assignments.submit")
        ? "context.student"
        : "context.workspace";

  return (
    <section className="dashboard-welcome-card">
      <div className="dashboard-welcome-copy">
        <CampusBrand variant="mark" decorative className="dashboard-welcome-mark" />
        <p className="dashboard-welcome-context">{t(`${contextKey}.title`)}</p>
        <h2 dir="auto">{t("welcomeBack", { name: displayName })}</h2>
        <p className="dashboard-welcome-subtitle">{t(`${contextKey}.description`)}</p>
      </div>
      <div className="dashboard-welcome-art" aria-hidden="true">
          <img src="/campus-banner.webp" alt="" width="1400" height="788" />
        <span className="welcome-gold-rule" />
      </div>
    </section>
  );
}
