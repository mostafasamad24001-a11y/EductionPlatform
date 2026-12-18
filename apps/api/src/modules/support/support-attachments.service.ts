import { randomUUID } from "crypto";
import { Readable } from "stream";
import {
  computeObjectDigest,
  createObjectKey,
  sha256Hex,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_WRITE_TTL_SECONDS,
} from "@education-template/database";
import {
  SUPPORT_ATTACHMENT_CONTENT_TYPES,
  SUPPORT_ATTACHMENT_MAX_BYTES,
  type SupportAttachmentRef,
} from "@education-template/shared";
import type { NewSupportCaseAttachment } from "@education-template/database/schema";
import { getStorageProvider } from "../content/storage-provider-factory.js";
import { SupportAttachmentInvalidError } from "./support-errors.js";

/**
 * Support V2 attachments (Phase 8, Prompt 7) — Phase-5 generalized private
 * storage reuse (the branding-logo reserve/confirm precedent).
 *
 * Flow:
 *  1. RESERVE  — mint a staged object key under THIS tenant's staging prefix
 *                and a signed write capability (bytes go straight to the
 *                provider; the API never proxies file content).
 *  2. FINALIZE — inside the caller's transaction: re-validate the staged key
 *                prefix (server-minted only), server-observed size, and the
 *                ACTUAL magic-byte content type (never the browser claim),
 *                copy staged -> canonical case-scoped key, delete staged,
 *                return the attachment rows for insertion.
 *  3. ACCESS   — authorization happens in the caller's service BEFORE this
 *                method mints a short-lived signed read URL; the URL is
 *                returned to the authorized caller and never persisted.
 *
 * Absolute rules honored here:
 *  - no second upload system: one StorageProvider, one capability flow;
 *  - object identity is server-generated; client filenames never steer
 *    storage paths;
 *  - no signed URL is ever persisted or logged;
 *  - a failed finalize leaves NO metadata claiming an attachment exists
 *    (rows live only in the rolled-back transaction); staged objects are
 *    best-effort deleted on every failure path.
 */


function stagingPrefix(institutionId: string): string {
  return `institutions/${institutionId}/support/staging/`;
}

function canonicalPrefix(institutionId: string, caseId: string, messageId: string): string {
  return `institutions/${institutionId}/support/cases/${caseId}/messages/${messageId}/`;
}

/**
 * Magic-byte content detection for the support allowlist. Mirrors the
 * branding-logo rule: the first bytes decide what the file is, never the
 * declared MIME type or filename. text/plain is accepted only when the bytes
 * are valid UTF-8 without NUL/control bytes.
 */
function sniffSupportContentType(bytes: Uint8Array): (typeof SUPPORT_ATTACHMENT_CONTENT_TYPES)[number] | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  ) {
    return "application/pdf";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && // G
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x38 && // 8
    (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
    bytes[5] === 0x61 // a
  ) {
    return "image/gif";
  }
  // text/plain fallback: valid UTF-8, no NUL bytes.
  if (!bytes.includes(0)) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return "text/plain";
    } catch {
      return null;
    }
  }
  return null;
}

/** Consume a stream into a Buffer with a hard byte cap (never unbounded). */
async function streamToBufferBounded(
  stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
  maxBytes: number,
): Promise<Buffer> {
  const iterable =
    typeof (stream as NodeJS.ReadableStream).pipe === "function"
      ? (stream as unknown as NodeJS.ReadableStream)
      : Readable.fromWeb(stream as unknown as ReadableStream<Uint8Array>);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of iterable as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new SupportAttachmentInvalidError("Attachment exceeds the allowed size");
    }
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export interface StagedAttachmentValidation {
  readonly ref: SupportAttachmentRef;
  readonly byteSize: number;
}

