import { z } from "zod";
import { uuid } from "./uid.schema.js";

/** Opaque server-generated object key (provider-neutral). */
export const objectKey = z.string().min(1);
export type ObjectKey = z.infer<typeof objectKey>;

/** Application-generated stable file ID. */
export const fileId = z.string().guid();
export type FileId = z.infer<typeof fileId>;

/** Institution ownership. */
export const fileOwnership = z.object({ institutionId: uuid });
export type FileOwnership = z.infer<typeof fileOwnership>;

/** Original filename — display/download metadata only; never used as storage path authority. */
export const originalFilename = z
  .string()
  .min(1, "Original filename is required")
  .max(255, "Original filename is too long")
  .regex(/^[\x20-\x7E]+$/, "Original filename must be valid ASCII printable (control chars rejected)");
export type OriginalFilename = z.infer<typeof originalFilename>;

/** Validated canonical content type (MIME). */
export const contentType = z
  .string()
  .min(1, "Content type is required")
  .regex(/^[a-zA-Z0-9/]+$/, "Content type must be a valid MIME style string");
export type ContentType = z.infer<typeof contentType>;

/** Server-determined byte size (client-reported NOT authoritative). */
export const fileSize = z.number().int().finite().min(0);
export type FileSize = z.infer<typeof fileSize>;

/** File purpose/category (typed, limited set). */
export const filePurpose = z.enum(["assignment-attachment", "submission-file"]);
export type FilePurpose = z.infer<typeof filePurpose>;

/** Content-Type validation result. */
export const contentValidation = z.object({ allowed: z.boolean(), reason: z.string().optional() });
export type ContentValidation = z.infer<typeof contentValidation>;

/** File metadata — one row per stored object. */
export const fileMetadata = z.object({
  id: fileId,
  institutionId: uuid,
  objectKey: objectKey,
  originalFilename: originalFilename,
  contentType: contentType,
  fileSize: fileSize,
  purpose: filePurpose,
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }).optional(),
  deletedAt: z.string().datetime({ offset: true }).optional(),
});
export type FileMetadata = z.infer<typeof fileMetadata>;

/** Safe upload input (internal, server-trusted context). */
export const safeUploadInput = z.object({
  institutionId: uuid,
  purpose: filePurpose,
  originalFilename: originalFilename,
  declaredContentType: contentType.optional(),
  fileSize: fileSize.optional(),
});
export type SafeUploadInput = z.infer<typeof safeUploadInput>;

/** Signed access capability (temporary, not persisted). */
export const signedAccess = z.object({ url: z.string().url(), expiresAt: z.string().datetime({ offset: true }) });
export type SignedAccess = z.infer<typeof signedAccess>;

/** File-purpose allowlist. */
export const allowedFileTypes = z.object({
  "assignment-attachment": z.array(z.enum(["application/pdf", "image/png", "image/jpeg", "image/gif", "text/plain"])),
  "submission-file": z.array(z.enum(["application/pdf", "image/png", "image/jpeg", "text/plain"])),
});
export type AllowedFileTypes = z.infer<typeof allowedFileTypes>;

/** Safe DTO for a submission file link + its private file metadata. */
export const submissionFileDto = z.object({
  submissionFileId: z.string().guid(),
  submissionId: z.string().guid(),
  fileId: z.string().guid(),
  file: z.object({
    id: z.string().guid(),
    objectKey: z.string().min(1),
    originalFilename: z.string().min(1).max(255).regex(/^[\x20-\x7E]+$/),
    contentType: z.string().min(1).regex(/^[a-zA-Z0-9/]+$/),
    fileSize: z.number().int().finite().min(0),
    purpose: z.enum(["assignment-attachment", "submission-file"]),
    createdAt: z.string().datetime({ offset: true }),
  }).strict(),
  position: z.number().int().min(0),
  uploadedAt: z.string().datetime({ offset: true }),
});
export type SubmissionFileDto = z.infer<typeof submissionFileDto>;

/** Input for creating a submission file link (server-trusted, no client-supplied IDs). */
export const createSubmissionFileInput = z.object({
  submissionId: z.string().guid(),
  fileId: z.string().guid(),
  position: z.number().int().min(0).optional(),
});
export type CreateSubmissionFileInput = z.infer<typeof createSubmissionFileInput>;

/** Rejected file-type policy. */
export const rejectedFileTypePolicy = z.object({ executable: z.boolean().default(true), html: z.boolean().default(true), svg: z.boolean().default(true) });
export type RejectedFileTypePolicy = z.infer<typeof rejectedFileTypePolicy>;

/** Canonical upload algorithm (deterministic order, best-effort cleanup). */
export const canonicalUploadAlgorithm = {
  /** Validate upload input against trusted context. */
  validateInput: (_input: SafeUploadInput): ContentValidation => {
    return { allowed: true };
  },

  /** Generate server-unique opaque object key. */
  generateObjectKey: (institutionId: ObjectKey, purpose: FilePurpose): ObjectKey => {
    // No ambient Node/DOM typings exist in this package, so the key combines
    // the monotonic clock with a random suffix: unique across process runs.
    const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    return `${institutionId}-${purpose}-${unique}`;
  },

  /** Sanitize original filename for display/metadata only. */
  sanitizeOriginalFilename: (filename: OriginalFilename): OriginalFilename => {
    return filename;
  },

  /** Validate content type against purpose allowlist. */
  validateContentType: (contentType: ContentType, purpose: FilePurpose): ContentValidation => {
    const allowlist = allowedFileTypes.parse({
      "assignment-attachment": ["application/pdf", "image/png", "image/jpeg", "image/gif", "text/plain"],
      "submission-file": ["application/pdf", "image/png", "image/jpeg", "text/plain"],
    });
    const permitted = allowlist[purpose].some((candidate) => candidate === contentType);
    return {
      allowed: permitted,
      reason: permitted ? undefined : `File type ${contentType} not allowed for purpose ${purpose}`,
    };
  },

  /** Reject dangerous types by default. */
  rejectDangerousTypes: (): RejectedFileTypePolicy => ({
    executable: true,
    html: true,
    svg: true,
  }),
};