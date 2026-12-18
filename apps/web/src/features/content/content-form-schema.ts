import { z } from "zod";
import { createContentRequestSchema } from "@education-template/shared";

export interface ContentCreateFormValues {
  subjectOfferingId: string;
  title: string;
  description: string;
  contentType: "file" | "url";
  externalUrl: string;
}

/**
 * Raw layer carries friendly required-messages; wire constraints (uuid, caps,
 * HTTPS-only URL, file/url discrimination) come from the shared schema the API
 * route parses with.
 */
const contentCreateFormPayloadSchema = z
  .object({
    subjectOfferingId: z.string().min(1, "Select a subject offering."),
    title: z.string().trim().min(1, "Title is required."),
    description: z.string(),
    contentType: z.enum(["file", "url"]),
    externalUrl: z.string(),
  })
  .transform((value) => {
    const base = {
      subjectOfferingId: value.subjectOfferingId,
      title: value.title,
      description: value.description.trim() || null,
    };
    return value.contentType === "url"
      ? { ...base, contentType: "url" as const, externalUrl: value.externalUrl.trim() }
      : { ...base, contentType: "file" as const };
  });

export const contentCreateFormSchema =
  contentCreateFormPayloadSchema.pipe(
    createContentRequestSchema as unknown as z.ZodType<
      z.output<typeof createContentRequestSchema>,
      z.output<typeof contentCreateFormPayloadSchema>
    >,
  );
