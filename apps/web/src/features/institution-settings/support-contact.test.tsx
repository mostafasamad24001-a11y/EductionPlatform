import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import {
  InstitutionSettingsProvider,
  useInstitutionSettings,
} from "./institution-settings";
import { SupportContact } from "./support-contact";

const INST = "33333333-3333-3333-3333-333333333333";

const net = vi.hoisted(() => ({
  payload: undefined as unknown,
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: async () => {
    if (net.payload instanceof Error) throw net.payload;
    if (net.payload === undefined) {
      throw new Error("unexpected tenant call");
    }
    return net.payload;
  },
}));

vi.mock("@/lib/auth-adapter", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  InstitutionProvider: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
  useInstitution: () => ({ selectedInstitutionId: INST, isReady: true }),
}));

function ReadyProbe(): React.JSX.Element {
  const { isPending } = useInstitutionSettings();
  return <span data-testid="ready">{String(isPending)}</span>;
}

function settings(overrides: Record<string, unknown> = {}): Record<
  string,
  unknown
> {
  return {
    institutionId: INST,
    timezone: "UTC",
    defaultLocale: "en",
    supportedLocales: ["en", "ar"],
    weekStartDay: 1,
    defaultAcademicYearId: null,
    supportEmail: null,
    supportUrl: null,
    ...overrides,
  };
}

async function renderSupport(overrides: Record<string, unknown>): Promise<void> {
  net.payload = settings(overrides);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <InstitutionSettingsProvider preferredLanguage="en">
        <ReadyProbe />
        <SupportContact />
      </InstitutionSettingsProvider>
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(screen.getByTestId("ready").textContent).toBe("false"),
  );
}

beforeEach(() => {
  net.payload = undefined;
});

describe("SupportContact", () => {
  it("renders nothing when the institution configured neither channel", async () => {
    await renderSupport({});
    expect(
      document.querySelector("[data-testid='institution-support']"),
    ).toBeNull();
  });

  it("renders the configured mail and https links", async () => {
    await renderSupport({
      supportEmail: "help@alpha.example",
      supportUrl: "https://alpha.example/support",
    });

    const box = screen.getByTestId("institution-support");
    const email = screen.getByTestId("institution-support-email");
    const url = screen.getByTestId("institution-support-url");

    expect(box).toBeTruthy();
    expect(email.getAttribute("href")).toBe("mailto:help@alpha.example");
    expect(email.textContent).toBe("help@alpha.example");
    expect(url.getAttribute("href")).toBe("https://alpha.example/support");
    expect(url.getAttribute("target")).toBe("_blank");
    expect(url.getAttribute("rel")).toContain("noopener");
    expect(url.getAttribute("rel")).toContain("noreferrer");
  });

  it("refuses a supportUrl that is not https", async () => {
    // The read schema only guarantees "string or null"; a tampered row must
    // not become a javascript: link.
    await renderSupport({ supportUrl: "javascript:alert(1)" });
    expect(
      document.querySelector("[data-testid='institution-support']"),
    ).toBeNull();
    expect(
      document.querySelector("[data-testid='institution-support-url']"),
    ).toBeNull();
  });

  it("renders an email only when the url is unusable", async () => {
    await renderSupport({
      supportEmail: "help@alpha.example",
      supportUrl: "http://alpha.example",
    });
    expect(
      document.querySelector("[data-testid='institution-support-url']"),
    ).toBeNull();
    expect(screen.getByTestId("institution-support-email")).toBeTruthy();
  });
});
