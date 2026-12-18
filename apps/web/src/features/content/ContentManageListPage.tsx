import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { ContentStatus } from "@education-template/shared";
import { useManageOfferings, useManageContentItems } from "./use-content-management";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { formatNumber } from "@/features/localization/formatters";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { SegmentedControl } from "@/features/academic-ui/SegmentedControl";
import { ContentManagementResourceCard } from "./ContentManagementResourceCard";
import {
  contentListSearchSuffix,
  readContentOffset,
} from "./content-list-state";

const contentStatuses: readonly ContentStatus[] = [
  "draft",
  "published",
  "archived",
];

export function ContentManageListPage() {
  const { t } = useTranslation("content");
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedOfferingId = searchParams.get("offering");
  const { formatDate } = useInstitutionDateFormatters();
  const statusValue = searchParams.get("status");
  const status = contentStatuses.find((value) => value === statusValue);
  const offeringsOffset = readContentOffset(searchParams, "offeringsOffset");
  const itemsOffset = readContentOffset(searchParams, "itemsOffset");
  const offset = selectedOfferingId ? itemsOffset : offeringsOffset;

  const updateListState = (updates: {
    offering?: string | null;
    status?: ContentStatus | null;
    offeringsOffset?: number;
    itemsOffset?: number;
  }) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if ("offering" in updates) {
        if (updates.offering) next.set("offering", updates.offering);
        else next.delete("offering");
      }
      if ("status" in updates) {
        if (updates.status) next.set("status", updates.status);
        else next.delete("status");
      }
      for (const key of ["offeringsOffset", "itemsOffset"] as const) {
        if (!(key in updates)) continue;
        const value = updates[key];
        if (value && value > 0) next.set(key, String(value));
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  };

  const offeringsQuery = useManageOfferings(offeringsOffset);
  const itemsQuery = useManageContentItems(selectedOfferingId, {
    limit: 20,
    offset,
    status,
  });

  return (
    <div className="campus-page content-library-page">
      <AcademicPageHero
        icon="content"
        title={t(selectedOfferingId ? "management.contentItems" : "management.title")}
        description={t("management.managementDescription")}
        trailing={selectedOfferingId ? (
          <button type="button" className="hero-back-button" onClick={() => updateListState({ offering: null, status: null, itemsOffset: 0 })}>
            <AcademicIcon name="back" size={17} />{t("navigation.backToOfferings")}
          </button>
        ) : <Link className="hero-action-button hero-action-secondary" to={{ pathname: "/content", search: contentListSearchSuffix(searchParams) }}>{t("navigation.studentView")}</Link>}
        action={selectedOfferingId ? (
          <Link className="hero-action-button" to={{ pathname: "/content/manage/new", search: contentListSearchSuffix(searchParams) }}>{t("management.newContent")}</Link>
        ) : undefined}
      />

      {!selectedOfferingId ? (
        <>
          {offeringsQuery.isPending ? (
            <div className="content-offering-grid" aria-busy="true">{[0,1,2].map((item)=><div className="content-offering-skeleton" key={item}/>)}</div>
          ) : offeringsQuery.isError ? (
            <div className="work-state work-state-error" role="alert"><span>{t("management.offeringsError")}</span><button type="button" onClick={() => void offeringsQuery.refetch()}>{t("management.retry")}</button></div>
          ) : offeringsQuery.data?.offerings.length ? (
            <div className="content-offering-grid">
              {offeringsQuery.data?.offerings.map((item) => (
                <button type="button" key={item.subjectOfferingId} className="offering-resource-card" onClick={() => updateListState({ offering: item.subjectOfferingId, status: null, itemsOffset: 0 })}>
                  <span className="offering-resource-mark"><AcademicIcon name="book" size={25} /></span>
                  <span className="offering-resource-copy">
                    <strong dir="auto">{item.subjectName}</strong>
                    <span dir="auto">{item.termName}</span>
                  </span>
                  <span className="offering-status-counts">
                    <span><i className="status-dot status-draft" />{t("counts.draft", { count: item.draftCount, formattedCount: formatNumber(item.draftCount) })}</span>
                    <span><i className="status-dot status-published" />{t("counts.published", { count: item.publishedCount, formattedCount: formatNumber(item.publishedCount) })}</span>
                    <span><i className="status-dot status-archived" />{t("counts.archived", { count: item.archivedCount, formattedCount: formatNumber(item.archivedCount) })}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="work-state work-state-empty"><span className="empty-icon"><AcademicIcon name="book" size={24} /></span><h2>{t("management.emptyManageOfferings")}</h2></div>
          )}
          <div className="work-pagination">
            <button
              disabled={!offset}
              onClick={() =>
                updateListState({
                  offeringsOffset: Math.max(0, offset - 20),
                })
              }
            >
              {t("pagination.previous")}
            </button>
            <button
              disabled={!offeringsQuery.data?.hasMore}
              onClick={() =>
                updateListState({ offeringsOffset: offset + 20 })
              }
            >
              {t("pagination.next")}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="work-list-toolbar content-status-toolbar">
            <SegmentedControl
              label={t("fields.status")}
              value={status ?? ""}
              options={[
                { value: "", label: t("status.all") },
                { value: "draft", label: t("status.draft") },
                { value: "published", label: t("status.published") },
                { value: "archived", label: t("status.archived") },
              ]}
              onChange={(value) => {
                updateListState({
                  status: (value || null) as ContentStatus | null,
                  itemsOffset: 0,
                });
              }}
            />
          </div>

          {itemsQuery.isPending ? (
            <div className="resource-grid" aria-busy="true">{[0,1,2].map((item)=><div className="resource-card-skeleton" key={item}/>)}</div>
          ) : itemsQuery.isError ? (
            <div className="work-state work-state-error" role="alert"><span>{t("management.itemsError")}</span><button type="button" onClick={() => void itemsQuery.refetch()}>{t("management.retry")}</button></div>
          ) : itemsQuery.data?.items.length ? (
            <div className="resource-grid">
              {itemsQuery.data?.items.map((item) => (
                <ContentManagementResourceCard
                  key={item.id}
                  item={item}
                  updatedAt={formatDate(item.updatedAt)}
                  href={{ pathname: `/content/manage/${item.id}`, search: contentListSearchSuffix(searchParams) }}
                />
              ))}
            </div>
          ) : (
            <div className="work-state work-state-empty"><span className="empty-icon"><AcademicIcon name="content" size={24} /></span><h2>{t("management.emptyManageItems")}</h2></div>
          )}
          <div className="work-pagination">
            <button
              disabled={!offset}
              onClick={() =>
                updateListState({
                  itemsOffset: Math.max(0, offset - 20),
                })
              }
            >
              {t("pagination.previous")}
            </button>
            <button
              disabled={!itemsQuery.data?.hasMore}
              onClick={() =>
                updateListState({ itemsOffset: offset + 20 })
              }
            >
              {t("pagination.next")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
