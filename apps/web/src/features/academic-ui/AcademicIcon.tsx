import type { ReactNode, SVGProps } from "react";

export type AcademicIconName =
  | "assignments"
  | "assessments"
  | "attendance"
  | "back"
  | "book"
  | "campus"
  | "calendar"
  | "clock"
  | "content"
  | "file"
  | "forward"
  | "grades"
  | "link"
  | "search"
  | "timetable"
  | "check";

const shapes: Record<AcademicIconName, ReactNode> = {
  assignments: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V2h6v2M8 10h8M8 14h6M8 18h4" /></>,
  assessments: <><path d="M8 3h7l5 5v13H4V3h4Z" /><path d="M15 3v5h5M8 14l2.5 2.5L16 11" /></>,
  attendance: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 12l2 2 4-5" /></>,
  back: <><path d="M19 12H5m7 7-7-7 7-7" /></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /><path d="M8 7h8M8 10h6" /></>,
  campus: <><path d="m3 9 9-5 9 5-9 5-9-5Z" /><path d="M5 11v7m4-5v5m6-5v5m4-7v7M3 20h18" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M8 14h3m3 0h3M8 17h3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  content: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22zM4 5.5v13A2.5 2.5 0 0 1 6.5 16H20" /><path d="M8 7h8M8 10h6" /></>,
  file: <><path d="M7 3h7l5 5v13H5V3h2Z" /><path d="M14 3v5h5M8 13h8m-8 4h8" /></>,
  forward: <><path d="M5 12h14m-7-7 7 7-7 7" /></>,
  grades: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 5-6" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" /><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
  timetable: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 10h18M8 14h3m3 0h2M8 17h3" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16.5 9" /></>,
};

export function AcademicIcon({
  name,
  size = 22,
  ...props
}: SVGProps<SVGSVGElement> & { name: AcademicIconName; size?: number }): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {shapes[name]}
    </svg>
  );
}
