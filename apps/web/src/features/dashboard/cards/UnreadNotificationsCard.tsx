import { useTranslation } from "react-i18next";
import { useUnreadCount } from "@/features/notifications/use-notifications";

/**
 * UnreadNotificationsCard — shows the unread notification count.
 * Visible when notifications.read is granted.
 * Error is NOT conflated with zero.
 */
export function UnreadNotificationsCard(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const { data, isLoading, isError } = useUnreadCount();

  if (isLoading) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("notifications.title")}
        </h3>
        <div aria-hidden="true" className="mt-4 h-9 w-20 animate-pulse rounded-xl bg-gray-200" />
        <p className="mt-3 text-xs text-gray-500">{t("loading")}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("notifications.title")}
        </h3>
        <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{t("error")}</p>
      </div>
    );
  }

  const count = data?.count ?? 0;

  return (
    <div className="relative min-h-40 overflow-hidden rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm sm:p-6">
      <div aria-hidden="true" className="absolute -end-8 -top-8 h-28 w-28 rounded-full bg-gray-100" />
      <h3 className="relative text-base font-semibold text-gray-800">{t("notifications.title")}</h3>
      <p className="relative mt-5 text-xl font-semibold tracking-[-0.02em] text-[var(--institution-brand-primary)]">
        {count === 0
          ? t("notifications.zero")
          : t("notifications.count", { count })}
      </p>
    </div>
  );
}
