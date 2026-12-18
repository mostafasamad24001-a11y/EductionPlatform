import { useId } from "react";
import type {
  FieldPath,
  FieldValues,
  UseFormReturn,
} from "react-hook-form";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";

type AnyForm<TFieldValues extends FieldValues> = UseFormReturn<
  TFieldValues,
  unknown,
  unknown
>;

export function fieldErrorMessage<TFieldValues extends FieldValues>(
  form: AnyForm<TFieldValues>,
  name: FieldPath<TFieldValues>,
): string | undefined {
  const error = form.formState.errors[name] as { message?: unknown } | undefined;
  return typeof error?.message === "string" && error.message
    ? error.message
    : undefined;
}

function describedBy(
  errorId: string,
  error: string | undefined,
  descriptionId: string,
  description: string | undefined,
): string | undefined {
  const ids = [error ? errorId : null, description ? descriptionId : null]
    .filter((value): value is string => value !== null);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

interface CommonFieldProps<TFieldValues extends FieldValues> {
  form: AnyForm<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  required?: boolean;
  description?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  /** Visually hide the label but keep it as the accessible name (fieldset/legend patterns). */
  labelHidden?: boolean;
}

const DEFAULT_INPUT_CLASS =
  "mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100";

function useFieldShell() {
  const id = useId();
  return { id, errorId: `${id}-error`, descriptionId: `${id}-description` };
}

export function FormInput<TFieldValues extends FieldValues>({
  form,
  name,
  label,
  labelHidden,
  required,
  description,
  disabled,
  className,
  inputClassName = DEFAULT_INPUT_CLASS,
  type = "text",
  dir: inputDirection,
  ...rest
}: CommonFieldProps<TFieldValues> &
  Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "id" | "name" | "className" | "required" | "aria-invalid" | "form"
  >): React.JSX.Element {
  const { id, errorId, descriptionId } = useFieldShell();
  const error = fieldErrorMessage(form, name);
  return (
    <div className={className}>
      <label htmlFor={id} className={labelHidden ? "sr-only" : "block text-sm font-medium text-gray-700"}>
        {label}
      </label>
      {description ? (
        <p id={descriptionId} className="mt-1 text-sm text-gray-500">
          {description}
        </p>
      ) : null}
      <input
        id={id}
        type={type}
        dir={
          inputDirection ??
          (type === "email" ||
          type === "url" ||
          type === "tel" ||
          type === "number" ||
          type === "password"
            ? "ltr"
            : type === "text" || type === "search"
              ? "auto"
              : undefined)
        }
        aria-required={required || undefined}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(errorId, error, descriptionId, description)}
        className={inputClassName}
        {...rest}
        {...form.register(name)}
      />
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormTextarea<TFieldValues extends FieldValues>({
  form,
  name,
  label,
  labelHidden,
  required,
  description,
  disabled,
  className,
  inputClassName = DEFAULT_INPUT_CLASS,
  rows = 3,
  dir: inputDirection,
  ...rest
}: CommonFieldProps<TFieldValues> &
  Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    "id" | "name" | "className" | "required" | "aria-invalid" | "form"
  >): React.JSX.Element {
  const { id, errorId, descriptionId } = useFieldShell();
  const error = fieldErrorMessage(form, name);
  return (
    <div className={className}>
      <label htmlFor={id} className={labelHidden ? "sr-only" : "block text-sm font-medium text-gray-700"}>
        {label}
      </label>
      {description ? (
        <p id={descriptionId} className="mt-1 text-sm text-gray-500">
          {description}
        </p>
      ) : null}
      <textarea
        id={id}
        rows={rows}
        dir={inputDirection ?? "auto"}
        aria-required={required || undefined}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(errorId, error, descriptionId, description)}
        className={inputClassName}
        {...rest}
        {...form.register(name)}
      />
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormSelect<TFieldValues extends FieldValues>({
  form,
  name,
  label,
  labelHidden,
  required,
  description,
  disabled,
  className,
  inputClassName = DEFAULT_INPUT_CLASS,
  children,
  ...rest
}: CommonFieldProps<TFieldValues> &
  Omit<
    SelectHTMLAttributes<HTMLSelectElement>,
    "id" | "name" | "className" | "required" | "aria-invalid" | "form"
  >): React.JSX.Element {
  const { id, errorId, descriptionId } = useFieldShell();
  const error = fieldErrorMessage(form, name);
  return (
    <div className={className}>
      <label htmlFor={id} className={labelHidden ? "sr-only" : "block text-sm font-medium text-gray-700"}>
        {label}
      </label>
      {description ? (
        <p id={descriptionId} className="mt-1 text-sm text-gray-500">
          {description}
        </p>
      ) : null}
      <select
        id={id}
        aria-required={required || undefined}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(errorId, error, descriptionId, description)}
        className={inputClassName}
        {...rest}
        {...form.register(name)}
      >
        {children}
      </select>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormCheckbox<TFieldValues extends FieldValues>({
  form,
  name,
  label,
  disabled,
  className,
}: CommonFieldProps<TFieldValues>): React.JSX.Element {
  const { id, errorId } = useFieldShell();
  const error = fieldErrorMessage(form, name);
  return (
    <div className={className}>
      <label htmlFor={id} className="flex items-center gap-2 text-sm text-gray-700">
        <input
          id={id}
          type="checkbox"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          {...form.register(name)}
        />
        <span>{label}</span>
      </label>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Uncontrolled children slot for fully custom controls (render prop style). */
export function FieldHint({
  id,
  children,
}: {
  id?: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <p id={id} className="mt-1 text-sm text-gray-500">
      {children}
    </p>
  );
}
