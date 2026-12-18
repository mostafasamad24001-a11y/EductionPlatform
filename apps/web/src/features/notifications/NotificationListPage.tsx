import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useNotifications, useUnreadCount } from "./use-notifications";
import { useMarkNotificationRead, useMarkAllNotificationsRead } from "./use-notification-mutations";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { formatNumber } from "@/features/localization/formatters";
import "./notification-page.css";

type Tab = "all" | "unread";

export function NotificationListPage() {
  const { t } = useTranslation("notifications");
  const [tab, setTab] = useState<Tab>("all");
  const { formatStamp } = useInstitutionDateFormatters();
  const unreadOnly = tab === "unread";

  const { data: notificationsData, isLoading, isError, refetch } = useNotifications({ unreadOnly });
  const {
    data: unreadData,
    isLoading: isUnreadCountLoading,
    isError: isUnreadCountError,
    refetch: refetchUnreadCount,
  } = useUnreadCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const handleMarkAllRead = () => {
    markAllRead.mutate();
  };

  if (isLoading) {
    return (
      <div className="notifications-page" aria-busy="true">
        <header className="notifications-heading">
          <div><span className="page-kicker">{t("title")}</span><div className="skeleton mt-3 h-9 w-56" /></div>
        </header>
        <div className="notification-skeleton-list">
          {[0, 1, 2, 3].map((row) => <div className="notification-skeleton" key={row}><span className="skeleton h-12 w-12 rounded-2xl" /><span className="notification-skeleton-copy"><span className="skeleton h-4 w-2/5" /><span className="skeleton h-3 w-4/5" /></span></div>)}
        </div>
        <p className="sr-only">{t("loading")}</p>
      </div>
    );
  }

  if (isError) {
    return <div className="notification-error" role="alert"><span className="notification-state-mark" aria-hidden="true">!</span><div><h1>{t("loadErrorTitle")}</h1><p>{t("loadError")}</p><button type="button" className="button-secondary" onClick={() => void refetch()}>{t("retry")}</button></div></div>;
  }

  const notifications = notificationsData?.notifications ?? [];
  const unreadCount = unreadData?.count;
  const showCountError = isUnreadCountError;

  return (
    <div className="notifications-page batch3-page batch3-notifications">
      <header className="notifications-heading">
        <div>
          <span className="page-kicker">{t("title")}</span>
          <h1>{t("title")}</h1>
          <p>{t("subtitle")}</p>
        </div>
        {unreadCount !== undefined && unreadCount > 0 && (
          <button className="button-secondary" onClick={handleMarkAllRead} disabled={markAllRead.isPending}>
            <svg className="notification-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
            {markAllRead.isPending ? t("markingAllRead") : t("markAllRead")}
          </button>
        )}
      </header>
      {(markAllRead.isError || markRead.isError) && (
        <p className="notification-mutation-error" role="alert">
          {markAllRead.isError ? t("markAllReadError") : t("markReadError")}
        </p>
      )}
      <div className="notifications-layout">
        <aside className="notification-summary" aria-label={t("summary")}>
          <span className="notification-summary-icon" aria-hidden="true"><NotificationIcon /></span>
          <p className="notification-summary-value" aria-live="polite">
            {unreadCount === undefined ? "—" : formatNumber(unreadCount)}
          </p>
          <p className="notification-summary-label">
            {unreadCount !== undefined
              ? t("unreadTotal")
              : isUnreadCountLoading
                ? t("loadingCount")
                : t("countUnavailable")}
          </p>
          {showCountError && (
            <button
              type="button"
              className="notification-count-retry"
              onClick={() => void refetchUnreadCount()}
            >
              {t("retry")}
            </button>
          )}
        </aside>
        <section className="notification-inbox" aria-label={t("title")}>
          <div className="notification-toolbar">
            <div className="notification-tabs" role="group" aria-label={t("filterNotifications")}>
              <button type="button" aria-pressed={tab === "all"} className={tab === "all" ? "is-selected" : ""} onClick={() => setTab("all")}>{t("all")}</button>
              <button type="button" aria-pressed={tab === "unread"} className={tab === "unread" ? "is-selected" : ""} onClick={() => setTab("unread")}>
                {unreadCount !== undefined && unreadCount > 0 ? t("unreadCount", { count: formatNumber(unreadCount) }) : t("unread")}
              </button>
            </div>
            <span className="notification-list-note">{t("latestFirst")}</span>
          </div>

      {notifications.length === 0 ? (
        <div className="notification-empty">
          <span className="notification-empty-icon" aria-hidden="true"><NotificationIcon /></span>
          <h2>{t("emptyTitle")}</h2>
          <p>{t("empty")}</p>
        </div>
      ) : (
        <div className="notification-list">
          {notifications.map((item) => (
            <article
              key={item.id}
              className={`notification-row${item.readAt ? "" : " is-unread"}`}
            >
              <span className="notification-row-icon" aria-hidden="true"><NotificationIcon eventType={item.eventType} /></span>
              <div className="notification-row-content">
                <div className="notification-row-heading">
                  <Link to={item.targetPath} className="notification-title" dir="auto">
                    {item.title}
                  </Link>
                  {!item.readAt && <span className="notification-new">{t("new")}</span>}
                </div>
                <p className="notification-body" dir="auto">{item.body}</p>
                <div className="notification-row-meta">
                  <time dateTime={item.createdAt}>{formatStamp(item.createdAt)}</time>
                  {!item.readAt && (
                  <button
                    type="button"
                    onClick={() => {
                      markRead.mutate(item.id);
                    }}
                    disabled={markRead.isPending}
                    className="notification-mark-read"
                  >
                    {t("markRead")}
                  </button>
                )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
        </section>
      </div>
    </div>
  );
}

function NotificationIcon({ eventType }: { eventType?: string }): React.JSX.Element {
  if (eventType === "assignment_published" || eventType === "content_published") {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.75h8.5L19 8.3v12H6z" /><path d="M14 4v5h5M9 13h7M9 16.5h7" /></svg>;
  }
  if (eventType === "assessment_published") {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="15" rx="2.5" /><path d="M8 3.5v4M16 3.5v4M4 10h16M8 14h2M14 14h2M8 17h2" /></svg>;
  }
  if (eventType === "grade_released") {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.02l-5.1 2.68.98-5.68-4.13-4.02 5.7-.83L12 3Z" /><path d="m9.2 12.2 1.8 1.8 3.8-3.8" /></svg>;
  }
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>;
}
