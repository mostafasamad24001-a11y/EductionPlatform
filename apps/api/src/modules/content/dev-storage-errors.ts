import {
  AppError,
  BadRequestError,
  GoneError,
  NotFoundError,
} from "../../lib/errors/app-errors.js";

/**
 * Dev storage errors (PHASE 2 PROMPT 9).
 *
 * The dev-storage routes used to answer with hand-built objects, three of
 * which were not even the canonical envelope (`{ error: "..." }`). Routing
 * every failure through AppError means the central handler owns the status
 * code, the envelope shape and the requestId — no route serializes errors.
 */

/** The active storage provider is not the local provider these routes serve. */
export class DevStorageUnavailableError extends NotFoundError {
  constructor() {
    super("Local storage routes not available", "DEV_STORAGE_UNAVAILABLE");
    this.name = "DevStorageUnavailableError";
  }
}

/** The signed capability is past its expiry or is not a readable token. */
export class SignedAccessExpiredError extends GoneError {
  constructor() {
    super("Signed access has expired or is invalid", "SIGNED_ACCESS_EXPIRED");
    this.name = "SignedAccessExpiredError";
  }
}

/** The signed capability verified structurally but for the wrong operation. */
export class SignedAccessInvalidError extends GoneError {
  constructor() {
    super("Invalid capability", "SIGNED_ACCESS_INVALID");
    this.name = "SignedAccessInvalidError";
  }
}

/** No object exists under the capability's key. */
export class SignedObjectNotFoundError extends NotFoundError {
  constructor() {
    super("Object not found", "OBJECT_NOT_FOUND");
    this.name = "SignedObjectNotFoundError";
  }
}

/** The upload request carried no readable body stream. */
export class SignedRequestBodyError extends BadRequestError {
  constructor() {
    super("Expected stream body", "INVALID_REQUEST");
    this.name = "SignedRequestBodyError";
  }
}

/**
 * Wraps a storage-layer failure so it leaves the process through the same
 * canonical envelope as every other error, preserving its code and status.
 */
export function toStorageFailure(error: {
  code: string;
  message: string;
  statusCode?: number;
}): AppError {
  return new AppError(
    error.message,
    error.code,
    typeof error.statusCode === "number" ? error.statusCode : 500,
  );
}
