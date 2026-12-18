import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { DefaultValues, FieldValues } from "react-hook-form";
import type { ZodType } from "zod";

export interface CanonicalFormOptions<TInput extends FieldValues, TOutput> {
  /** Schema whose INPUT is the raw form value shape and OUTPUT is the wire DTO. */
  schema: ZodType<TOutput, TInput>;
  defaultValues: TInput;
}

/**
 * Canonical form hook: zod resolver (feature schema that `.pipe()`s the shared
 * wire schema), submit-time validation, first-error criteria, focus-on-error.
 * `handleSubmit` receives the parsed wire DTO, already validated by the exact
 * schema the API route parses with.
 */
export function useCanonicalForm<TInput extends FieldValues, TOutput>(
  options: CanonicalFormOptions<TInput, TOutput>,
) {
  return useForm<TInput, unknown, TOutput>({
    resolver: zodResolver(options.schema),
    mode: "onSubmit",
    criteriaMode: "firstError",
    shouldFocusError: true,
    defaultValues: options.defaultValues as DefaultValues<TInput>,
  });
}
