import { useTranslation } from "react-i18next";
import { useParams, Link } from "react-router";
import { useAnnouncementDetail } from "./use-announcements";
import { AnnouncementStatusBadge } from "./AnnouncementStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import "./announcement-pages.css";

export function AnnouncementDetailPage() {
  const { t } = useTranslation("announcements");
  const { formatDate, formatStamp } = useInstitutionDateFormatters();
  const { announcementId } = useParams<{ announcementId: string }>();
  const { data, isLoading, isError, refetch } = useAnnouncementDetail(announcementId ?? null);

  if (isLoading) {
    return <main className="campus-announcement-detail" aria-busy="true">
      <section className="announcement-detail-shell">
        <div className="announcement-detail-head"><div className="announcement-skeleton" /><span className="sr-only">{t("list.loadMore")}</span></div>
        <div className="announcement-detail-content"><div className="announcement-skeleton" /></div>
      </section>
    </main>;
  }

  if (isError || !data) {
    return (
      <main className="campus-announcement-detail">
        <div className="announcement-state" role="alert">
          <h1 className="announcement-detail-title">{t("detail.notFound")}</h1>
          <p>{t("errors.conflict")}</p>
          <button type="button" className="announcement-action" onClick={() => void refetch()}>{t("errors.retry")}</button>
          <Link to="/academic/announcements" className="announcement-action">{t("list.title")}</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="campus-announcement-detail batch3-page batch3-announcements">
      <article className="announcement-detail-shell">
        <header className="announcement-detail-head">
          <Link to="/academic/announcements" className="announcement-detail-back">
            <span aria-hidden="true" className="directional-arrow">&larr;</span>{t("detail.backToList")}
          </Link>
          <h1 dir="auto" className="announcement-detail-title">{data.title}</h1>
          <div className="announcement-detail-meta">
            <AnnouncementStatusBadge status={data.status} />
            {data.visibility && <span>{t("list.audience")}: <bdi className="announcement-audience">{t(`audience.${data.visibility}`)}</bdi></span>}
            {data.pinned && <span className="announcement-pinned">{t("list.pinned")}</span>}
            <span>{t("detail.authorLabel")}: <bdi dir="auto">{data.author.firstName} {data.author.lastName}</bdi></span>
            <time dateTime={data.createdAt}>{t("list.date")}: <bdi dir="auto">{formatStamp(data.createdAt) || formatDate(data.createdAt)}</bdi></time>
            {data.publishedAt && <time dateTime={data.publishedAt}>{t("detail.publishedAt")}: <bdi dir="auto">{formatStamp(data.publishedAt) || formatDate(data.publishedAt)}</bdi></time>}
          </div>
        </header>
        <div dir="auto" className="announcement-detail-content whitespace-pre-wrap">{data.body}</div>
      </article>
    </main>
  );
}
