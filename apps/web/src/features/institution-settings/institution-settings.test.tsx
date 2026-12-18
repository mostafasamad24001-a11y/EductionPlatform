import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import i18n from "@/features/localization/i18n";
import { AuthenticatedLocaleBoundary } from "@/features/localization/authenticated-locale-boundary";
import type { ApplicationUser } from "@/features/auth/useMeBootstrap";
import {
  FALLBACK_INSTITUTION_SETTINGS,
  InstitutionSettingsProvider,
  useInstitutionDateFormatters,
  useInstitutionSettings,
} from "./institution-settings";

const INST = "33333333-3333-3333-3333-333333333333";
const MIRROR = "education-template:locale";

const net = vi.hoisted(() => ({
  payload: undefined as unknown,
  calls: [] as Array<{ path: string; institutionId: string }>,
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: async (path: string, institutionId: string) => {
    net.calls.push({ path, institutionId });
    if (net.payload instanceof Error) throw net.payload;
    if (net.payload === undefined) {
      throw new Error(`unexpected tenant call: ${path}`);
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

function probeSettings(
  payload: Partial<Record<string, unknown>>,
): Record<string, unknown> {
  return {
    institutionId: INST,
    timezone: "UTC",
    defaultLocale: "en",
    supportedLocales: ["en", "ar"],
    weekStartDay: 1,
    defaultAcademicYearId: null,
    supportEmail: null,
    supportUrl: null,
    ...payload,
  };
}

function Probe(): React.JSX.Element {
  const { settings, isPending } = useInstitutionSettings();
  const { formatDate, formatStamp } = useInstitutionDateFormatters();
  return (
    <div>
      <span data-testid="tz">{settings.timezone}</span>
      <span data-testid="week">{settings.weekStartDay}</span>
      <span data-testid="locales">{settings.supportedLocales.join(",")}</span>
      <span data-testid="default-locale">{settings.defaultLocale}</span>
      <span data-testid="year">{settings.defaultAcademicYearId ?? "none"}</span>
      <span data-testid="email">{settings.supportEmail ?? "none"}</span>
      <span data-testid="url">{settings.supportUrl ?? "none"}</span>
      <span data-testid="pending">{String(isPending)}</span>
      <span data-testid="date">{formatDate("2026-02-02T23:30:00.000Z")}</span>
      <span data-testid="stamp">{formatStamp("2026-02-02T23:30:00.000Z")}</span>
    </div>
  );
}

function renderWithSettings(
  ui: ReactNode,
  preferredLanguage: string | null = "en",
): void {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <InstitutionSettingsProvider preferredLanguage={preferredLanguage}>
        {ui}
      </InstitutionSettingsProvider>
    </QueryClientProvider>,
  );
}

function applicationUser(preferredLanguage: string | null): ApplicationUser {
  return {
    id: "app-1",
    email: "member@example.com",
    displayName: "Member",
    preferredLanguage,
    status: "active",
  } as ApplicationUser;
}

beforeEach(() => {
  net.payload = undefined;
  net.calls = [];
  localStorage.removeItem(MIRROR);
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});

afterEach(async () => {
  await i18n.changeLanguage("en");
  localStorage.removeItem(MIRROR);
});

describe("InstitutionSettingsProvider — effective settings", () => {
  it("falls back to the canonical defaults when rendered without a provider", () => {
    render(<Probe />);
    expect(screen.getByTestId("tz").textContent).toBe("UTC");
    expect(screen.getByTestId("week").textContent).toBe("1");
    expect(screen.getByTestId("locales").textContent).toBe("en,ar");
    expect(screen.getByTestId("default-locale").textContent).toBe("en");
    expect(screen.getByTestId("pending").textContent).toBe("false");
    expect(screen.getByTestId("email").textContent).toBe("none");
    expect(screen.getByTestId("url").textContent).toBe("none");
  });

  it("reads the member-safe effective endpoint, never the admin aggregate", async () => {
    net.payload = probeSettings({
      timezone: "Asia/Baghdad",
      weekStartDay: 0,
      defaultLocale: "ar",
      supportedLocales: ["ar", "en"],
      defaultAcademicYearId: "99999999-9999-9999-9999-999999999999",
      supportEmail: "help@alpha.example",
      supportUrl: "https://alpha.example/support",
    });

    renderWithSettings(<Probe />);

    await waitFor(() =>
      expect(screen.getByTestId("tz").textContent).toBe("Asia/Baghdad"),
    );
    expect(screen.getByTestId("week").textContent).toBe("0");
    expect(screen.getByTestId("default-locale").textContent).toBe("ar");
    expect(screen.getByTestId("locales").textContent).toBe("ar,en");
    expect(screen.getByTestId("year").textContent).toBe(
      "99999999-9999-9999-9999-999999999999",
    );
    expect(screen.getByTestId("email").textContent).toBe("help@alpha.example");
    expect(screen.getByTestId("url").textContent).toBe(
      "https://alpha.example/support",
    );
    expect(screen.getByTestId("pending").textContent).toBe("false");

    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]?.path).toBe("/institution-config/effective");
    expect(net.calls[0]?.institutionId).toBe(INST);
  });

  it("renders with defaults when the effective read fails", async () => {
    net.payload = new Error("boom");
    renderWithSettings(<Probe />);
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("tz").textContent).toBe("UTC");
    expect(screen.getByTestId("week").textContent).toBe("1");
  });

  it("degrades to the defaults when the payload does not match the wire schema", async () => {
    // A tenant-config PATCH response (version/summary/general…) must never be
    // consumed as effective settings.
    net.payload = {
      institutionId: INST,
      timezone: "Asia/Baghdad",
      version: 4,
      summary: "nope",
      general: { name: "Alpha" },
    };

    renderWithSettings(<Probe />);
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    expect(screen.getByTestId("tz").textContent).toBe("UTC");
    expect(screen.getByTestId("week").textContent).toBe("1");
  });

  it("formats dates in the institution zone rather than another zone", async () => {
    net.payload = probeSettings({ timezone: "Pacific/Kiritimati" });
    renderWithSettings(<Probe />);

    const instant = "2026-02-02T23:30:00.000Z";
    const expected = new Date(instant).toLocaleDateString(undefined, {
      timeZone: "Pacific/Kiritimati",
    });
    const expectedStamp = new Date(instant).toLocaleString(undefined, {
      timeZone: "Pacific/Kiritimati",
    });
    const otherZone = new Date(instant).toLocaleDateString(undefined, {
      timeZone: "America/Los_Angeles",
    });

    await waitFor(() =>
      expect(screen.getByTestId("date").textContent).toBe(expected),
    );
    expect(screen.getByTestId("stamp").textContent).toBe(expectedStamp);
    // Pacific/Kiritimati is UTC+14, so this instant is the NEXT civil day
    // there — the rendered day must follow the configured zone, not another.
    expect(expected).not.toBe(otherZone);
  });
});

describe("locale enforcement against the institution", () => {
  it("coerces an unsupported preference but never rewrites the member's mirror", async () => {
    net.payload = probeSettings({
      supportedLocales: ["en"],
      defaultLocale: "en",
    });
    localStorage.setItem(MIRROR, "ar");

    renderWithSettings(
      <AuthenticatedLocaleBoundary applicationUser={applicationUser("ar")}>
        <Probe />
      </AuthenticatedLocaleBoundary>,
      "ar",
    );

    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("tz").textContent).toBe("UTC"),
    );
    await waitFor(() => expect(i18n.language).toBe("en"));
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    // The stored preference survives so an English-only tenant does not
    // destroy an Arabic preference for the next tenant.
    expect(localStorage.getItem(MIRROR)).toBe("ar");
  });

  it("keeps a preference the institution does support", async () => {
    net.payload = probeSettings({
      supportedLocales: ["en", "ar"],
      defaultLocale: "en",
    });
    localStorage.setItem(MIRROR, "ar");

    renderWithSettings(
      <AuthenticatedLocaleBoundary applicationUser={applicationUser("ar")}>
        <Probe />
      </AuthenticatedLocaleBoundary>,
      "ar",
    );

    await waitFor(() => expect(i18n.language).toBe("ar"));
    expect(document.documentElement.dir).toBe("rtl");
    expect(localStorage.getItem(MIRROR)).toBe("ar");
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
  });

  it("falls back to the institution default when the preference is unsupported", async () => {
    net.payload = probeSettings({
      supportedLocales: ["ar"],
      defaultLocale: "ar",
    });

    renderWithSettings(
      <AuthenticatedLocaleBoundary applicationUser={applicationUser("en")}>
        <Probe />
      </AuthenticatedLocaleBoundary>,
      "en",
    );

    await waitFor(() => expect(i18n.language).toBe("ar"));
    expect(localStorage.getItem(MIRROR)).toBe("en");
    await waitFor(() =>
      expect(screen.getByTestId("pending").textContent).toBe("false"),
    );
  });
});

describe("fallback defaults", () => {
  it("matches the database column defaults", () => {
    expect(FALLBACK_INSTITUTION_SETTINGS.timezone).toBe("UTC");
    expect(FALLBACK_INSTITUTION_SETTINGS.defaultLocale).toBe("en");
    expect(FALLBACK_INSTITUTION_SETTINGS.supportedLocales).toEqual([
      "en",
      "ar",
    ]);
    expect(FALLBACK_INSTITUTION_SETTINGS.weekStartDay).toBe(1);
    expect(FALLBACK_INSTITUTION_SETTINGS.defaultAcademicYearId).toBeNull();
    expect(FALLBACK_INSTITUTION_SETTINGS.supportEmail).toBeNull();
    expect(FALLBACK_INSTITUTION_SETTINGS.supportUrl).toBeNull();
  });
});
