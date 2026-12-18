import { useTranslation } from "react-i18next";
import { useAuthorization } from "@/features/authorization/use-authorization";
import { WelcomeCard } from "./cards/WelcomeCard";
import { MyAssignmentsCard } from "./cards/MyAssignmentsCard";
import { TodaySessionsCard } from "./cards/TodaySessionsCard";
import { UnreadNotificationsCard } from "./cards/UnreadNotificationsCard";
import { QuickLinksCard } from "./cards/QuickLinksCard";

/**
 * DashboardPage — the authenticated landing page at "/".
 *
 * Composes five functional areas:
 *   A. Welcome
 *   B. My Assignments
 *   C. Today's Sessions
 *   D. Notifications
 *   E. Quick Links
 *
 * No Dashboard-specific API. No Dashboard permission.
 * Authorization gates are per-card. Partial failure is isolated.
 */
export function DashboardPage(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const { can } = useAuthorization();

  return (
    <div className="dashboard-page">
      <header className="flex items-end justify-between">
        <h1 className="dashboard-heading">{t("title")}</h1>
      </header>

      <div className="dashboard-welcome">
        <WelcomeCard />
      </div>

      <div className="dashboard-grid">
        {can("assignments.submit") && can("assignments.read") && (
          <MyAssignmentsCard />
        )}
        {can("timetable.read") && <TodaySessionsCard />}
        {can("notifications.read") && <UnreadNotificationsCard />}
        <QuickLinksCard />
      </div>
    </div>
  );
}
