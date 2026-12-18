import { Link } from "react-router";
import type { To } from "react-router";
import { useTranslation } from "react-i18next";
import type { StudentContentItemSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";

export function ContentResourceCard({
  item,
  href,
  formattedDate,
}: {
  item: StudentContentItemSummary;
  href: To;
  formattedDate: string;
}): React.JSX.Element {
  const { t } = useTranslation("content");
  const isLink = item.contentType === "url";
  return (
    <article className={`batch7-resource-row${isLink ? " is-external" : " is-file"}`}>
      <span className="batch7-resource-mark" aria-hidden="true">
        <AcademicIcon name={isLink ? "link" : "file"} size={23} />
      </span>
      <div className="batch7-resource-copy">
        <span className="batch7-resource-type">{t(isLink ? "management.externalUrlType" : "management.fileUpload")}</span>
        <h2><Link to={href} dir="auto">{item.title}</Link></h2>
        {item.description ? <p dir="auto">{item.description}</p> : null}
      </div>
      <div className="batch7-resource-meta">
        <time dateTime={item.createdAt}>{formattedDate}</time>
        <Link to={href} className="batch7-resource-open">
          <span>{t("learning.resourceDetails")}</span>
          <AcademicIcon name="forward" size={17} className="directional-arrow" />
        </Link>
      </div>
    </article>
  );
}
