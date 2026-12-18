/**
 * Local Storage Provider (Phase 1, Prompt 6).
 *
 * Private-by-default local filesystem storage with:
 * - Deterministic storage root (.local-storage/)
 * - Atomic writes via temp file + rename
 * - Path traversal protection
 * - Signed access via HMAC-SHA256 capabilities
 * - Streaming uploads/downloads
 * - No service-role secrets, no Supabase dependency
 */

import { createHash, createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, unlink, access, constants, stat, lstat, link } from "node:fs/promises";
import { join, resolve, relative, dirname, sep, parse } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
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
} from "./storage-provider.js";

/** Local provider configuration. */
export interface LocalStorageConfig {
  /** Root directory for all stored objects. Must be gitignored. */
  readonly root: string;
  /** HMAC secret for signing capabilities. Auto-generated if not provided. */
  readonly signingSecret: string;
  /** Default TTL for signed read capabilities (seconds). */
  readonly defaultReadTtlSeconds: number;
  /** Default TTL for signed write capabilities (seconds). */
  readonly defaultWriteTtlSeconds: number;
  /** Maximum allowed TTL (seconds). */
  readonly maxTtlSeconds: number;
  /** Minimum allowed TTL (seconds). */
  readonly minTtlSeconds: number;
}

/** Internal representation of a signed capability token. */
interface SignedCapability {
  readonly op: "read" | "write";
  readonly key: string;
  readonly exp: number;
  readonly ct?: string;
  readonly sz?: number;
}

/** Result of capability verification. */
interface CapabilityVerification {
  readonly valid: boolean;
  readonly capability?: SignedCapability;
  readonly error?: "expired" | "tampered" | "malformed";
}

