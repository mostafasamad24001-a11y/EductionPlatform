/**
 * Supabase Storage Provider (Phase 1, Prompt 6).
 *
 * Wraps the existing Supabase REST API adapter behind the StorageProvider interface.
 * Implements private Supabase object storage behind the provider contract.
 */

import {
  type StorageProvider,
  type StorageProviderType,
  type ObjectKey,
  type ObjectMetadata,
  type SignedUploadResult,
  type SignedDownloadResult,
  StorageError,
  objectKeyToString,
  createObjectKey,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_INTERNAL_UPLOAD_TTL_SECONDS,
  STORAGE_SIGNED_URL_MAX_TTL_SECONDS,
} from "./storage-provider.js";

const MAX_BUFFERED_PROVIDER_UPLOAD_BYTES = 10 * 1024 * 1024;
const PROVIDER_REQUEST_TIMEOUT_MS = 30_000;

/** Supabase provider configuration. */
export interface SupabaseStorageConfig {
  readonly supabaseUrl: string;
  readonly serviceRoleKey: string;
  readonly bucket: string;
}

/** Internal types matching the existing adapter. */
interface SupabaseStatResult {
  exists: boolean;
  byteSize?: number;
  contentType?: string;
}

/**
 * SupabaseStorageProvider - uses Supabase Storage REST API.
 */
export class SupabaseStorageProvider implements StorageProvider {
  readonly type: StorageProviderType = "supabase";
  private readonly config: SupabaseStorageConfig;

  constructor(config: SupabaseStorageConfig) {
    let url: URL;
    try {
      url = new URL(config.supabaseUrl);
    } catch {
      throw new Error("SUPABASE_URL must be a valid URL");
    }
    if (
      (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      (url.pathname !== "" && url.pathname !== "/")
    ) {
      throw new Error("SUPABASE_URL must be a secure project origin");
    }
    if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(config.bucket)) {
      throw new Error("SUPABASE_STORAGE_BUCKET must be a valid bucket name");
    }
    if (config.serviceRoleKey.trim() === "") {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is required");
    }
    this.config = {
      ...config,
      supabaseUrl: url.origin,
    };
  }

