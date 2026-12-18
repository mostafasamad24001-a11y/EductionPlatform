import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAnnouncements } from "./use-announcements";
import { AnnouncementStatusBadge } from "./AnnouncementStatusBadge";
import type { AnnouncementStatus } from "@education-template/shared";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import "./announcement-pages.css";

type StatusFilter = "all" | AnnouncementStatus;

export function AnnouncementManageListPage() {
  const { t } = useTranslation("announcements");
  const { formatDate } = useInstitutionDateFormatters();
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const limit = 20;
  const { data, isLoading, isError, refetch, isFetching } = useAnnouncements({ limit, offset });

  if (isLoading) {
    return <main className="campus-announcement-page batch3-page batch3-announcements" aria-busy="true">
      <header className="announcement-heading"><div><h1>{t("manage.title")}</h1></div></header>
      <div className="announcement-list">{[0, 1, 2].map((item) => <div className="announcement-skeleton" key={item} />)}</div>
      <span className="sr-only">{t("list.loadMore")}</span>
    </main>;
  }

  if (isError) {
    return <main className="campus-announcement-page batch3-page batch3-announcements">
      <header className="announcement-heading"><div><h1>{t("manage.title")}</h1></div></header>
      <div className="announcement-state" role="alert"><p>{t("errors.conflict")}</p><button type="button" className="announcement-action" onClick={() => void refetch()}>{t("errors.retry")}</button></div>
    </main>;
  }

  const allItems = data?.items ?? [];
  const items = filter === "all" ? allItems : allItems.filter((item) => item.status === filter);
  const hasMore = data?.hasMore ?? false;
  const tabs: { key: StatusFilter; label: string }[] = [
    { key: "all", label: t("manage.all") },
    { key: "draft", label: t("manage.drafts") },
    { key: "published", label: t("manage.published") },
    { key: "archived", label: t("manage.archived") },
  ];

  return (
    <main className="campus-announcement-page batch3-page batch3-announcements">
      <header className="announcement-heading">
        <div>
          <h1>{t("manage.title")}</h1>
          <p>{t("manage.subtitle")}</p>
        </div>
        <Link to="/academic/announcements/manage/new" className="announcement-action announcement-action-primary">{t("manage.create")}</Link>
      </header>

      <div className="batch3-segmented announcement-filters" role="group" aria-label={t("manage.filterLabel")}>
        {tabs.map((tab) => (
          <button key={tab.key} type="button" aria-pressed={filter === tab.key} onClick={() => { setFilter(tab.key); setOffset(0); }}>
            {tab.label}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <section className="announcement-empty">
          <span className="announcement-empty-mark" aria-hidden="true"><AnnouncementIcon /></span>
          <h2>{t("manage.filteredEmptyTitle")}</h2>
          <p>{t(filter === "all" ? "list.empty" : "manage.filteredEmpty")}</p>
          {filter !== "all" && <button type="button" className="announcement-action" onClick={() => { setFilter("all"); setOffset(0); }}>{t("manage.showAll")}</button>}
        </section>
      ) : (
        <div className="announcement-list campus-record-list">
          {items.map((item) => (
            <section key={item.id} className="announcement-card announcement-manage-row batch3-announcement-row">
              <div className="announcement-manage-copy">
                <Link to={`/academic/announcements/manage/${item.id}`}><span dir="auto">{item.title}</span></Link>
                <div className="announcement-meta mt-2">
                  <AnnouncementStatusBadge status={item.status} />
                  <span><bdi dir="auto">{item.author.firstName} {item.author.lastName}</bdi></span>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  {item.visibility && <span className="announcement-audience">{t(`audience.${item.visibility}`)}</span>}
                  {item.pinned && <span className="announcement-pinned">{t("list.pinned")}</span>}
                </div>
              </div>
              {item.status === "draft" && (
                <Link to={`/academic/announcements/manage/${item.id}/edit`} className="announcement-action">{t("edit.title")}</Link>
              )}
            </section>
          ))}
          {hasMore && <button type="button" onClick={() => setOffset((current) => current + limit)} disabled={isFetching} className="announcement-action announcement-load-more">{isFetching ? t("list.loadingMore") : t("list.loadMore")}</button>}
        </div>
      )}
    </main>
  );
}

function AnnouncementIcon(): React.JSX.Element {
  return <svg viewBox="0 0 24 24"><path d="M4 10v4a2 2 0 0 0 2 2h2l4 4V4L8 8H6a2 2 0 0 0-2 2Z" /><path d="m15 9 5-3v12l-5-3" /></svg>;
}
