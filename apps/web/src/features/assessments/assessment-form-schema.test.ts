import { describe, expect, it } from "vitest";
import {
  createAssessmentRequestSchema,
  patchAssessmentRequestSchema,
} from "@education-template/shared";
import {
  createAssessmentFormSchema,
  editAssessmentFormSchema,
} from "./assessment-form-schema";

const validCreate = {
  subjectOfferingId: "55555555-5555-4555-8555-555555555555",
  title: "Midterm",
  instructions: "Answer everything",
  timeLimitMinutes: "45",
  maxAttempts: "2",
  shuffleQuestions: true,
};

describe("createAssessmentFormSchema", () => {
  it("emits a payload the shared create schema accepts (parity)", () => {
    const value = createAssessmentFormSchema.parse(validCreate);
    expect(() => createAssessmentRequestSchema.parse(value)).not.toThrow();
    expect(value).toEqual({
      subjectOfferingId: validCreate.subjectOfferingId,
      title: "Midterm",
      instructions: "Answer everything",
      timeLimitMinutes: 45,
      maxAttempts: 2,
      shuffleQuestions: true,
    });
  });

  it("maps empty numeric fields to null and missing attempts to the default", () => {
    const value = createAssessmentFormSchema.parse({
      ...validCreate,
      timeLimitMinutes: "",
      maxAttempts: "",
      instructions: "   ",
    });
    expect(value.timeLimitMinutes).toBeNull();
    expect(value.maxAttempts).toBe(1);
    expect(value.instructions).toBeNull();
  });

  it("rejects a missing offering with a friendly message", () => {
    const result = createAssessmentFormSchema.safeParse({
      ...validCreate,
      subjectOfferingId: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["subjectOfferingId"]);
      expect(result.error.issues[0]?.message).toBe("Enter a subject offering ID.");
    }
  });

  it("rejects an empty title with the friendly message", () => {
    const result = createAssessmentFormSchema.safeParse({ ...validCreate, title: " " });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Title is required.");
  });

  it("enforces shared numeric ranges (time limit 1..480, attempts 1..10)", () => {
    const tooLong = createAssessmentFormSchema.safeParse({
      ...validCreate,
      timeLimitMinutes: "481",
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) expect(tooLong.error.issues[0]?.path).toEqual(["timeLimitMinutes"]);

    const tooMany = createAssessmentFormSchema.safeParse({ ...validCreate, maxAttempts: "11" });
    expect(tooMany.success).toBe(false);
    if (!tooMany.success) expect(tooMany.error.issues[0]?.path).toEqual(["maxAttempts"]);
  });

  it("rejects a non-numeric time limit through the shared schema", () => {
    const result = createAssessmentFormSchema.safeParse({
      ...validCreate,
      timeLimitMinutes: "abc",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["timeLimitMinutes"]);
  });

  it("rejects a non-uuid offering through the shared schema", () => {
    const result = createAssessmentFormSchema.safeParse({
      ...validCreate,
      subjectOfferingId: "not-a-uuid",
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["subjectOfferingId"]);
  });
});

describe("editAssessmentFormSchema", () => {
  const validEdit = {
    title: "Midterm",
    instructions: "Answer everything",
    timeLimitMinutes: "45",
    maxAttempts: "2",
    shuffleQuestions: false,
  };

  it("emits a payload the shared patch schema accepts (parity)", () => {
    const value = editAssessmentFormSchema.parse(validEdit);
    expect(() => patchAssessmentRequestSchema.parse(value)).not.toThrow();
  });

  it("supports clearing instructions/time limit (null clears on PATCH)", () => {
    const value = editAssessmentFormSchema.parse({
      ...validEdit,
      instructions: "",
      timeLimitMinutes: "",
    });
    expect(value.instructions).toBeNull();
    expect(value.timeLimitMinutes).toBeNull();
  });

  it("rejects an empty title", () => {
    const result = editAssessmentFormSchema.safeParse({ ...validEdit, title: "" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe("Title is required.");
  });
});
