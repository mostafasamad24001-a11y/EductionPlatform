import type { FieldValues, UseFormReturn } from "react-hook-form";

/**
 * Form-level alert bound to the RHF `root` error slot. Flow layout keeps it
 * RTL-safe; `role="alert"` announces server-side failures to screen readers.
 */
export function FormAlert<TFieldValues extends FieldValues>({
  form,
  className = "rounded-md bg-red-50 p-3 text-sm text-red-700",
}: {
  form: UseFormReturn<TFieldValues, unknown, unknown>;
  className?: string;
}): React.JSX.Element | null {
  const message = form.formState.errors.root?.message;
  if (typeof message !== "string" || !message) return null;
  return (
    <div role="alert" className={className}>
      {message}
    </div>
  );
}
