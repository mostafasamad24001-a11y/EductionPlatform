import { describe, expect, it } from "vitest";
import { classifyExternalLink, MAX_EXTERNAL_LINK_LENGTH } from "./external-links";

const APP_ORIGIN = "https://education.example";

describe("outgoing link classification", () => {
  it("allows valid HTTPS links and normalizes their URL", () => {
    expect(
      classifyExternalLink("https://docs.example/path", APP_ORIGIN),
    ).toEqual({ kind: "https", href: "https://docs.example/path" });
  });

  it("routes an exact same-origin URL through React Router without query data", () => {
    expect(
      classifyExternalLink(
        "https://education.example/assignments/task-9?access_token=secret#part",
        APP_ORIGIN,
      ),
    ).toEqual({ kind: "internal", to: "/assignments/task-9" });
  });

  it("allows only a validated plain mail address from the source-backed mailto use", () => {
    expect(
      classifyExternalLink("mailto:help@school.example", APP_ORIGIN),
    ).toEqual({ kind: "mailto", href: "mailto:help@school.example" });
  });

  it.each([
    "",
    " https://docs.example",
    "http://docs.example",
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///etc/passwd",
    "vbscript:msgbox(1)",
    "intent://open",
    "tel:+123456789",
    "mailto:help@school.example?subject=x",
    "mailto:help@school.example#fragment",
    "https://user:password@docs.example",
    "https://docs.example:8443/path",
    "https://education.example/api/v1/auth/refresh",
    "https://education.example/auth/callback?code=abc",
    `https://docs.example/${"a".repeat(MAX_EXTERNAL_LINK_LENGTH)}`,
    "https://docs.example/%0a",
    "\\\\evil.example/path",
  ])("blocks unsafe or unsupported link %s", (value) => {
    expect(classifyExternalLink(value, APP_ORIGIN)).toBeNull();
  });
});
