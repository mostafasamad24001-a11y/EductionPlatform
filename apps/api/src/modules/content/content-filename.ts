const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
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

/** Keeps Unicode names while removing path/header controls and aligning extension to MIME. */
export function normalizeContentFilename(value: string, mimeType: string): string {
  const extension = EXTENSION_BY_MIME[mimeType];
  if (!extension) throw new Error("Unsupported content MIME type");

  const sanitized = Array.from(value.normalize("NFC"))
    .filter((character) => {
      const codePoint = character.codePointAt(0)!;
      return !(
        codePoint <= 0x1f ||
        (codePoint >= 0x7f && codePoint <= 0x9f) ||
        (codePoint >= 0x202a && codePoint <= 0x202e) ||
        (codePoint >= 0x2066 && codePoint <= 0x2069)
      );
    })
    .join("")
      .replace(/[\\/]/g, "_")
      .replace(/\.{2,}/g, "_")
      .replace(/[. ]+$/g, "")
      .trim();
  const bounded = Array.from(sanitized).slice(0, 255).join("");
  const withoutExtension = bounded.lastIndexOf(".") > 0
    ? bounded.slice(0, bounded.lastIndexOf("."))
    : bounded;
  const base = Array.from(withoutExtension).slice(0, 250).join("") || "attachment";
  return `${base}.${extension}`;
}
