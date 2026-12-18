import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useOwnSupportCases } from "./use-support";
import { SupportStatusBadge } from "./SupportStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { SupportContact } from "@/features/institution-settings/support-contact";
import "./support-page.css";

/** Requester plane — list of the caller's OWN support cases (`/support`). */
export function SupportPage() {
  const { t } = useTranslation("support");
  const { formatDate } = useInstitutionDateFormatters();
  const [offset, setOffset] = useState(0);
  const limit = 20;
  const { data, isLoading, isError, refetch, isFetching } = useOwnSupportCases({ limit, offset });

  if (isLoading) {
    return <main className="campus-support-entry batch3-page batch3-support" aria-busy="true">
      <header className="support-entry-heading"><div><h1>{t("list.title")}</h1><p>{t("list.subtitle")}</p></div></header>
      <aside className="support-contact-local" aria-label={t("list.contactSupport")}><SupportContact /></aside>
      <div className="support-case-list">{[0, 1, 2].map((item) => <div className="support-entry-skeleton" key={item} />)}</div>
      <span className="sr-only">{t("list.loadingCases")}</span>
    </main>;
  }

  if (isError) {
    return <main className="campus-support-entry batch3-page batch3-support">
      <header className="support-entry-heading"><div><h1>{t("list.title")}</h1><p>{t("list.subtitle")}</p></div></header>
      <aside className="support-contact-local" aria-label={t("list.contactSupport")}><SupportContact /></aside>
      <section className="support-entry-state support-entry-error" role="alert">
        <span className="support-entry-mark" aria-hidden="true"><SupportIcon /></span>
        <h2>{t("errors.load")}</h2>
        <button type="button" className="support-entry-action" onClick={() => void refetch()}>{t("errors.retry")}</button>
      </section>
    </main>;
  }

  const items = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  return (
    <main className="campus-support-entry batch3-page batch3-support">
      <header className="support-entry-heading campus-page-heading">
        <div>
          <h1>{t("list.title")}</h1>
          <p>{t("list.subtitle")}</p>
        </div>
        <Link to="/support/new" className="campus-button-primary">{t("list.newCase")}</Link>
      </header>

      <aside className="support-contact-local" aria-label={t("list.contactSupport")}><SupportContact /></aside>

      {items.length === 0 ? (
        <section className="support-entry-state">
          <span className="support-entry-mark" aria-hidden="true"><SupportIcon /></span>
          <h2>{t("list.emptyTitle")}</h2>
          <p>{t("list.empty")}</p>
          <Link to="/support/new" className="campus-button-primary">{t("list.newCase")}</Link>
        </section>
      ) : (
        <section className="support-case-section" aria-labelledby="support-case-list-title">
          <div className="support-case-section-heading">
            <h2 id="support-case-list-title">{t("list.casesHeading")}</h2>
          </div>
          <div className="support-case-list campus-record-list">
            {items.map((item) => (
              <Link key={item.id} to={`/support/${item.id}`} className="support-case-record campus-record batch3-support-record">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <bdi dir="ltr" className="support-case-number">{item.caseNumber}</bdi>
                    <h2 className="mt-1 truncate" dir="auto">{item.subject}</h2>
                  </div>
                  <SupportStatusBadge status={item.status} />
                </div>
                <div className="support-case-updated">
                  <time dateTime={item.lastActivityAt}>{t("list.updated")}: <bdi dir="auto">{formatDate(item.lastActivityAt)}</bdi></time>
                </div>
              </Link>
            ))}
            {hasMore && (
              <button type="button" onClick={() => setOffset((current) => current + limit)} disabled={isFetching} className="support-entry-action support-entry-load-more">
                {isFetching ? t("list.loadingMore") : t("list.loadMore")}
              </button>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

function SupportIcon(): React.JSX.Element {
  return <svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4v-4.7A2.5 2.5 0 0 1 4 13.5v-8Z" /><path d="M8 8h8M8 11.5h5" /></svg>;
}
