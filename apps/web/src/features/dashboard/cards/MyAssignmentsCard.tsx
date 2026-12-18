import { useTranslation } from "react-i18next";
import { useStudentAssignments } from "@/features/assignments/use-student-assignments";
import { Link } from "react-router";

/**
 * MyAssignmentsCard — shows up to 5 published assignments.
 * Visible only when assignments.submit AND assignments.read.
 */
export function MyAssignmentsCard(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const { data, isLoading, isError } = useStudentAssignments({
    status: "published",
    limit: 5,
    offset: 0,
  });

  if (isLoading) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("assignments.title")}
        </h3>
        <div aria-hidden="true" className="mt-4 space-y-2">
          <div className="h-3 w-4/5 animate-pulse rounded-full bg-gray-200" />
          <div className="h-3 w-3/5 animate-pulse rounded-full bg-gray-200" />
        </div>
        <p className="mt-3 text-xs text-gray-500">{t("loading")}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("assignments.title")}
        </h3>
        <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{t("error")}</p>
      </div>
    );
  }

  const assignments = data?.assignments ?? [];

  return (
    <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-gray-800">{t("assignments.title")}</h3>
        <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl bg-gray-100 text-xs font-semibold text-[var(--institution-brand-primary)]">01</span>
      </div>
      {assignments.length === 0 ? (
        <p className="rounded-xl bg-gray-100 px-4 py-3 text-sm leading-6 text-gray-600">{t("assignments.empty")}</p>
      ) : (
        <ul className="divide-y divide-gray-200">
          {assignments.map((a) => (
            <li key={a.id} className="first:border-t first:border-gray-200">
              <Link
                to={`/assignments/${a.id}`}
                className="flex min-h-12 items-center justify-between gap-3 px-1 text-sm font-medium text-[var(--institution-brand-primary)] transition hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--institution-brand-primary)]"
              >
                <span dir="auto">{a.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
