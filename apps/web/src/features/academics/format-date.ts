import { formatCivilDate } from "../localization/formatters";

/**
 * Format a stored civil date without converting it through a viewer timezone.
 */
export function formatAcademicDate(isoDate: string): string {
  const dateOnly = isoDate.slice(0, 10);
  const formatted = formatCivilDate(dateOnly);
  return formatted === "—" ? isoDate : formatted;
}