/** MIME type to file extension mapping for canonical content object keys. */
export const MIME_TO_EXT: Record<string, string> = {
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

/** Get file extension for a MIME type. */
export function mimeToExtension(mimeType: string): string {
  return MIME_TO_EXT[mimeType] ?? "bin";
}

/**
 * LocalStorageProvider - private local filesystem storage.
 */
export class LocalStorageProvider implements StorageProvider {
  readonly type: StorageProviderType = "local";
  private readonly config: LocalStorageConfig;
  private readonly rootResolved: string;
  private readonly signingSecret: string;
  private shutdownPromise: Promise<void> | null = null;

  constructor(config: Partial<LocalStorageConfig> & { root: string }) {
    // An absent OR blank secret must fall through to a fresh random key:
    // HMAC with an empty key is forgeable by anyone.
    const configuredSecret =
      typeof config.signingSecret === "string" && config.signingSecret.trim().length > 0
        ? config.signingSecret
        : undefined;
    const signingSecret = configuredSecret ?? this.generateSigningSecret();
    this.config = {
      root: config.root,
      signingSecret,
      defaultReadTtlSeconds: config.defaultReadTtlSeconds ?? 60 * 15, // 15 min
      defaultWriteTtlSeconds: config.defaultWriteTtlSeconds ?? 60 * 60 * 2, // 2 hours
      maxTtlSeconds: config.maxTtlSeconds ?? 60 * 60 * 24, // 24 hours
      minTtlSeconds: config.minTtlSeconds ?? 60, // 1 minute
    };
    this.signingSecret = signingSecret;
    this.rootResolved = resolve(this.config.root);
    if (this.rootResolved === parse(this.rootResolved).root) {
      throw new Error("STORAGE_LOCAL_ROOT cannot be a filesystem root.");
    }
    // Not awaited: a failure is surfaced by the first operation that needs the
    // directory, instead of becoming an unhandled rejection at construction.
    void this.ensureRootDirectory().catch(() => {});
  }

  private generateSigningSecret(): string {
    return randomBytes(32).toString("hex");
  }

  private async ensureRootDirectory(): Promise<void> {
    await mkdir(this.rootResolved, { recursive: true, mode: 0o700 });
    const rootStat = await lstat(this.rootResolved);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
      throw StorageError.invalidObjectKey("", "storage root must be a real directory");
    }
  }

  /**
   * Resolve an ObjectKey to an absolute filesystem path, with traversal protection.
   * The resolved path is guaranteed to be within the storage root.
   */
  private resolveKey(key: ObjectKey): string {
    const keyStr = createObjectKey(objectKeyToString(key)).value;
    // The ObjectKey constructor already validates, but defense in depth:
    const requestedPath = join(this.rootResolved, ...keyStr.split("/"));
    const resolvedRequested = resolve(requestedPath);
    // Ensure the resolved path is within the storage root
    const relativePath = relative(this.rootResolved, resolvedRequested);
    if (relativePath === "" || relativePath === ".." || relativePath.startsWith(`..${sep}`)) {
      throw StorageError.invalidObjectKey(keyStr, "path escapes storage root");
    }
    return resolvedRequested;
  }

  /** Reject symlinks in any existing path component below the configured root. */
  private async assertNoSymlinkComponents(filePath: string, key: ObjectKey): Promise<void> {
    const keyStr = objectKeyToString(key);
    const relativePath = relative(this.rootResolved, filePath);
    const segments = relativePath.split(sep).filter(Boolean);
    let current = this.rootResolved;
    const paths = [current];
    for (const segment of segments) {
      current = join(current, segment);
      paths.push(current);
    }

    for (let index = 0; index < paths.length; index++) {
      try {
        const component = await lstat(paths[index]!);
        if (component.isSymbolicLink()) {
          throw StorageError.invalidObjectKey(keyStr, "symbolic links are not allowed");
        }
        if (index < paths.length - 1 && !component.isDirectory()) {
          throw StorageError.invalidObjectKey(keyStr, "parent path is not a directory");
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
    }
  }

  /** Ensure the parent directory of a path exists. */
  private async ensureParentDir(filePath: string): Promise<void> {
    const dir = dirname(filePath);
    await mkdir(dir, { recursive: true, mode: 0o700 });
  }

  /** Compute SHA-256 of a stream for ETag. */
  private async computeSha256(stream: NodeJS.ReadableStream): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = createHash("sha256");
      stream.on("data", (chunk) => hash.update(chunk));
      stream.on("end", () => resolve(hash.digest("hex")));
      stream.on("error", reject);
    });
  }

  /** Create object key from components - matches existing content adapter convention. */
  createObjectKey(parts: {
    readonly institutionId: string;
    readonly subjectOfferingId: string;
    readonly contentItemId: string;
    readonly attachmentId: string;
    readonly mimeType: string;
  }): ObjectKey {
    // MIME to extension mapping for the canonical content object-key contract.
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

  /** Store an object from a stream with atomic write semantics. */
  async putObject(
    key: ObjectKey,
    stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
    options?: {
      readonly contentType?: string;
      readonly expectedSize?: number;
      readonly overwrite?: boolean;
    },
  ): Promise<ObjectMetadata> {
    const filePath = this.resolveKey(key);
    await this.ensureRootDirectory();
    await this.assertNoSymlinkComponents(filePath, key);
    const overwrite = options?.overwrite ?? false;

    // Check existence if not overwriting
    if (!overwrite) {
      try {
        await access(filePath, constants.F_OK);
        throw StorageError.objectAlreadyExists(objectKeyToString(key));
      } catch (error) {
        if (error instanceof StorageError) throw error;
        // ENOENT is expected if file doesn't exist
      }
    }

    await this.ensureParentDir(filePath);
    await this.assertNoSymlinkComponents(filePath, key);
    const tempPath = `${filePath}.tmp.${randomBytes(8).toString("hex")}`;

    try {
      const writeStream = createWriteStream(tempPath, { flags: "wx", mode: 0o600 });
      let written = 0;
      const sizeGuard = new Transform({
        transform(chunk: Buffer | Uint8Array, _encoding, callback) {
          written += chunk.length;
          if (options?.expectedSize !== undefined && written > options.expectedSize) {
            callback(StorageError.uploadSizeMismatch(options.expectedSize, written));
            return;
          }
          callback(null, chunk);
        },
      });
      const nodeStream = typeof (stream as NodeJS.ReadableStream).pipe === "function"
        ? stream as NodeJS.ReadableStream
        : Readable.fromWeb(stream as ReadableStream<Uint8Array>);
      await pipeline(nodeStream, sizeGuard, writeStream);

      if (options?.expectedSize !== undefined && written !== options.expectedSize) {
        throw StorageError.uploadSizeMismatch(options.expectedSize, written);
      }

      if (overwrite) {
        await rename(tempPath, filePath);
      } else {
        // link() is an atomic no-clobber install on the same filesystem. A
        // check followed by rename() is racy: a replayed write capability
        // could replace a previously accepted object.
        try {
          await link(tempPath, filePath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "EEXIST") {
            throw StorageError.objectAlreadyExists(objectKeyToString(key));
          }
          throw error;
        }
        await unlink(tempPath);
      }

      // Get metadata
      const fileStat = await stat(filePath);
      const contentType = options?.contentType ?? "application/octet-stream";
      const etag = await this.computeEtag(filePath);

      return {
        key,
        byteSize: fileStat.size,
        contentType,
        lastModified: fileStat.mtime,
        etag,
      };
    } catch (error) {
      // Cleanup temp file on any error
      await unlink(tempPath).catch(() => {});
      throw error;
    }
  }

  /** Compute ETag (SHA-256) for a file. */
  private async computeEtag(filePath: string): Promise<string> {
    const stream = createReadStream(filePath);
    return this.computeSha256(stream);
  }

  /** Retrieve an object as a stream. */
  async getObject(key: ObjectKey): Promise<{ stream: ReadableStream<Uint8Array>; metadata: ObjectMetadata } | null> {
    const filePath = this.resolveKey(key);
    await this.assertNoSymlinkComponents(filePath, key);

    try {
      await access(filePath, constants.F_OK);
    } catch {
      return null;
    }

    const fileStat = await stat(filePath);
    const etag = await this.computeEtag(filePath);
    const metadata: ObjectMetadata = {
      key,
      byteSize: fileStat.size,
      contentType: "application/octet-stream", // We don't store content-type separately
      lastModified: fileStat.mtime,
      etag,
    };

    const nodeStream = createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return { stream: webStream, metadata };
  }

  /** Check if object exists. */
  async objectExists(key: ObjectKey): Promise<boolean> {
    const filePath = this.resolveKey(key);
    await this.assertNoSymlinkComponents(filePath, key);
    try {
      await access(filePath, constants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  /** Get metadata without reading content. */
  async getMetadata(key: ObjectKey): Promise<ObjectMetadata | null> {
    const filePath = this.resolveKey(key);
    await this.assertNoSymlinkComponents(filePath, key);
    try {
      const fileStat = await stat(filePath);
      const etag = await this.computeEtag(filePath);
      return {
        key,
        byteSize: fileStat.size,
        contentType: "application/octet-stream",
        lastModified: fileStat.mtime,
        etag,
      };
    } catch {
      return null;
    }
  }

  /** Delete an object (idempotent). */
  async deleteObject(key: ObjectKey): Promise<void> {
    const filePath = this.resolveKey(key);
    await this.assertNoSymlinkComponents(filePath, key);
    try {
      await unlink(filePath);
    } catch (error: unknown) {
      // ENOENT is success for idempotent delete
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code !== "ENOENT") {
        throw StorageError.storageUnavailable(`Delete failed: ${nodeError.message}`);
      }
    }
  }

  /** Create a signed read capability (HMAC token). */
  async createSignedReadUrl(key: ObjectKey, ttlSeconds: number): Promise<SignedDownloadResult> {
    this.validateTtl(ttlSeconds);
    const safeKey = createObjectKey(objectKeyToString(key));
    const capability = this.signCapability({ op: "read", key: objectKeyToString(safeKey), exp: Date.now() + ttlSeconds * 1000 });
    const url = `/api/v1/dev-storage/read/${capability}`;
    return { url, expiresAt: new Date(Date.now() + ttlSeconds * 1000) };
  }

  /** Create a signed write capability (HMAC token). */
  async createSignedWriteUrl(
    key: ObjectKey,
    ttlSeconds: number,
    options?: { readonly contentType?: string; readonly expectedSize?: number },
  ): Promise<SignedUploadResult> {
    this.validateTtl(ttlSeconds);
    const safeKey = createObjectKey(objectKeyToString(key));
    if (
      options?.expectedSize !== undefined &&
      (!Number.isSafeInteger(options.expectedSize) || options.expectedSize < 1)
    ) {
      throw StorageError.operationNotAllowed("Expected upload size must be a positive safe integer");
    }
    const capabilityData: SignedCapability = {
      op: "write",
      key: objectKeyToString(safeKey),
      exp: Date.now() + ttlSeconds * 1000,
      ct: options?.contentType,
      sz: options?.expectedSize,
    };
    const capability = this.signCapability(capabilityData);
    const url = `/api/v1/dev-storage/write/${capability}`;
    return {
      uploadUrl: url,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      requiredHeaders: {
        "Content-Type": options?.contentType ?? "application/octet-stream",
        "x-upsert": "false",
      },
    };
  }

  /** Validate a signed read capability. */
  async validateSignedReadCapability(capability: string): Promise<ObjectKey | null> {
    const result = this.verifyCapability(capability);
    if (!result.valid || !result.capability || result.capability.op !== "read") {
      return null;
    }
    return createObjectKey(result.capability.key);
  }

  /** Validate a signed write capability. */
  async validateSignedWriteCapability(capability: string): Promise<ObjectKey | null> {
    const result = this.verifyCapability(capability);
    if (!result.valid || !result.capability || result.capability.op !== "write") {
      return null;
    }
    return createObjectKey(result.capability.key);
  }

  /** Validate TTL bounds. */
  private validateTtl(ttlSeconds: number): void {
    if (ttlSeconds < this.config.minTtlSeconds || ttlSeconds > this.config.maxTtlSeconds) {
      throw StorageError.operationNotAllowed(
        `TTL must be between ${this.config.minTtlSeconds} and ${this.config.maxTtlSeconds} seconds`,
      );
    }
  }

  /** Sign a capability payload with HMAC-SHA256. */
  private signCapability(payload: SignedCapability): string {
    const data = JSON.stringify(payload);
    const encoded = Buffer.from(data).toString("base64url");
    // The signature covers the exact base64url segment that is transmitted —
    // the same string `verifyCapability` re-hashes — so issuance and
    // verification can never disagree on the signed input.
    const signature = createHmac("sha256", this.signingSecret)
      .update(encoded)
      .digest("base64url");
    return `${encoded}.${signature}`;
  }

  /**
   * Verify a capability token. Public for route handlers.
   *
   * Order matters: the signature is checked against the transmitted segment
   * *before* the payload is parsed or compared, and equal-length comparison is
   * enforced first so a truncated or padded signature is rejected as tampered
   * instead of throwing out of `timingSafeEqual`.
   */
  verifyCapability(token: string): CapabilityVerification {
    const parts = token.split(".");
    if (parts.length !== 2) {
      return { valid: false, error: "malformed" };
    }
    const encoded = parts[0]!;
    const signature = parts[1]!;
    const data = Buffer.from(encoded, "base64url").toString("utf8");

    const expectedSig = createHmac("sha256", this.signingSecret)
      .update(encoded)
      .digest("base64url");
    const provided = Buffer.from(signature, "utf8");
    const expected = Buffer.from(expectedSig, "utf8");
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return { valid: false, error: "tampered" };
    }

    let payload: SignedCapability;
    try {
      payload = JSON.parse(data);
    } catch {
      return { valid: false, error: "malformed" };
    }
    if (
      typeof payload !== "object" ||
      payload === null ||
      (payload.op !== "read" && payload.op !== "write") ||
      typeof payload.key !== "string" ||
      !Number.isSafeInteger(payload.exp) ||
      (payload.ct !== undefined && typeof payload.ct !== "string") ||
      (payload.sz !== undefined && (!Number.isSafeInteger(payload.sz) || payload.sz < 1))
    ) {
      return { valid: false, error: "malformed" };
    }
    try {
      createObjectKey(payload.key);
    } catch {
      return { valid: false, error: "malformed" };
    }
    // Check expiry
    if (payload.exp <= Date.now()) {
      return { valid: false, error: "expired" };
    }
    return { valid: true, capability: payload };
  }

  /** Graceful shutdown. */
  async shutdown(): Promise<void> {
    // No persistent connections to close for local provider
    this.shutdownPromise = Promise.resolve();
    return this.shutdownPromise;
  }
}

/**
 * Create a LocalStorageProvider with configuration from environment.
 * Reads STORAGE_LOCAL_ROOT and STORAGE_LOCAL_SIGNING_SECRET from env.
 */
export function createLocalStorageProvider(env: NodeJS.ProcessEnv = process.env): LocalStorageProvider {
  const root = env["STORAGE_LOCAL_ROOT"] ?? join(process.cwd(), ".local-storage");
  const configured = env["STORAGE_LOCAL_SIGNING_SECRET"];
  const signingSecret =
    configured !== undefined && configured.trim().length > 0 ? configured : undefined;
  return new LocalStorageProvider({ root, signingSecret });
}