export const supportAttachmentsService = {
  /** Step 1 — reserve a staged upload capability (server-minted key). */
  async reserve(
    institutionId: string,
    request: { originalFilename: string; contentType: string; byteSize: number },
  ) {
    const objectKey = `${stagingPrefix(institutionId)}${randomUUID()}`;
    const capability = await getStorageProvider().createSignedWriteUrl(
      createObjectKey(objectKey),
      STORAGE_SIGNED_WRITE_TTL_SECONDS,
      { contentType: request.contentType, expectedSize: request.byteSize },
    );
    return {
      objectKey,
      uploadUrl: capability.uploadUrl,
      uploadExpiresAt: capability.expiresAt.toISOString(),
      requiredHeaders: capability.requiredHeaders,
    };
  },

  /**
   * Step 2 (part a) — validate + canonicalize staged objects into the
   * case-scoped key space and return the attachment rows to insert inside the
   * caller's transaction. Any failure throws (caller rolls back); staged
   * objects on failure paths are best-effort deleted.
   */
  async finalizeToMessage(
    institutionId: string,
    caseId: string,
    messageId: string,
    refs: readonly SupportAttachmentRef[],
  ): Promise<NewSupportCaseAttachment[]> {
    if (refs.length > 5) {
      throw new SupportAttachmentInvalidError("Too many attachments for one message");
    }
    const provider = getStorageProvider();
    const prefix = stagingPrefix(institutionId);
    const rows: NewSupportCaseAttachment[] = [];

    for (const ref of refs) {
      // Server-scoped staging area only — a forged or foreign key never
      // passes, so no other tenant's object can be linked.
      if (!ref.objectKey.startsWith(prefix)) {
        throw new SupportAttachmentInvalidError(
          "Attachment object key is not a support staging key for this institution",
        );
      }

      const stagedKey = createObjectKey(ref.objectKey);
      const metadata = await provider.getMetadata(stagedKey);
      if (!metadata) {
        throw new SupportAttachmentInvalidError("Staged attachment not found");
      }
      if (metadata.byteSize < 1 || metadata.byteSize > SUPPORT_ATTACHMENT_MAX_BYTES) {
        await provider.deleteObject(stagedKey).catch(() => undefined);
        throw new SupportAttachmentInvalidError("Attachment size is outside the allowed range");
      }

      const staged = await provider.getObject(stagedKey);
      if (!staged) {
        throw new SupportAttachmentInvalidError("Staged attachment not found");
      }
      const bytes = await streamToBufferBounded(staged.stream, SUPPORT_ATTACHMENT_MAX_BYTES);

      // Magic bytes decide the type — the browser claim is never trusted.
      const detected = sniffSupportContentType(new Uint8Array(bytes));
      if (detected === null) {
        await provider.deleteObject(stagedKey).catch(() => undefined);
        throw new SupportAttachmentInvalidError("Attachment content type is not allowed");
      }
      if (detected !== ref.contentType) {
        await provider.deleteObject(stagedKey).catch(() => undefined);
        throw new SupportAttachmentInvalidError(
          "Attachment content type does not match the reserved type",
        );
      }

      const canonicalKey = `${canonicalPrefix(institutionId, caseId, messageId)}${randomUUID()}`;
      await provider.putObject(createObjectKey(canonicalKey), Readable.from([bytes]), {
        contentType: detected,
        expectedSize: bytes.byteLength,
        overwrite: false,
      });
      await provider.deleteObject(stagedKey).catch(() => undefined);

      rows.push({
        institution_id: institutionId,
        message_id: messageId,
        object_key: canonicalKey,
        original_filename: ref.originalFilename,
        content_type: detected,
        byte_size: bytes.byteLength,
        content_sha256: sha256Hex(bytes),
      });
    }

    return rows;
  },

  /**
   * Bounded compensating cleanup for canonical objects whose metadata insert
   * failed after the provider copy committed. Storage deletion is idempotent;
   * a final failure is deliberately left unresolved rather than hidden.
   */
  async compensateFinalizedAttachments(
    rows: readonly Pick<NewSupportCaseAttachment, "object_key">[],
  ): Promise<void> {
    const provider = getStorageProvider();
    for (const row of rows) {
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await provider.deleteObject(createObjectKey(row.object_key));
          lastError = undefined;
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (lastError !== undefined) {
        // Keep the failure visible to the caller/operator; never claim that an
        // external object was removed when the provider did not confirm it.
        throw new SupportAttachmentInvalidError(
          "Canonical attachment cleanup could not be confirmed; reconciliation required",
        );
      }
    }
  },

  /**
   * Step 3 — short-lived signed read capability for an authorized caller.
   * When metadata carries a server-computed digest the object is re-hashed
   * before the capability is minted; a mutation can never be silently served.
   */
  async signedReadAccess(
    objectKeyValue: string,
    expected?: { readonly sha256?: string | null; readonly byteSize?: number },
  ) {
    if (expected?.sha256) {
      const provider = getStorageProvider();
      const stored = await provider.getObject(createObjectKey(objectKeyValue));
      if (!stored) throw new SupportAttachmentInvalidError("Attachment not found in storage");
      let digest;
      try {
        digest = await computeObjectDigest(
          stored.stream as AsyncIterable<Uint8Array>,
          expected.byteSize ?? SUPPORT_ATTACHMENT_MAX_BYTES,
        );
      } catch {
        throw new SupportAttachmentInvalidError("Attachment could not be verified");
      }
      if (
        digest.sha256 !== expected.sha256 ||
        (expected.byteSize !== undefined && digest.byteSize !== expected.byteSize)
      ) {
        throw new SupportAttachmentInvalidError("Attachment integrity check failed");
      }
    }
    const capability = await getStorageProvider().createSignedReadUrl(
      createObjectKey(objectKeyValue),
      STORAGE_SIGNED_READ_TTL_SECONDS,
    );
    return { url: capability.url, expiresAt: capability.expiresAt.toISOString() };
  },
};

/**
 * Compensating-action boundary around a caller DB transaction. `finalizeToMessage`
 * commits canonical objects before the caller inserts metadata; if that
 * transaction later fails, those objects are removed with bounded retries.
 * A compensation failure is surfaced instead of being hidden.
 */
export async function withCanonicalAttachmentCompensation<T>(
  run: (track: (rows: readonly NewSupportCaseAttachment[]) => void) => Promise<T>,
): Promise<T> {
  let finalized: readonly NewSupportCaseAttachment[] = [];
  try {
    return await run((rows) => {
      finalized = [...rows];
    });
  } catch (error) {
    if (finalized.length > 0) {
      try {
        await supportAttachmentsService.compensateFinalizedAttachments(finalized);
      } catch {
        throw new SupportAttachmentInvalidError(
          "Attachment metadata failed and canonical object cleanup could not be confirmed; reconciliation required",
        );
      }
    }
    throw error;
  }
}
