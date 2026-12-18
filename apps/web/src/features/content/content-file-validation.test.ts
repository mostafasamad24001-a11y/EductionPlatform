import { describe, expect, it } from "vitest";
import {
  MAX_CONTENT_FILE_BYTES,
  validateContentAttachmentFile,
} from "./content-file-validation";

describe("content attachment file validation", () => {
  it("accepts supported non-empty files within the server size limit", () => {
    expect(
      validateContentAttachmentFile(
        new File(["pdf"], "lesson.pdf", { type: "application/pdf" }),
      ),
    ).toBeNull();
  });

  it("rejects empty, oversized, unsupported, and nameless files", () => {
    expect(
      validateContentAttachmentFile(
        new File([], "empty.pdf", { type: "application/pdf" }),
      ),
    ).toBe("empty");
    expect(
      validateContentAttachmentFile(
        new File([new Uint8Array(MAX_CONTENT_FILE_BYTES + 1)], "large.pdf", {
          type: "application/pdf",
        }),
      ),
    ).toBe("too_large");
    expect(
      validateContentAttachmentFile(
        new File(["x"], "script.js", { type: "application/javascript" }),
      ),
    ).toBe("type_not_allowed");
    expect(
      validateContentAttachmentFile(
        new File(["x"], "   ", { type: "application/pdf" }),
      ),
    ).toBe("invalid_name");
  });
});
