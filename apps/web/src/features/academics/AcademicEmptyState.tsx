/**
 * AcademicEmptyState — shared empty state for structural list/section pages.
 * Read-only build: intentionally NO create CTA (mutations are deferred).
 */
import { EmptyState } from "@/app/ux-states";

export function AcademicEmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}): React.JSX.Element {
  return <EmptyState title={title} description={description} />;
}
