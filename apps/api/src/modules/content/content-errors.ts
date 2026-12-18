import { BadRequestError, ConflictError, NotFoundError, AppError } from "../../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// 404 — Content not-found errors
// ---------------------------------------------------------------------------

export class ContentItemNotFoundError extends NotFoundError {
  constructor() {
    super("Content item not found", "CONTENT_ITEM_NOT_FOUND");
    this.name = "ContentItemNotFoundError";
  }
}

export class ContentOfferingNotFoundError extends NotFoundError {
  constructor() {
    super("Subject offering not found for content", "CONTENT_OFFERING_NOT_FOUND");
    this.name = "ContentOfferingNotFoundError";
  }
}

// ---------------------------------------------------------------------------
// 409 — Content conflict / state errors
// ---------------------------------------------------------------------------

export class ContentItemStateInvalidError extends ConflictError {
  constructor(message = "Content item is in an invalid state for this operation") {
    super(message, "CONTENT_ITEM_STATE_INVALID");
    this.name = "ContentItemStateInvalidError";
  }
}

export class ContentUrlImmutableError extends ConflictError {
  constructor() {
    super("Cannot modify external URL in current item state", "CONTENT_URL_IMMUTABLE");
    this.name = "ContentUrlImmutableError";
  }
}

export class ContentAttachmentExistsError extends ConflictError {
  constructor() {
    super("Attachment already exists for this content item", "CONTENT_ATTACHMENT_EXISTS");
    this.name = "ContentAttachmentExistsError";
  }
}

export class ContentUploadExpiredError extends ConflictError {
  constructor() {
    super("Upload reservation has expired", "CONTENT_UPLOAD_EXPIRED");
    this.name = "ContentUploadExpiredError";
  }
}

export class ContentUploadStateInvalidError extends ConflictError {
  constructor() {
    super("Upload is in an invalid state for this operation", "CONTENT_UPLOAD_STATE_INVALID");
    this.name = "ContentUploadStateInvalidError";
  }
}

export class ContentUploadSizeMismatchError extends ConflictError {
  constructor() {
    super("Uploaded file size does not match reservation", "CONTENT_UPLOAD_SIZE_MISMATCH");
    this.name = "ContentUploadSizeMismatchError";
  }
}

export class ContentStorageObjectMissingError extends ConflictError {
  constructor() {
    super("Uploaded file not found in storage", "CONTENT_STORAGE_OBJECT_MISSING");
    this.name = "ContentStorageObjectMissingError";
  }
}

export class ContentUploadTypeMismatchError extends ConflictError {
  constructor() {
    super("Uploaded file type does not match reservation", "CONTENT_UPLOAD_TYPE_MISMATCH");
    this.name = "ContentUploadTypeMismatchError";
  }
}

export class ContentIntegrityMismatchError extends ConflictError {
  constructor() {
    super("Stored file does not match its verified metadata", "CONTENT_INTEGRITY_MISMATCH");
    this.name = "ContentIntegrityMismatchError";
  }
}

// ---------------------------------------------------------------------------
// 400 — Content validation errors
// ---------------------------------------------------------------------------

export class ContentFileTooLargeError extends BadRequestError {
  constructor() {
    super("File size exceeds the maximum limit of 50 MB", "CONTENT_FILE_TOO_LARGE");
    this.name = "ContentFileTooLargeError";
  }
}

export class ContentFileTypeUnsupportedError extends BadRequestError {
  constructor(mimeType: string) {
    super(`File type "${mimeType}" is not supported`, "CONTENT_FILE_TYPE_UNSUPPORTED");
    this.name = "ContentFileTypeUnsupportedError";
  }
}

// ---------------------------------------------------------------------------
// 503 — Content storage errors
// ---------------------------------------------------------------------------

export class ContentStorageUnavailableError extends AppError {
  constructor(message = "Storage service is temporarily unavailable") {
    super(message, "CONTENT_STORAGE_UNAVAILABLE", 503);
    this.name = "ContentStorageUnavailableError";
  }
}
