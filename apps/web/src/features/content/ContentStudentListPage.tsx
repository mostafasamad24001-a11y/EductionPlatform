import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { useContentGate } from "./content-gate";
import { useStudentOfferings, useStudentContentItems } from "./use-student-content";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { formatNumber } from "@/features/localization/formatters";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { ContentResourceCard } from "./ContentResourceCard";
import { contentListSearchSuffix, readContentOffset } from "./content-list-state";
import "./content-batch7.css";

export function ContentStudentListPage(): React.JSX.Element {
  const { t } = useTranslation("content");
  const gate = useContentGate();
  const { formatDate } = useInstitutionDateFormatters();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedOfferingId = searchParams.get("offering");
  const offeringsOffset = readContentOffset(searchParams, "offeringsOffset");
  const itemsOffset = readContentOffset(searchParams, "itemsOffset");
  const contentTypeParam = searchParams.get("contentType");
  const contentType = contentTypeParam === "file" || contentTypeParam === "url"
    ? contentTypeParam
    : undefined;
  const activeSearch = searchParams.get("q")?.trim() ?? "";
  const [searchDraft, setSearchDraft] = useState(activeSearch);

  const setListContext = (offeringId: string | null, nextOffset: number) => {
    const next = new URLSearchParams(searchParams);
    if (offeringId) {
      const changingOffering = selectedOfferingId !== offeringId;
      next.set("offering", offeringId);
      if (changingOffering) {
        next.delete("q");
        next.delete("contentType");
      }
      if (nextOffset > 0) next.set("itemsOffset", String(nextOffset));
      else next.delete("itemsOffset");
    } else {
      next.delete("offering");
      next.delete("q");
      next.delete("contentType");
      next.delete("itemsOffset");
      if (nextOffset > 0) next.set("offeringsOffset", String(nextOffset));
      else next.delete("offeringsOffset");
    }
    setSearchParams(next, { replace: true });
  };

  useEffect(() => setSearchDraft(activeSearch), [activeSearch]);

  const offeringsQuery = useStudentOfferings(offeringsOffset);
  const itemsQuery = useStudentContentItems(selectedOfferingId, itemsOffset, {
    contentType,
    q: activeSearch || undefined,
  });
  const selectedOffering = offeringsQuery.data?.offerings.find(
    (offering) => offering.subjectOfferingId === selectedOfferingId,
  );
  const manageLink = {
    pathname: "/content/manage",
    search: contentListSearchSuffix(searchParams),
  };

  const updateResourceFilter = (
    key: "contentType" | "q",
    value: string,
  ) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("itemsOffset");
    setSearchParams(next, { replace: true });
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateResourceFilter("q", searchDraft.trim());
  };

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("contentType");
    next.delete("q");
    next.delete("itemsOffset");
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="campus-page content-library-page batch7-content-page">
      <AcademicPageHero
        icon="content"
        title={<span dir="auto">{selectedOffering?.subjectName ?? t("management.learningMaterials")}</span>}
        description={t(selectedOfferingId ? "learning.resourcesDescription" : "management.studentDescription")}
        trailing={selectedOfferingId ? (
          <button type="button" className="hero-back-button" onClick={() => setListContext(null, offeringsOffset)}>
            <AcademicIcon name="back" size={17} />
            {t("learning.backToCourses")}
          </button>
        ) : undefined}
        action={gate.canManage ? <Link className="hero-action-button" to={manageLink}>{t("management.manageContent")}</Link> : undefined}
        className="batch7-content-hero"
      />

      {!selectedOfferingId ? (
        <>
          <div className="batch7-section-heading">
            <span>{t("learning.courseLibrary")}</span>
            <p>{t("learning.chooseCourse")}</p>
          </div>
          {offeringsQuery.isPending ? (
            <div className="content-offering-grid" aria-busy="true" aria-label={t("management.loadingOfferings")}>
              {[0, 1, 2].map((item) => <div className="content-offering-skeleton" key={item} />)}
            </div>
          ) : offeringsQuery.isError ? (
            <div className="work-state work-state-error" role="alert">
              <span>{t("management.offeringsError")}</span>
              <button type="button" onClick={() => void offeringsQuery.refetch()}>{t("management.retry")}</button>
            </div>
          ) : offeringsQuery.data?.offerings.length ? (
            <div className="content-offering-grid">
              {offeringsQuery.data.offerings.map((item) => (
                <button
                  type="button"
                  key={item.subjectOfferingId}
                  className="offering-resource-card"
                  onClick={() => setListContext(item.subjectOfferingId, 0)}
                >
                  <span className="offering-resource-mark"><AcademicIcon name="book" size={25} /></span>
                  <span className="offering-resource-copy">
                    <strong dir="auto">{item.subjectName}</strong>
                    <span dir="auto">{item.termName}</span>
                  </span>
                  <span className="offering-resource-count">
                    <strong>{formatNumber(item.publishedCount)}</strong>
                    <span>{t("management.publishedResources")}</span>
                  </span>
                  <span className="offering-resource-arrow" aria-hidden="true"><AcademicIcon name="calendar" size={18} /></span>
                </button>
              ))}
            </div>
          ) : (
            <div className="work-state work-state-empty">
              <span className="empty-icon"><AcademicIcon name="book" size={24} /></span>
              <h2>{t("management.emptyOfferings")}</h2>
              <p>{t("management.studentDescription")}</p>
            </div>
          )}
          <nav className="work-pagination" aria-label={t("management.learningMaterials")}>
            <button type="button" disabled={!offeringsOffset} onClick={() => setListContext(null, Math.max(0, offeringsOffset - 20))}>{t("pagination.previous")}</button>
            <button type="button" disabled={!offeringsQuery.data?.hasMore} onClick={() => setListContext(null, offeringsOffset + 20)}>{t("pagination.next")}</button>
          </nav>
        </>
      ) : (
        <>
          <div className="batch7-content-toolbar">
            <form className="batch7-resource-search" role="search" onSubmit={submitSearch}>
              <label className="sr-only" htmlFor="learning-resource-search">{t("learning.searchLabel")}</label>
              <AcademicIcon name="search" size={19} />
              <input
                id="learning-resource-search"
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder={t("learning.searchPlaceholder")}
                maxLength={120}
                dir="auto"
              />
              <button type="submit">{t("learning.searchAction")}</button>
            </form>
            <div className="batch7-resource-filters" role="group" aria-label={t("learning.filterLabel")}>
              {([
                ["", t("learning.allTypes")],
                ["file", t("management.fileUpload")],
                ["url", t("management.externalUrlType")],
              ] as const).map(([value, label]) => (
                <button
                  key={value || "all"}
                  type="button"
                  aria-pressed={(contentType ?? "") === value}
                  onClick={() => updateResourceFilter("contentType", value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="batch7-resource-list-heading">
            <div>
              <span>{t("learning.publishedResources")}</span>
              <p>{selectedOffering?.termName ?? t("learning.sharedForCourse")}</p>
            </div>
            {(contentType || activeSearch) && (
              <button type="button" onClick={clearFilters}>{t("learning.clearFilters")}</button>
            )}
          </div>
          {itemsQuery.isPending ? (
            <div className="batch7-resource-list" aria-busy="true" aria-label={t("management.loadingItems")}>
              {[0, 1, 2].map((item) => <div className="batch7-resource-skeleton" key={item} />)}
            </div>
          ) : itemsQuery.isError ? (
            <div className="work-state work-state-error" role="alert">
              <span>{t("management.itemsError")}</span>
              <button type="button" onClick={() => void itemsQuery.refetch()}>{t("management.retry")}</button>
            </div>
          ) : itemsQuery.data?.items.length ? (
            <div className="batch7-resource-list">
              {itemsQuery.data.items.map((item) => (
                <ContentResourceCard
                  key={item.id}
                  item={item}
                  formattedDate={formatDate(item.createdAt)}
                  href={{
                    pathname: `/content/${item.id}`,
                    search: contentListSearchSuffix(searchParams),
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="work-state work-state-empty">
              <span className="empty-icon"><AcademicIcon name="content" size={24} /></span>
              <h2>{activeSearch || contentType ? t("learning.noSearchResults") : t("management.emptyItems")}</h2>
              <p>{activeSearch || contentType ? t("learning.adjustSearch") : t("management.studentDescription")}</p>
              {(activeSearch || contentType) && <button type="button" onClick={clearFilters}>{t("learning.clearFilters")}</button>}
            </div>
          )}
          <nav className="work-pagination batch7-content-pagination" aria-label={t("management.contentItems")}>
            <button type="button" disabled={!itemsOffset} onClick={() => setListContext(selectedOfferingId, Math.max(0, itemsOffset - 20))}>{t("pagination.previous")}</button>
            <button type="button" disabled={!itemsQuery.data?.hasMore} onClick={() => setListContext(selectedOfferingId, itemsOffset + 20)}>{t("pagination.next")}</button>
          </nav>
        </>
      )}
    </div>
  );
}
