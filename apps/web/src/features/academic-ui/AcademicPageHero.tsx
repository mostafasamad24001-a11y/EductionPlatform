import type { ReactNode } from "react";
import { AcademicIcon, type AcademicIconName } from "./AcademicIcon";

export function AcademicPageHero({
  icon,
  title,
  description,
  action,
  trailing,
  className = "",
}: {
  icon: AcademicIconName;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  trailing?: ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <header className={`academic-page-hero ${className}`}>
      <span className="academic-page-hero-icon"><AcademicIcon name={icon} size={24} /></span>
      <div className="academic-page-hero-copy">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {trailing ? <div className="academic-page-hero-trailing">{trailing}</div> : null}
      {action ? <div className="academic-page-hero-action">{action}</div> : null}
    </header>
  );
}
