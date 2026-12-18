/**
 * Storage Provider Abstraction (Phase 1, Prompt 6).
 *
 * One canonical interface for all application file storage operations.
 * Provider selection is configured via STORAGE_PROVIDER env var.
 *
 * TRUST BOUNDARY: this abstraction is the ONLY way application code
 * interacts with file storage. Domain code never sees provider details.
 */

export type StorageProviderType = "local" | "supabase";

/** Capability lifetimes shared by upload, download, and server-side copy flows. */
export const STORAGE_SIGNED_READ_TTL_SECONDS = 15 * 60;
export const STORAGE_SIGNED_WRITE_TTL_SECONDS = 30 * 60;
export const STORAGE_SIGNED_INTERNAL_UPLOAD_TTL_SECONDS = 5 * 60;
export const STORAGE_SIGNED_URL_MAX_TTL_SECONDS = STORAGE_SIGNED_WRITE_TTL_SECONDS;

/** Operation for signed access capabilities. */
export type StorageOperation = "read" | "write";

/** Normalized object key - POSIX-style, no traversal, no absolute paths. */
export interface ObjectKey {
  readonly value: string;
}

/** Provider-neutral metadata returned from storage operations. */
export interface ObjectMetadata {
  readonly key: ObjectKey;
  readonly byteSize: number;
  readonly contentType: string;
  readonly lastModified: Date;
  readonly etag?: string;
}

/** Result of a signed upload capability issuance. */
export interface SignedUploadResult {
  readonly uploadUrl: string;
  readonly expiresAt: Date;
  readonly requiredHeaders: Readonly<Record<string, string>>;
}

/** Result of a signed download capability issuance. */
export interface SignedDownloadResult {
  readonly url: string;
  readonly expiresAt: Date;
}

/** Result of a stat object operation. */
export interface StatObjectResult {
  readonly exists: boolean;
  readonly byteSize?: number;
  readonly contentType?: string;
}

/** Provider-neutral error codes for storage operations. */
export const StorageErrorCode = {
  OBJECT_NOT_FOUND: "OBJECT_NOT_FOUND",
  OBJECT_ALREADY_EXISTS: "OBJECT_ALREADY_EXISTS",
  INVALID_OBJECT_KEY: "INVALID_OBJECT_KEY",
  STORAGE_UNAVAILABLE: "STORAGE_UNAVAILABLE",
  SIGNED_ACCESS_EXPIRED: "SIGNED_ACCESS_EXPIRED",
  SIGNED_ACCESS_INVALID: "SIGNED_ACCESS_INVALID",
  SIGNED_ACCESS_TAMPERED: "SIGNED_ACCESS_TAMPERED",
  OPERATION_NOT_ALLOWED: "OPERATION_NOT_ALLOWED",
  UPLOAD_SIZE_MISMATCH: "UPLOAD_SIZE_MISMATCH",
  UPLOAD_TYPE_MISMATCH: "UPLOAD_TYPE_MISMATCH",
} as const;

export type StorageErrorCode = typeof StorageErrorCode[keyof typeof StorageErrorCode];

export class StorageError extends Error {
  readonly code: StorageErrorCode;
  readonly statusCode: number;

  constructor(code: StorageErrorCode, message: string, statusCode: number = 500) {
    super(message);
    this.name = "StorageError";
    this.code = code;
    this.statusCode = statusCode;
  }

  static objectNotFound(key: string): StorageError {
    void key;
    return new StorageError(StorageErrorCode.OBJECT_NOT_FOUND, "Object not found", 404);
  }

  static objectAlreadyExists(key: string): StorageError {
    void key;
    return new StorageError(StorageErrorCode.OBJECT_ALREADY_EXISTS, "Object already exists", 409);
  }

  static invalidObjectKey(key: string, reason?: string): StorageError {
    void key;
    return new StorageError(
      StorageErrorCode.INVALID_OBJECT_KEY,
      `Invalid object key${reason ? ` (${reason})` : ""}`,
      400,
    );
  }

  static storageUnavailable(reason: string): StorageError {
    return new StorageError(StorageErrorCode.STORAGE_UNAVAILABLE, `Storage unavailable: ${reason}`, 503);
  }

  static signedAccessExpired(): StorageError {
    return new StorageError(StorageErrorCode.SIGNED_ACCESS_EXPIRED, "Signed access has expired", 410);
  }

  static signedAccessInvalid(): StorageError {
    return new StorageError(StorageErrorCode.SIGNED_ACCESS_INVALID, "Invalid signed access capability", 401);
  }

  static signedAccessTampered(): StorageError {
    return new StorageError(StorageErrorCode.SIGNED_ACCESS_TAMPERED, "Signed access capability has been tampered with", 401);
  }