  private buildHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.serviceRoleKey}`,
      apikey: this.config.serviceRoleKey,
    };
  }

  private async request(url: string | URL, init?: RequestInit): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(PROVIDER_REQUEST_TIMEOUT_MS),
      });
    } catch {
      // Do not let a fetch exception echo a signed capability URL or provider
      // endpoint into API logs or client-facing errors.
      throw StorageError.storageUnavailable("Supabase storage request failed");
    }
  }

  createObjectKey(parts: {
    readonly institutionId: string;
    readonly subjectOfferingId: string;
    readonly contentItemId: string;
    readonly attachmentId: string;
    readonly mimeType: string;
  }): ObjectKey {
    const mimeToExt: Record<string, string> = {
      "application/pdf": "pdf",
      "application/msword": "doc",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/vnd.ms-powerpoint": "ppt",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
      "application/vnd.ms-excel": "xls",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/gif": "gif",
      "audio/mpeg": "mp3",
      "audio/wav": "wav",
    };
    const ext = mimeToExt[parts.mimeType] ?? "bin";
    const key = `content/${parts.institutionId}/${parts.subjectOfferingId}/${parts.contentItemId}/${parts.attachmentId}.${ext}`;
    return createObjectKey(key);
  }

  private validatedKey(key: ObjectKey): ObjectKey {
    return createObjectKey(objectKeyToString(key));
  }

  private objectUrl(operation: string, key: ObjectKey): URL {
    const path = this.validatedKey(key).value
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    return new URL(
      `/storage/v1/object/${operation ? `${operation}/` : ""}${encodeURIComponent(this.config.bucket)}/${path}`,
      this.config.supabaseUrl,
    );
  }

  private capabilityUrl(raw: string): string {
    let candidate: URL;
    try {
      candidate = new URL(raw, this.config.supabaseUrl);
    } catch {
      throw StorageError.storageUnavailable("Storage returned an invalid capability URL");
    }
    const configured = new URL(this.config.supabaseUrl);
    if (
      candidate.origin !== configured.origin ||
      candidate.username !== "" ||
      candidate.password !== "" ||
      candidate.protocol !== configured.protocol
    ) {
      throw StorageError.storageUnavailable("Storage returned an untrusted capability URL");
    }
    return candidate.toString();
  }

  private assertTtl(ttlSeconds: number): void {
    if (
      !Number.isSafeInteger(ttlSeconds) ||
      ttlSeconds < 1 ||
      ttlSeconds > STORAGE_SIGNED_URL_MAX_TTL_SECONDS
    ) {
      throw StorageError.storageUnavailable("Signed URL lifetime is outside the allowed range");
    }
  }

  async putObject(
    key: ObjectKey,
    stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
    options?: {
      readonly contentType?: string;
      readonly expectedSize?: number;
      readonly overwrite?: boolean;
    },
  ): Promise<ObjectMetadata> {
    const safeKey = this.validatedKey(key);
    const keyStr = objectKeyToString(safeKey);
    if (
      options?.expectedSize !== undefined &&
      (!Number.isSafeInteger(options.expectedSize) ||
        options.expectedSize < 1 ||
        options.expectedSize > MAX_BUFFERED_PROVIDER_UPLOAD_BYTES)
    ) {
      throw StorageError.storageUnavailable("Server-side object copy exceeds the bounded upload limit");
    }
    const buffer = await this.readBoundedStream(stream, options?.expectedSize);
    const uploadResult = await this.createSignedWriteUrl(safeKey, STORAGE_SIGNED_INTERNAL_UPLOAD_TTL_SECONDS, {
      contentType: options?.contentType,
      expectedSize: buffer.byteLength,
    });

    await this.uploadToSignedUrl(uploadResult.uploadUrl, buffer, {
      contentType: uploadResult.requiredHeaders["Content-Type"] ?? "application/octet-stream",
    });

    const stat = await this.statObject(keyStr);
    if (!stat.exists) {
      throw StorageError.storageUnavailable("Object not found after upload");
    }
    if (stat.byteSize !== undefined && stat.byteSize !== buffer.byteLength) {
      throw StorageError.uploadSizeMismatch(buffer.byteLength, stat.byteSize);
    }
    if (options?.contentType && stat.contentType && stat.contentType !== options.contentType) {
      throw StorageError.uploadTypeMismatch(options.contentType, stat.contentType);
    }

    return {
      key: safeKey,
      byteSize: stat.byteSize ?? buffer.byteLength,
      contentType: stat.contentType ?? options?.contentType ?? "application/octet-stream",
      lastModified: new Date(), // Supabase doesn't return lastModified in stat
      etag: undefined, // Would need HEAD request to get ETag
    };
  }

  private async readBoundedStream(
    stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
    expectedSize?: number,
  ): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of stream as AsyncIterable<Buffer | Uint8Array | string>) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.byteLength;
      if (total > MAX_BUFFERED_PROVIDER_UPLOAD_BYTES) {
        throw StorageError.storageUnavailable("Server-side object copy exceeds the bounded upload limit");
      }
      if (expectedSize !== undefined && total > expectedSize) {
        throw StorageError.uploadSizeMismatch(expectedSize, total);
      }
      chunks.push(buffer);
    }
    if (expectedSize !== undefined && total !== expectedSize) {
      throw StorageError.uploadSizeMismatch(expectedSize, total);
    }
    return Buffer.concat(chunks, total);
  }

  private async uploadToSignedUrl(
    url: string,
    buffer: Buffer,
    options: { contentType: string },
  ): Promise<void> {
    const response = await this.request(this.capabilityUrl(url), {
      method: "POST",
      headers: {
        "Content-Type": options.contentType,
        "x-upsert": "false",
        "Content-Length": buffer.length.toString(),
      },
      body: buffer,
    });

    if (!response.ok) {
      throw StorageError.storageUnavailable(`Supabase upload failed: ${response.status}`);
    }
  }

  async getObject(key: ObjectKey): Promise<{ stream: ReadableStream<Uint8Array>; metadata: ObjectMetadata } | null> {
    const safeKey = this.validatedKey(key);
    const stat = await this.statObject(objectKeyToString(safeKey));
    if (!stat.exists) return null;

    const download = await this.createSignedReadUrl(safeKey, STORAGE_SIGNED_READ_TTL_SECONDS);
    const response = await this.request(download.url);
    if (!response.ok) {
      throw StorageError.storageUnavailable(`Supabase download failed: ${response.status}`);
    }

    const metadata: ObjectMetadata = {
      key: safeKey,
      byteSize: stat.byteSize ?? 0,
      contentType: stat.contentType ?? "application/octet-stream",
      lastModified: new Date(),
      etag: undefined,
    };

    return {
      stream: response.body as ReadableStream<Uint8Array>,
      metadata,
    };
  }

  async objectExists(key: ObjectKey): Promise<boolean> {
    const stat = await this.statObject(objectKeyToString(this.validatedKey(key)));
    return stat.exists;
  }

  async getMetadata(key: ObjectKey): Promise<ObjectMetadata | null> {
    const safeKey = this.validatedKey(key);
    const stat = await this.statObject(objectKeyToString(safeKey));
    if (!stat.exists) return null;
    return {
      key: safeKey,
      byteSize: stat.byteSize ?? 0,
      contentType: stat.contentType ?? "application/octet-stream",
      lastModified: new Date(),
      etag: undefined,
    };
  }

  async deleteObject(key: ObjectKey): Promise<void> {
    const url = this.objectUrl("", key);
    const response = await this.request(url.toString(), {
      method: "DELETE",
      headers: this.buildHeaders(),
    });
    if (!response.ok && response.status !== 404) {
      throw StorageError.storageUnavailable(`Supabase delete failed: ${response.status}`);
    }
  }

  async createSignedReadUrl(key: ObjectKey, ttlSeconds: number): Promise<SignedDownloadResult> {
    this.assertTtl(ttlSeconds);
    const safeKey = this.validatedKey(key);
    const url = this.objectUrl("sign", safeKey);
    const response = await this.request(url.toString(), {
      method: "POST",
      headers: {
        ...this.buildHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: ttlSeconds }),
    });
    if (!response.ok) {
      throw StorageError.storageUnavailable(`Supabase sign failed: ${response.status}`);
    }
    const data = await response.json() as { signedUrl?: string; signedURL?: string; url?: string };
    const signedUrl = data.signedUrl ?? data.signedURL ?? data.url;
    if (!signedUrl) {
      throw StorageError.storageUnavailable("Supabase sign returned no URL");
    }
    return {
      url: this.capabilityUrl(signedUrl),
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
    };
  }

  async createSignedWriteUrl(
    key: ObjectKey,
    ttlSeconds: number,
    options?: { readonly contentType?: string; readonly expectedSize?: number },
  ): Promise<SignedUploadResult> {
    this.assertTtl(ttlSeconds);
    const safeKey = this.validatedKey(key);
    const url = this.objectUrl("upload/sign", safeKey);
    const response = await this.request(url.toString(), {
      method: "POST",
      headers: {
        ...this.buildHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: ttlSeconds, upsert: false }),
    });
    if (!response.ok) {
      throw StorageError.storageUnavailable(`Supabase sign failed: ${response.status}`);
    }
    const data = await response.json() as { url?: string; signedUrl?: string; signedURL?: string };
    const uploadUrl = data.url ?? data.signedUrl ?? data.signedURL;
    if (!uploadUrl) {
      throw StorageError.storageUnavailable("Supabase sign returned no URL");
    }
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    return {
      uploadUrl: this.capabilityUrl(uploadUrl),
      expiresAt,
      requiredHeaders: {
        "Content-Type": options?.contentType ?? "application/octet-stream",
        "x-upsert": "false",
      },
    };
  }

  // Supabase signed capabilities are opaque URLs; validation requires network call
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async validateSignedReadCapability(_capability: string): Promise<ObjectKey | null> {
    // Supabase signed URLs are opaque - we can't validate them locally without calling Supabase
    // This is a limitation; in practice, the capability IS the signed URL
    // We return null to indicate we can't validate without network call
    return null;
  }

  // Supabase signed capabilities are opaque URLs; validation requires network call
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async validateSignedWriteCapability(_capability: string): Promise<ObjectKey | null> {
    // Same as read - Supabase signed URLs are opaque
    return null;
  }

  async shutdown(): Promise<void> {
    // No persistent connections
  }

  /** Internal helper to stat an object via Supabase API. */
  private async statObject(key: string): Promise<SupabaseStatResult> {
    const safeKey = createObjectKey(key);
    const path = safeKey.value.split("/").map((segment) => encodeURIComponent(segment)).join("/");
    const url = new URL(
      `/storage/v1/object/info/${encodeURIComponent(this.config.bucket)}/${path}`,
      this.config.supabaseUrl,
    );
    const response = await this.request(url.toString(), {
      method: "GET",
      headers: this.buildHeaders(),
    });
    if (response.status === 404) return { exists: false };
    if (!response.ok) {
      throw StorageError.storageUnavailable(`Supabase stat failed: ${response.status}`);
    }
    const data = await response.json() as { size?: number; metadata?: { mimetype?: string } };
    const byteSize = Number(data.size);
    return {
      exists: true,
      byteSize: Number.isSafeInteger(byteSize) && byteSize >= 0 ? byteSize : undefined,
      contentType: data.metadata?.mimetype,
    };
  }
}

/**
 * Create a SupabaseStorageProvider from environment variables.
 * Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_STORAGE_BUCKET.
 */
export function createSupabaseStorageProvider(env: NodeJS.ProcessEnv = process.env): SupabaseStorageProvider {
  const supabaseUrl = env["SUPABASE_URL"];
  const serviceRoleKey = env["SUPABASE_SERVICE_ROLE_KEY"];
  const bucket = env["SUPABASE_STORAGE_BUCKET"] ?? "content";

  if (!supabaseUrl || supabaseUrl.trim() === "") {
    throw new Error("SUPABASE_URL is required for SupabaseStorageProvider");
  }
  if (!serviceRoleKey || serviceRoleKey.trim() === "") {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for SupabaseStorageProvider");
  }

  return new SupabaseStorageProvider({ supabaseUrl, serviceRoleKey, bucket });
}