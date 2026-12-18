import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { FormInput, FormTextarea } from "./fields";

type DirectionFields = {
  title: string;
  email: string;
  amount: number;
  code: string;
  notes: string;
};

function DirectionFieldsProbe() {
  const form = useForm<DirectionFields>({
    defaultValues: { title: "", email: "", amount: 0, code: "", notes: "" },
  });

  return (
    <>
      <FormInput form={form} name="title" label="Title" />
      <FormInput form={form} name="email" label="Email" type="email" />
      <FormInput form={form} name="amount" label="Amount" type="number" />
      <FormInput form={form} name="code" label="Code" dir="ltr" />
      <FormTextarea form={form} name="notes" label="Notes" />
    </>
  );
}

describe("form field direction", () => {
  it("uses input text direction for user content and isolates technical values", () => {
    render(<DirectionFieldsProbe />);

    expect(screen.getByLabelText("Title").getAttribute("dir")).toBe("auto");
    expect(screen.getByLabelText("Email").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("Amount").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("Code").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("Notes").getAttribute("dir")).toBe("auto");
  });
});
