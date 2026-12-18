import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAnnouncements } from "./use-announcements";
import { AnnouncementStatusBadge } from "./AnnouncementStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import "./announcement-pages.css";

export function AnnouncementListPage() {
  const { t } = useTranslation("announcements");
  const { formatDate, formatStamp } = useInstitutionDateFormatters();
  const [offset, setOffset] = useState(0);
  const limit = 20;
  const { data, isLoading, isError, refetch, isFetching } = useAnnouncements({ limit, offset });

  if (isLoading) {
    return <div className="campus-announcement-page" aria-busy="true" aria-label={t("list.loading")}>
      <header className="announcement-heading"><div><h1>{t("list.title")}</h1></div></header>
      <div className="announcement-list">{[0, 1, 2].map((item) => <div className="announcement-skeleton" key={item} />)}</div>
      <span className="sr-only">{t("list.loadMore")}</span>
    </div>;
  }

  if (isError) {
    return <div className="campus-announcement-page">
      <header className="announcement-heading"><div><h1>{t("list.title")}</h1></div></header>
      <div className="announcement-state" role="alert">
        <span className="announcement-empty-mark" aria-hidden="true"><AnnouncementIcon /></span>
        <p>{t("errors.conflict")}</p>
        <button type="button" className="announcement-action" onClick={() => void refetch()}>{t("errors.retry")}</button>
      </div>
    </div>;
  }

  const items = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  return (
    <main className="campus-announcement-page batch3-page batch3-announcements">
      <header className="announcement-heading">
        <div>
          <h1>{t("list.title")}</h1>
          <p>{t("list.subtitle")}</p>
        </div>
      </header>
      {items.length === 0 ? (
        <section className="announcement-empty">
          <span className="announcement-empty-mark" aria-hidden="true"><AnnouncementIcon /></span>
          <h2>{t("list.emptyTitle")}</h2>
          <p>{t("list.empty")}</p>
        </section>
      ) : (
        <div className="announcement-list">
          {items.map((item) => (
            <Link key={item.id} to={`/academic/announcements/${item.id}`} className="announcement-card">
              <div className="announcement-card-top">
                <div className="min-w-0 flex-1">
                  <h2 dir="auto" className="announcement-card-title">{item.title}</h2>
                  <p dir="auto" className="announcement-card-body">{item.body}</p>
                </div>
                <AnnouncementStatusBadge status={item.status} />
              </div>
              <div className="announcement-meta">
                <span>{t("list.author")}: <bdi dir="auto">{item.author.firstName} {item.author.lastName}</bdi></span>
                {item.visibility && <span>{t("list.audience")}: <bdi className="announcement-audience">{t(`audience.${item.visibility}`)}</bdi></span>}
                <span><time dateTime={item.createdAt}>{t("list.date")}: <bdi dir="auto">{formatStamp(item.createdAt) || formatDate(item.createdAt)}</bdi></time></span>
                {item.pinned && <span className="announcement-pinned">{t("list.pinned")}</span>}
              </div>
            </Link>
          ))}
          {hasMore && (
            <button type="button" onClick={() => setOffset((current) => current + limit)} disabled={isFetching} className="announcement-action announcement-load-more">
              {isFetching ? t("list.loadingMore") : t("list.loadMore")}
            </button>
          )}
        </div>
      )}
    </main>
  );
}

function AnnouncementIcon(): React.JSX.Element {
  return <svg viewBox="0 0 24 24"><path d="M4 10v4a2 2 0 0 0 2 2h2l4 4V4L8 8H6a2 2 0 0 0-2 2Z" /><path d="m15 9 5-3v12l-5-3" /></svg>;
}
