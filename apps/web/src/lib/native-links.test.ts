import { describe, expect, it } from "vitest";
import {
  MAX_NATIVE_LINK_LENGTH,
  normalizeInternalReturnPath,
  parseNativeResourceLink,
} from "./native-links";

describe("native resource links", () => {
  it("accepts a supported in-app route with an opaque resource identifier", () => {
    expect(
      parseNativeResourceLink(
        "com.educationtemplate.mobile://open/assignments/assignment_42",
      ),
    ).toBe("/assignments/assignment_42");
  });

  it.each([
    "https://evil.example/assignments/123",
    "//evil.example/assignments/123",
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///assignments/123",
    "intent://open/assignments/123",
    "com.educationtemplate.mobile://other/assignments/123",
    "com.educationtemplate.mobile://open/assignments/../platform/users",
    "com.educationtemplate.mobile://open/%2F%2Fevil.example",
    "com.educationtemplate.mobile://open/assignments/123?role=admin",
    "com.educationtemplate.mobile://open/assignments/123#token=secret",
  ])("rejects unsafe or unsupported link %s", (value) => {
    expect(parseNativeResourceLink(value)).toBeNull();
  });

  it("rejects oversized links", () => {
    expect(
      parseNativeResourceLink(
        `com.educationtemplate.mobile://open/${"a".repeat(MAX_NATIVE_LINK_LENGTH)}`,
      ),
    ).toBeNull();
  });
});

describe("safe sign-in return paths", () => {
  it("keeps a supported internal path and drops query and fragment data", () => {
    expect(
      normalizeInternalReturnPath("/announcements/notice_3?role=admin#x"),
    ).toBe("/announcements/notice_3");
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "\\\\evil.example",
    "/%2f%2fevil.example",
    "/assignments/../platform",
    "/not-a-real-route",
    "javascript:alert(1)",
  ])("rejects unsafe or unsupported return path %s", (value) => {
    expect(normalizeInternalReturnPath(value)).toBeNull();
  });
});
