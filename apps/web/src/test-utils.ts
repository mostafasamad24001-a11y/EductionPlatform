import { render, RenderResult } from "@testing-library/react";
import { act } from "react";

export function renderWithProviders(
  ui: React.ReactElement,
): RenderResult {
  let result: RenderResult = { ...render(ui) };
  act(() => {
    result = render(ui);
  });
  return result;
}