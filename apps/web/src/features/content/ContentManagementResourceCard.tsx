import { Link, type To } from "react-router";
import { useTranslation } from "react-i18next";
import type { ManagementContentItemSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { ContentStatusBadge } from "./ContentStatusBadge";

export function ContentManagementResourceCard({
  item,
  href,
  updatedAt,
}: {
  item: ManagementContentItemSummary;
  href: To;
  updatedAt: string;
}): React.JSX.Element {
  const { t } = useTranslation("content");
  const isLink = item.contentType === "url";
  return (
    <article className="resource-card management-resource-card">
      <div className="resource-card-topline">
        <span className={`resource-type-icon${isLink ? " is-link" : " is-file"}`}>
          <AcademicIcon name={isLink ? "link" : "file"} size={23} />
        </span>
        <ContentStatusBadge value={item.status} />
      </div>
      <div className="resource-card-copy">
        <h2><Link to={href} dir="auto">{item.title}</Link></h2>
        {item.description ? <p dir="auto">{item.description}</p> : null}
      </div>
      <div className="resource-card-footer">
        <span>{t("management.updated")} {updatedAt}</span>
        <Link to={href} className="resource-card-open" aria-label={t("management.openContent", { title: item.title })}>
          <AcademicIcon name="forward" size={18} />
        </Link>
      </div>
    </article>
  );
}
