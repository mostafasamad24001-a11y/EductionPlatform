import { z } from "zod";
import i18n from "@/features/localization/i18n";
import {
  createAssignmentRequestSchema,
  patchAssignmentRequestSchema,
  type CreateAssignmentRequest,
  type PatchAssignmentRequest,
} from "@education-template/shared";
import { resolveInstitutionLocalDateTime } from "@/lib/timezone";

export interface AssignmentFormValues {
  subjectOfferingId: string;
  title: string;
  instructions: string;
  opensDate: string;
  opensTime: string;
  dueDate: string;
  dueTime: string;
  closeDate: string;
  closeTime: string;
}

export type AssignmentFormOutput = CreateAssignmentRequest | PatchAssignmentRequest;

type DeadlinePath = "opensDate" | "dueDate" | "closeDate";

/**
 * Client form schema: raw layer carries only friendly UX messages; every wire
 * constraint (max lengths, uuid, instants, strictness) is enforced by piping
 * through the exact shared request schema the API route parses with.
 */
export function createAssignmentFormSchema(
  mode: "create" | "edit",
  timezone: string,
): z.ZodType<AssignmentFormOutput, AssignmentFormValues> {
  const raw = z.object({
    subjectOfferingId:
      mode === "create" ? z.string().min(1, "Select an offering.") : z.string(),
    title: z.string().trim().min(1, "Title is required."),
    instructions: z.string(),
    opensDate: z.string(),
    opensTime: z.string(),
    dueDate: z.string(),
    dueTime: z.string(),
    closeDate: z.string(),
    closeTime: z.string(),
  });

  const payloadSchema = raw.transform((value, ctx) => {
      let failed = false;
      const instant = (
        date: string,
        time: string,
        path: DeadlinePath,
      ): string | null => {
        if (!date && !time) return null;
        try {
          return resolveInstitutionLocalDateTime(date, time, timezone);
        } catch {
          failed = true;
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [path],
            message: i18n.t("common:formErrors.invalidDateTime"),
          });
          return null;
        }
      };

      const temporal = {
        opensAt: instant(value.opensDate, value.opensTime, "opensDate"),
        dueAt: instant(value.dueDate, value.dueTime, "dueDate"),
        closesAt: instant(value.closeDate, value.closeTime, "closeDate"),
      };
      const instructions = value.instructions.trim() || null;
      if (failed) return z.NEVER;

      return mode === "create"
        ? {
            subjectOfferingId: value.subjectOfferingId,
            title: value.title,
            instructions,
            ...temporal,
          }
        : { title: value.title, instructions, ...temporal };
    });

  const wireSchema =
    mode === "create"
      ? createAssignmentRequestSchema
      : patchAssignmentRequestSchema;

  return payloadSchema.pipe(
    wireSchema as unknown as z.ZodType<
      AssignmentFormOutput,
      z.output<typeof payloadSchema>
    >,
  );
}
