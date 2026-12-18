import { render, RenderResult } from "@testing-library/react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/lib/auth-adapter";

export function renderWithProviders(
  ui: React.ReactElement,
): RenderResult {
  const queryClient = new QueryClient();
  let result!: RenderResult;
  act(() => {
    result = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{ui}</AuthProvider>
      </QueryClientProvider>
    );
  });
  return result;
}