/**
 * Content Storage Adapter - Provider-aware wrapper (Phase 1, Prompt 6).
 *
 * Delegates to the configured StorageProvider (local or supabase).
 * Maintains the same interface as the original content-storage.adapter.ts
 * for backward compatibility during transition.
 */

import { getStorageProvider } from "./storage-provider-factory.js";
import {
  createObjectKey,
  computeObjectDigest,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_WRITE_TTL_SECONDS,
  type ObjectDigest,
  type StatObjectResult,
} from "@education-template/database";

/** Backward-compatible signed upload result with string expiresAt. */
interface LegacySignedUploadResult {
  uploadUrl: string;
  expiresAt: string;
  requiredHeaders: Record<string, string>;
}

/** Backward-compatible signed download result with string expiresAt. */
interface LegacySignedDownloadResult {
  url: string;
  expiresAt: string;
}

/**
 * Unified content storage adapter that delegates to the configured provider.
 * Every database key is revalidated at this boundary before contacting storage.
 */
export const contentStorageAdapter = {
  createObjectKey(
    institutionId: string,
    subjectOfferingId: string,
    contentItemId: string,
    attachmentId: string,
    mimeType: string,
  ): string {
    const provider = getStorageProvider();
    const key = provider.createObjectKey({
      institutionId,
      subjectOfferingId,
      contentItemId,
      attachmentId,
      mimeType,
    });
    return key.value;
  },

  async createSignedUploadUrl(
    objectKey: string,
    mimeType: string,
    expectedSize: number,
  ): Promise<LegacySignedUploadResult> {
    const provider = getStorageProvider();
    const key = createObjectKey(objectKey);
    const result = await provider.createSignedWriteUrl(key, STORAGE_SIGNED_WRITE_TTL_SECONDS, {
      contentType: mimeType,
      expectedSize,
    });
    return {
      uploadUrl: result.uploadUrl,
      expiresAt: result.expiresAt.toISOString(),
      requiredHeaders: result.requiredHeaders,
    };
  },

  async createSignedDownloadUrl(objectKey: string): Promise<LegacySignedDownloadResult> {
    const provider = getStorageProvider();
    const key = createObjectKey(objectKey);
    const result = await provider.createSignedReadUrl(key, STORAGE_SIGNED_READ_TTL_SECONDS);
    return {
      url: result.url,
      expiresAt: result.expiresAt.toISOString(),
    };
  },

  async statObject(objectKey: string): Promise<StatObjectResult> {
    const provider = getStorageProvider();
    const key = createObjectKey(objectKey);
    const metadata = await provider.getMetadata(key);
    if (!metadata) return { exists: false };
    return {
      exists: true,
      byteSize: metadata.byteSize,
      // The local provider does not persist MIME metadata. Its generic
      // octet-stream value is not evidence of the uploaded object's type;
      // completion verifies the bounded file signature instead.
      ...(metadata.contentType === "application/octet-stream"
        ? {}
        : { contentType: metadata.contentType }),
    };
  },

  async readObjectPrefix(objectKey: string, maxBytes = 16): Promise<Uint8Array | null> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 4096) {
      throw new Error("Invalid object prefix length");
    }
    const object = await getStorageProvider().getObject(createObjectKey(objectKey));
    if (!object) return null;
    const reader = object.stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (total < maxBytes) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        const part = value.subarray(0, maxBytes - total);
        chunks.push(part);
        total += part.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    const prefix = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      prefix.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return prefix;
  },

  /**
   * Read the object once under a hard cap and return a durable integrity
   * digest plus a bounded signature prefix. Local providers report a generic
   * octet-stream type, so that value is intentionally omitted here.
   */
  async readObjectIntegrity(
    objectKey: string,
    maxBytes = 52428800,
  ): Promise<ObjectDigest & { contentType?: string } | null> {
    const provider = getStorageProvider();
    const stored = await provider.getObject(createObjectKey(objectKey));
    if (!stored) return null;
    const digest = await computeObjectDigest(
      stored.stream as AsyncIterable<Uint8Array>,
      maxBytes,
    );
    const contentType = stored.metadata.contentType;
    return {
      ...digest,
      ...(contentType && contentType !== "application/octet-stream" ? { contentType } : {}),
    };
  },

  async deleteObject(objectKey: string): Promise<void> {
    const provider = getStorageProvider();
    const key = createObjectKey(objectKey);
    await provider.deleteObject(key);
  },
};

// Re-export types for backward compatibility
export type { SignedUploadResult, SignedDownloadResult, StatObjectResult } from "@education-template/database";