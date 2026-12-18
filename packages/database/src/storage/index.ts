/**
 * Storage Provider Exports (Phase 1, Prompt 6).
 *
 * Public API for the storage abstraction layer.
 */

export {
  type StorageProvider,
  type StorageProviderType,
  type ObjectKey,
  type ObjectMetadata,
  type SignedUploadResult,
  type SignedDownloadResult,
  type StatObjectResult,
  StorageErrorCode,
  StorageError,
  type StorageOperation,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_WRITE_TTL_SECONDS,
  STORAGE_SIGNED_INTERNAL_UPLOAD_TTL_SECONDS,
  STORAGE_SIGNED_URL_MAX_TTL_SECONDS,
  objectKeyToString,
  createObjectKey,
} from "./storage-provider.js";

export {
  LocalStorageProvider,
  createLocalStorageProvider,
  type LocalStorageConfig,
  MIME_TO_EXT,
  mimeToExtension,
} from "./local-storage-provider.js";

export {
  SupabaseStorageProvider,
  createSupabaseStorageProvider,
  type SupabaseStorageConfig,
} from "./supabase-storage-provider.js";

export {
  resolveStorageProviderType,
  createStorageProvider,
  validateStorageProviderConfig,
  type StorageProviderConfig,
  STORAGE_PROVIDERS,
} from "./storage-factory.js";

export {
  computeObjectDigest,
  sha256Hex,
  type ObjectDigest,
} from "./object-integrity.js";