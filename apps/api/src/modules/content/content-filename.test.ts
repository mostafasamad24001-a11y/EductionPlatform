import { describe, expect, it } from "vitest";
import { normalizeContentFilename } from "./content-filename.js";

describe("content filename normalization", () => {
  it("preserves Unicode and Arabic while aligning the extension to the allowlisted MIME", () => {
    expect(normalizeContentFilename("درس عربي.html", "application/pdf")).toBe("درس عربي.pdf");
    expect(normalizeContentFilename("résumé", "application/pdf")).toBe("résumé.pdf");
  });

  it("removes path separators, line breaks, and bidi controls", () => {
    const value = normalizeContentFilename("../../تقرير\u202e\r\n.pdf", "application/pdf");
    expect(value).toBe("____تقرير.pdf");
    expect(Array.from(value).some((character) => {
      const codePoint = character.codePointAt(0)!;
      return codePoint <= 0x1f ||
        (codePoint >= 0x7f && codePoint <= 0x9f) ||
        (codePoint >= 0x202a && codePoint <= 0x202e) ||
        (codePoint >= 0x2066 && codePoint <= 0x2069);
    })).toBe(false);
    expect(value).not.toContain("/");
    expect(value).not.toContain("\\");
  });
});
