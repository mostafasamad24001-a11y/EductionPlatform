import { describe, expect, it } from "vitest";
import {
  createAssignmentRequestSchema,
  patchAssignmentRequestSchema,
} from "@education-template/shared";
import { resolveInstitutionLocalDateTime } from "@/lib/timezone";
import {
  createAssignmentFormSchema,
  type AssignmentFormValues,
} from "./assignment-form-schema";

const tz = "Asia/Baghdad";

function createValues(overrides: Partial<AssignmentFormValues> = {}): AssignmentFormValues {
  return {
    subjectOfferingId: "55555555-5555-4555-8555-555555555555",
    title: "Essay",
    instructions: "Write it",
    opensDate: "2026-09-01",
    opensTime: "08:00",
    dueDate: "2026-09-05",
    dueTime: "23:59",
    closeDate: "",
    closeTime: "",
    ...overrides,
  };
}

describe("createAssignmentFormSchema (create mode)", () => {
  it("emits a payload the shared create schema accepts (client/server parity)", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const value = schema.parse(createValues());
    expect(() => createAssignmentRequestSchema.parse(value)).not.toThrow();
    expect(value).toEqual({
      subjectOfferingId: "55555555-5555-4555-8555-555555555555",
      title: "Essay",
      instructions: "Write it",
      opensAt: resolveInstitutionLocalDateTime("2026-09-01", "08:00", tz),
      dueAt: resolveInstitutionLocalDateTime("2026-09-05", "23:59", tz),
      closesAt: null,
    });
  });

  it("rejects an empty offering with a friendly field message", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const result = schema.safeParse(createValues({ subjectOfferingId: "" }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["subjectOfferingId"]);
      expect(result.error.issues[0]?.message).toBe("Select an offering.");
    }
  });

  it("rejects a non-uuid offering through the shared schema (parity)", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const result = schema.safeParse(createValues({ subjectOfferingId: "not-a-uuid" }));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["subjectOfferingId"]);
  });

  it("rejects an empty title with the friendly message", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const result = schema.safeParse(createValues({ title: "   " }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["title"]);
      expect(result.error.issues[0]?.message).toBe("Title is required.");
    }
  });

  it("rejects a 201-character title via the shared schema max", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const result = schema.safeParse(createValues({ title: "x".repeat(201) }));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["title"]);
  });

  it("rejects instructions above the shared 20000 cap", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const result = schema.safeParse(createValues({ instructions: "x".repeat(20_001) }));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(["instructions"]);
  });

  it("reports invalid local times on the date field with localized copy", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const missingTime = schema.safeParse(createValues({ dueDate: "2026-09-05", dueTime: "" }));
    expect(missingTime.success).toBe(false);
    if (!missingTime.success) {
      expect(missingTime.error.issues[0]?.path).toEqual(["dueDate"]);
      expect(missingTime.error.issues[0]?.message).toBe(
        "Enter a valid local date and time.",
      );
    }

    const garbage = schema.safeParse(
      createValues({ opensDate: "2026-02-30", opensTime: "10:00" }),
    );
    expect(garbage.success).toBe(false);
    if (!garbage.success) expect(garbage.error.issues[0]?.path).toEqual(["opensDate"]);
  });

  it("treats fully empty deadlines as null", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const value = schema.parse(
      createValues({ opensDate: "", opensTime: "", dueDate: "", dueTime: "" }),
    );
    expect(value.opensAt).toBeNull();
    expect(value.dueAt).toBeNull();
  });

  it("trims instructions and maps empty to null", () => {
    const schema = createAssignmentFormSchema("create", tz);
    const value = schema.parse(createValues({ instructions: "  spaced  " }));
    expect(value.instructions).toBe("spaced");
    const empty = schema.parse(createValues({ instructions: "   " }));
    expect(empty.instructions).toBeNull();
  });
});

describe("createAssignmentFormSchema (edit mode)", () => {
  it("emits a payload the shared patch schema accepts", () => {
    const schema = createAssignmentFormSchema("edit", tz);
    const value = schema.parse(createValues());
    expect(() => patchAssignmentRequestSchema.parse(value)).not.toThrow();
    expect("subjectOfferingId" in value).toBe(false);
  });

  it("does not require an offering in edit mode", () => {
    const schema = createAssignmentFormSchema("edit", tz);
    const result = schema.safeParse(createValues({ subjectOfferingId: "" }));
    expect(result.success).toBe(true);
  });
});
