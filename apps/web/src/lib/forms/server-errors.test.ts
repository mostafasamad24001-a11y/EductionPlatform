import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import {
  applySubmitError,
  fieldErrorsFromDetails,
  parseValidationDetails,
  resolveSubmitError,
} from "./server-errors";
import { useForm } from "react-hook-form";
import { act, renderHook } from "@testing-library/react";

type TestValues = { title: string; dueAt: string };

function createForm() {
  return renderHook(() => {
    const form = useForm<TestValues>({ defaultValues: { title: "", dueAt: "" } });
    const { errors } = form.formState;
    return { form, errors };
  });
}

function validationError(
  details: unknown,
  message = "Request validation failed",
): ApiClientError {
  return new ApiClientError(400, { code: "VALIDATION_ERROR", message, details });
}

describe("parseValidationDetails", () => {
  it("extracts string path/message pairs", () => {
    expect(
      parseValidationDetails([
        { path: "title", message: "Required" },
        { path: "dueAt", message: "Invalid date" },
      ]),
    ).toEqual([
      { path: "title", message: "Required" },
      { path: "dueAt", message: "Invalid date" },
    ]);
  });

  it("ignores junk entries and non-array payloads", () => {
    expect(parseValidationDetails("nope")).toEqual([]);
    expect(parseValidationDetails(null)).toEqual([]);
    expect(parseValidationDetails([{ path: 1, message: "x" }, "junk", null, { path: "a" }])).toEqual([]);
  });

  it("caps detail volume at 50", () => {
    const details = Array.from({ length: 200 }, (_, i) => ({
      path: `field${i}`,
      message: `m${i}`,
    }));
    expect(parseValidationDetails(details)).toHaveLength(50);
  });
});

describe("fieldErrorsFromDetails", () => {
  it("keeps only allowlisted first path segments", () => {
    const details = [
      { path: "title", message: "Required" },
      { path: "unknownField", message: "Nope" },
      { path: "nested.value", message: "Nested" },
    ];
    expect(fieldErrorsFromDetails(details, ["title", "nested"])).toEqual({
      title: "Required",
      nested: "Nested",
    });
  });

  it("maps every field when no allowlist is provided", () => {
    expect(
      fieldErrorsFromDetails([
        { path: "title", message: "a" },
        { path: "dueAt", message: "b" },
      ]),
    ).toEqual({ title: "a", dueAt: "b" });
  });

  it("deduplicates repeated paths (first wins)", () => {
    expect(
      fieldErrorsFromDetails([
        { path: "title", message: "first" },
        { path: "title", message: "second" },
      ]),
    ).toEqual({ title: "first" });
  });
});

describe("resolveSubmitError", () => {
  it("turns VALIDATION_ERROR details into field errors", () => {
    const resolution = resolveSubmitError(
      validationError([{ path: "title", message: "Required" }]),
      ["title"],
    );
    expect(resolution).toEqual({
      kind: "fields",
      fieldErrors: { title: "This field is required." },
      formMessage: null,
    });
  });

  it("drops details outside the allowlist and falls back to a form message when none remain", () => {
    const resolution = resolveSubmitError(
      validationError([{ path: "hostileField", message: "x" }]),
      ["title"],
    );
    expect(resolution).toEqual({
      kind: "form",
      message: "The submitted values are invalid. Please review the form and try again.",
    });
  });

  it("maps status codes to safe messages", () => {
    expect(resolveSubmitError(new ApiClientError(401, { code: "AUTH_EXPIRED", message: "expired" }))).toEqual({
      kind: "form",
      message: "Your session has expired. Please sign in again.",
    });
    expect(resolveSubmitError(new ApiClientError(403, { code: "FORBIDDEN", message: "forbidden" }))).toEqual({
      kind: "form",
      message: "You do not have permission to perform this action.",
    });
    expect(resolveSubmitError(new ApiClientError(500, { code: "INTERNAL", message: "boom" }))).toEqual({
      kind: "form",
      message: "Something went wrong on our end. Please try again.",
    });
    const conflict = resolveSubmitError(
      new ApiClientError(409, { code: "CONFLICT", message: "Term dates overlap." }),
    );
    expect(conflict).toEqual({
      kind: "form",
      message: "This request conflicts with existing data.",
    });
  });

  it("classifies network failures and unknown errors", () => {
    expect(
      resolveSubmitError(new TypeError("Failed to fetch")),
    ).toEqual({ kind: "form", message: "Unable to reach the server. Please check your connection." });
    expect(resolveSubmitError("weird")).toEqual({
      kind: "form",
      message: "An unexpected error occurred. Please try again.",
    });
  });
});

describe("applySubmitError", () => {
  it("writes field errors through setError and focuses the first field", () => {
    const { result } = createForm();
    let resolution: ReturnType<typeof applySubmitError> | undefined;
    act(() => {
      resolution = applySubmitError(
        result.current.form,
        validationError([
          { path: "dueAt", message: "Invalid date" },
          { path: "title", message: "Required" },
        ]),
        ["title", "dueAt"],
      );
    });
    expect(resolution?.kind).toBe("fields");
    expect(result.current.errors.title?.message).toBe("This field is required.");
    expect(result.current.errors.dueAt?.message).toBe("Please check this value and try again.");
    expect(result.current.errors.root).toBeUndefined();
  });

  it("writes form-level messages to the root slot", () => {
    const { result } = createForm();
    act(() => {
      applySubmitError(
        result.current.form,
        new ApiClientError(403, { code: "FORBIDDEN", message: "no" }),
      );
    });
    expect(result.current.errors.root?.message).toBe(
      "You do not have permission to perform this action.",
    );
    expect(result.current.errors.title).toBeUndefined();
  });

  it("never writes detail paths that are not in the allowlist", () => {
    const { result } = createForm();
    act(() => {
      applySubmitError(
        result.current.form,
        validationError([{ path: "__proto__", message: "x" }]),
        ["title"],
      );
    });
    expect(result.current.errors.root?.message).toBe(
      "The submitted values are invalid. Please review the form and try again.",
    );
    expect(Object.keys(result.current.errors)).toEqual(["root"]);
  });
});