  static operationNotAllowed(reason: string): StorageError {
    return new StorageError(StorageErrorCode.OPERATION_NOT_ALLOWED, `Operation not allowed: ${reason}`, 403);
  }

  static uploadSizeMismatch(expected: number, actual: number): StorageError {
    return new StorageError(
      StorageErrorCode.UPLOAD_SIZE_MISMATCH,
      `Upload size mismatch: expected ${expected}, got ${actual}`,
      400,
    );
  }

  static uploadTypeMismatch(expected: string, actual: string): StorageError {
    return new StorageError(
      StorageErrorCode.UPLOAD_TYPE_MISMATCH,
      `Upload type mismatch: expected ${expected}, got ${actual}`,
      400,
    );
  }
}

/**
 * Core storage provider interface.
 * All implementations must provide these operations.
 */
export interface StorageProvider {
  /** Provider identifier for logging/debugging. */
  readonly type: StorageProviderType;

  /**
   * Create a canonical object key for the given components.
   * The key is provider-neutral and safe for cross-provider use.
   */
  createObjectKey(parts: {
    readonly institutionId: string;
    readonly subjectOfferingId: string;
    readonly contentItemId: string;
    readonly attachmentId: string;
    readonly mimeType: string;
  }): ObjectKey;

  /**
   * Store an object from a readable stream.
   * Returns metadata on success.
   * Fails with OBJECT_ALREADY_EXISTS if key exists and overwrite is false.
   */
  putObject(
    key: ObjectKey,
    stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
    options?: {
      readonly contentType?: string;
      readonly expectedSize?: number;
      readonly overwrite?: boolean;
    },
  ): Promise<ObjectMetadata>;

  /**
   * Retrieve an object as a readable stream.
   * Returns null if not found.
   */
  getObject(key: ObjectKey): Promise<{ stream: ReadableStream<Uint8Array>; metadata: ObjectMetadata } | null>;

  /**
   * Check if an object exists.
   */
  objectExists(key: ObjectKey): Promise<boolean>;

  /**
   * Get object metadata without reading content.
   * Returns null if not found.
   */
  getMetadata(key: ObjectKey): Promise<ObjectMetadata | null>;

  /**
   * Delete an object.
   * Idempotent - deleting a non-existent object succeeds.
   */
  deleteObject(key: ObjectKey): Promise<void>;

  /**
   * Issue a short-lived signed capability for reading an object.
   * The capability is provider-specific but opaque to callers.
   */
  createSignedReadUrl(key: ObjectKey, ttlSeconds: number): Promise<SignedDownloadResult>;

  /**
   * Issue a short-lived signed capability for uploading an object.
   * The capability is provider-specific but opaque to callers.
   */
  createSignedWriteUrl(
    key: ObjectKey,
    ttlSeconds: number,
    options?: { readonly contentType?: string; readonly expectedSize?: number },
  ): Promise<SignedUploadResult>;

  /**
   * Validate a signed read capability and return the object key if valid.
   * Returns null if invalid, expired, or tampered.
   */
  validateSignedReadCapability(capability: string): Promise<ObjectKey | null>;

  /**
   * Validate a signed write capability and return the object key if valid.
   * Returns null if invalid, expired, or tampered.
   */
  validateSignedWriteCapability(capability: string): Promise<ObjectKey | null>;

  /**
   * Graceful shutdown - flush any pending operations, close connections.
   */
  shutdown(): Promise<void>;
}

/**
 * Create an ObjectKey from a string, validating it.
 * Normalizes to POSIX-style, rejects traversal and absolute paths.
 */
export function createObjectKey(key: string): ObjectKey {
  if (key.length === 0 || key.length > 1024) {
    throw StorageError.invalidObjectKey("", "length must be 1-1024");
  }
  // Keys are server-minted path identifiers, never user filenames or URLs.
  // Keep the alphabet intentionally narrow so encoded separators, control
  // characters, URL query/hash characters, and platform-specific paths cannot
  // be reinterpreted differently by a provider.
  if (
    key.startsWith("/") ||
    !/^[A-Za-z0-9._/-]+$/.test(key) ||
    key.includes("\\")
  ) {
    throw StorageError.invalidObjectKey("", "unsafe path characters");
  }
  const segments = key.split("/");
  if (
    segments.some((segment) => segment.length === 0 || segment === "." || segment === "..") ||
    /^[A-Za-z]:/.test(segments[0] ?? "")
  ) {
    throw StorageError.invalidObjectKey("", "absolute or traversal path");
  }
  return { value: key };
}

/** Extract the string value from an ObjectKey. */
export function objectKeyToString(key: ObjectKey): string {
  return key.value;
}