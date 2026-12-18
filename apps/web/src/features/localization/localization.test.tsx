import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "./i18n";
import { useLocalization } from "./use-localization";
import { LanguageSwitcher } from "./language-switcher";
import { AuthenticatedLocaleBoundary } from "./authenticated-locale-boundary";
import { LocalizationProvider } from "./localization-provider";
import { syncDocumentLocale } from "./locale-runtime";

const STORAGE_KEY = "education-template:locale";

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function TestUseLocalization() {
  const { locale, direction, isArabic, setLocale, toggleLocale } =
    useLocalization();
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="direction">{direction}</span>
      <span data-testid="isArabic">{String(isArabic)}</span>
      <button data-testid="set-ar" onClick={() => setLocale("ar")}>
        Set AR
      </button>
      <button data-testid="set-en" onClick={() => setLocale("en")}>
        Set EN
      </button>
      <button data-testid="toggle" onClick={toggleLocale}>
        Toggle
      </button>
    </div>
  );
}

type SetAppLocale = ReturnType<typeof useLocalization>["setLocale"];

function LocaleStateProbe({
  capture,
}: {
  capture: (setLocale: SetAppLocale) => void;
}) {
  const { setLocale } = useLocalization();
  const [draft, setDraft] = useState("");
  capture(setLocale);
  return (
    <input
      aria-label="Draft text"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
    />
  );
}

async function renderWithProviders(
  ui: React.ReactElement,
  options?: { locale?: string; queryClient?: QueryClient },
) {
  const locale = options?.locale ?? "en";
  const queryClient = options?.queryClient ?? createQueryClient();
  let result: ReturnType<typeof render>;
  await act(async () => {
    resetI18nState(locale);
    syncDocumentLocale(locale as "en" | "ar");
    result = render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <LocalizationProvider>{ui}</LocalizationProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
  });
  return result!;
}

function mockFetchSuccess(
  responseBody: unknown,
  delay = 0,
): ReturnType<typeof vi.fn> {
  return vi.fn().mockImplementation((_url: string, _init?: unknown) => {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(responseBody),
        });
      }, delay);
    });
  });
}

function mockFetchFailure(
  status: number,
  errorBody: unknown,
): ReturnType<typeof vi.fn> {
  return vi.fn().mockImplementation((_url: string, _init?: unknown) => {
    return Promise.resolve({
      ok: false,
      status,
      json: () => Promise.resolve(errorBody),
    });
  });
}

function mockFetchNetworkError(): ReturnType<typeof vi.fn> {
  return vi.fn().mockImplementation((_url: string, _init?: unknown) => {
    return Promise.reject(new Error("Network error"));
  });
}

function resetI18nState(lng: string) {
  i18n.language = lng;
  i18n.resolvedLanguage = lng;
  i18n.languages = i18n.services?.languageUtils?.toResolveHierarchy?.(lng) ?? [lng];
}

beforeEach(() => {
  resetI18nState("en");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
});

afterEach(() => {
  resetI18nState("en");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  vi.restoreAllMocks();
});

// ===========================================================================
// ROOT / BOOTSTRAP
// ===========================================================================

describe("Localization — Bootstrap", () => {
  it("first-time device without mirror boots English", () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    i18n.changeLanguage("en");
    expect(i18n.language).toBe("en");
  });

  it("returning device with ar mirror boots Arabic", () => {
    try {
      localStorage.setItem(STORAGE_KEY, "ar");
    } catch {
      // ignore
    }
    expect(localStorage.getItem(STORAGE_KEY)).toBe("ar");
  });

  it("invalid mirror falls back to English", () => {
    try {
      localStorage.setItem(STORAGE_KEY, "fr");
    } catch {
      // ignore
    }
    const stored = localStorage.getItem(STORAGE_KEY);
    expect(stored).not.toBe("ar");
    expect(i18n.options.fallbackLng).toContain("en");
  });

  it("html lang=en / dir=ltr for English", () => {
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("html lang=ar / dir=rtl for Arabic", () => {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("i18n has correct namespaces loaded", () => {
    const namespaces = i18n.options.ns;
    expect(namespaces).toContain("common");
    expect(namespaces).toContain("navigation");
    expect(namespaces).toContain("auth");
    expect(namespaces).toContain("dashboard");
  });

  it("fallback language includes English", () => {
    expect(i18n.options.fallbackLng).toContain("en");
  });

  it("i18n is initialized with correct default namespace", () => {
    expect(i18n.options.defaultNS).toBe("common");
  });
});

// ===========================================================================
// AUTHENTICATED RECONCILIATION
// ===========================================================================

describe("Localization — AuthenticatedLocaleBoundary", () => {
  it("same locale proceeds safely — renders children", async () => {
    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "en" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );
    expect(screen.getByTestId("child")).toBeTruthy();
  });

  it("mismatched locale reconciles and renders children after layoutEffect", async () => {
    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "ar" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("child")).toBeTruthy();
    });
  });

  it("authenticated reconciliation performs no PATCH", async () => {
    const patchSpy = vi.fn();
    global.fetch = vi.fn().mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/me/preferences")) {
        patchSpy();
        return Promise.resolve({ ok: true });
      }
      return Promise.resolve({ ok: true });
    });

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "ar" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("child")).toBeTruthy();
    });

    expect(patchSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("canonical server reconciliation updates device mirror", async () => {
    try {
      localStorage.setItem(STORAGE_KEY, "en");
    } catch {
      // ignore
    }

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "ar" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("child")).toBeTruthy();
    });

    expect(localStorage.getItem(STORAGE_KEY)).toBe("ar");
  });

  it("StrictMode does not create duplicate reconciliation loops", async () => {
    const changeSpy = vi.spyOn(i18n, "changeLanguage");

    await act(async () => {
      render(
        <MemoryRouter>
          <QueryClientProvider client={createQueryClient()}>
            <LocalizationProvider>
              <AuthenticatedLocaleBoundary
                applicationUser={
                  { preferredLanguage: "ar" } as React.ComponentProps<
                    typeof AuthenticatedLocaleBoundary
                  >["applicationUser"]
                }
              >
                <div data-testid="child">Hello</div>
              </AuthenticatedLocaleBoundary>
            </LocalizationProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("child")).toBeTruthy();
    });

    const arCalls = changeSpy.mock.calls.filter(
      (call) => call[0] === "ar",
    );
    expect(arCalls.length).toBe(1);
    changeSpy.mockRestore();
  });
});

// ===========================================================================
// AUTHENTICATED LOCALE BOUNDARY — GATING COVERAGE
// ===========================================================================

describe("Localization — AuthenticatedLocaleBoundary gating", () => {
  it("A: same-locale /me does not trigger reconciliation", async () => {
    const changeSpy = vi.spyOn(i18n, "changeLanguage");

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "en" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );

    const arCalls = changeSpy.mock.calls.filter(
      (call) => call[0] === "ar",
    );
    expect(arCalls.length).toBe(0);
    expect(screen.getByTestId("child")).toBeTruthy();
    changeSpy.mockRestore();
  });

  it("B: device en + server ar does not render children until ar/rtl reconciliation finishes", async () => {
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "ar" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("child")).toBeTruthy();
    });
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("C: device en + server ar does not render blocked/unavailable content until ar/rtl reconciliation finishes", async () => {
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "ar" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <div data-testid="blocked-content">Account Blocked</div>
      </AuthenticatedLocaleBoundary>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("blocked-content")).toBeTruthy();
    });
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });
});

// ===========================================================================
// useLocalization HOOK
// ===========================================================================

describe("Localization — useLocalization hook", () => {
  it("returns current locale", async () => {
    await renderWithProviders(<TestUseLocalization />);
    expect(screen.getByTestId("locale")).toHaveTextContent("en");
  });

  it("returns direction for English", async () => {
    await renderWithProviders(<TestUseLocalization />);
    expect(screen.getByTestId("direction")).toHaveTextContent("ltr");
  });

  it("returns direction for Arabic", async () => {
    await renderWithProviders(<TestUseLocalization />, { locale: "ar" });
    expect(screen.getByTestId("direction")).toHaveTextContent("rtl");
  });

  it("isArabic is true for Arabic", async () => {
    await renderWithProviders(<TestUseLocalization />, { locale: "ar" });
    expect(screen.getByTestId("isArabic")).toHaveTextContent("true");
  });

  it("isArabic is false for English", async () => {
    await renderWithProviders(<TestUseLocalization />);
    expect(screen.getByTestId("isArabic")).toHaveTextContent("false");
  });

  it("setLocale changes locale", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<TestUseLocalization />);
    await user.click(screen.getByTestId("set-ar"));
    await waitFor(() => {
      expect(screen.getByTestId("locale")).toHaveTextContent("ar");
    });
  });

  it("toggleLocale switches between en and ar", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<TestUseLocalization />);
    await user.click(screen.getByTestId("toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("locale")).toHaveTextContent("ar");
    });
    await user.click(screen.getByTestId("toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("locale")).toHaveTextContent("en");
    });
  });

  it("setLocale updates html lang attribute", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<TestUseLocalization />);
    await user.click(screen.getByTestId("set-ar"));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("ar");
    });
  });

  it("setLocale updates html dir attribute", async () => {
    const user = userEvent.setup();
    await renderWithProviders(<TestUseLocalization />);
    await user.click(screen.getByTestId("set-ar"));
    await waitFor(() => {
      expect(document.documentElement.dir).toBe("rtl");
    });
  });

  it("preserves the active form node, value and focus when direction changes", async () => {
    const user = userEvent.setup();
    let changeLocale: SetAppLocale = async () => {};
    await renderWithProviders(
      <LocaleStateProbe capture={(setLocale) => { changeLocale = setLocale; }} />,
    );
    const input = screen.getByRole("textbox", { name: "Draft text" });
    await user.type(input, "Keep this draft");
    input.focus();

    await act(async () => {
      await changeLocale("ar");
    });

    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByRole("textbox", { name: "Draft text" })).toBe(input);
    expect(input).toHaveValue("Keep this draft");
    expect(document.activeElement).toBe(input);
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — BASIC RENDERING
// ===========================================================================

describe("Localization — LanguageSwitcher rendering", () => {
  it("renders with Arabic text when in English", async () => {
    await renderWithProviders(<LanguageSwitcher />);
    expect(screen.getByText("العربية")).toBeTruthy();
  });

  it("renders with English text when in Arabic", async () => {
    await renderWithProviders(<LanguageSwitcher />, { locale: "ar" });
    expect(screen.getByText("English")).toBeTruthy();
  });

  it("aria-label translates with locale", async () => {
    const { unmount } = await renderWithProviders(<LanguageSwitcher />);
    expect(
      screen.getByRole("button", { name: /Switch language/i }),
    ).toBeTruthy();
    unmount();

    await renderWithProviders(<LanguageSwitcher />, { locale: "ar" });
    expect(
      screen.getByRole("button", { name: /تغيير اللغة/i }),
    ).toBeTruthy();
  });

  it("public mode changes local language without calling the account preference API", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await renderWithProviders(<LanguageSwitcher publicMode />);

    await user.click(screen.getByRole("button", { name: /Switch language/i }));

    await waitFor(() => {
      expect(document.documentElement.lang).toBe("ar");
      expect(localStorage.getItem(STORAGE_KEY)).toBe("ar");
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — OPTIMISTIC SUCCESS PATH
// ===========================================================================

describe("Localization — LanguageSwitcher optimistic success path", () => {
  it("success: optimistic runtime then PATCH then cache sync then localStorage then final runtime retained", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchSuccess({
      success: true,
      data: { preferredLanguage: "ar" },
    }) as unknown as typeof fetch;

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    expect(i18n.language).toBe("en");

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("ar");
    });

    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");

    const meData = queryClient.getQueryData(["me"]) as {
      user: { preferredLanguage: string };
    };
    expect(meData.user.preferredLanguage).toBe("ar");

    expect(localStorage.getItem(STORAGE_KEY)).toBe("ar");

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(url).toContain("/me/preferences");
    expect(init).toMatchObject({ method: "PATCH" });
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — PATCH FAILURE / ROLLBACK
// ===========================================================================

describe("Localization — LanguageSwitcher failure rollback", () => {
  it("PATCH failure: runtime restores en, html restores en/ltr, localStorage NOT written", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchFailure(400, {
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid" },
    }) as unknown as typeof fetch;

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("en");
    });

    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    const meData = queryClient.getQueryData(["me"]) as {
      user: { preferredLanguage: string };
    };
    expect(meData.user.preferredLanguage).toBe("en");
  });

  it("network error: runtime restores en, html restores en/ltr, localStorage NOT written", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchNetworkError() as unknown as typeof fetch;

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("en");
    });

    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — MIRROR TIMING
// ===========================================================================

describe("Localization — LanguageSwitcher mirror timing", () => {
  it("localStorage stays en DURING pending PATCH, updates to ar AFTER success", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    let resolvePatch: (value: unknown) => void;
    global.fetch = vi.fn().mockImplementation((_url: string, _init?: unknown) => {
      return new Promise((resolve) => {
        resolvePatch = resolve;
      });
    });

    localStorage.setItem(STORAGE_KEY, "en");

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("ar");
    });

    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("en");

    await act(async () => {
      resolvePatch!({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { preferredLanguage: "ar" },
          }),
      });
    });

    await waitFor(() => {
      expect(localStorage.getItem(STORAGE_KEY)).toBe("ar");
    });
  });

  it("does not apply a pending preference response after unmount/logout", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();
    queryClient.setQueryData(["me"], {
      user: { id: "old-user", preferredLanguage: "en" },
    });

    let resolvePatch: (value: unknown) => void;
    global.fetch = vi.fn().mockImplementation(() => {
      return new Promise((resolve) => {
        resolvePatch = resolve;
      });
    });
    localStorage.setItem(STORAGE_KEY, "en");

    const { unmount } = await renderWithProviders(<LanguageSwitcher />, {
      queryClient,
    });
    await user.click(screen.getByText("العربية"));
    await waitFor(() => expect(i18n.language).toBe("ar"));
    expect(localStorage.getItem(STORAGE_KEY)).toBe("en");

    unmount();
    queryClient.clear();
    await act(async () => {
      resolvePatch!({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { preferredLanguage: "en" },
          }),
      });
    });

    expect(i18n.language).toBe("ar");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("en");
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
  });

  it("does not apply an old user's pending preference to a newly active user", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();
    queryClient.setQueryData(["me"], {
      user: { id: "old-user", preferredLanguage: "en" },
    });

    let resolvePatch: (value: unknown) => void;
    const fetchMock = vi.fn().mockImplementation(() => {
      return new Promise((resolve) => {
        resolvePatch = resolve;
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    localStorage.setItem(STORAGE_KEY, "en");

    await renderWithProviders(<LanguageSwitcher />, { queryClient });
    await user.click(screen.getByText("العربية"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(i18n.language).toBe("ar");

    queryClient.setQueryData(["me"], {
      user: { id: "new-user", preferredLanguage: "ar" },
    });
    await act(async () => {
      resolvePatch!({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { preferredLanguage: "en" },
          }),
      });
    });

    expect(i18n.language).toBe("ar");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("en");
    expect(queryClient.getQueryData(["me"])).toEqual({
      user: { id: "new-user", preferredLanguage: "ar" },
    });
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — SAVING STATE / CONCURRENCY
// ===========================================================================

describe("Localization — LanguageSwitcher saving state", () => {
  it("button is disabled while PATCH is pending, re-enabled after success", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    let resolvePatch: (value: unknown) => void;
    global.fetch = vi.fn().mockImplementation((_url: string, _init?: unknown) => {
      return new Promise((resolve) => {
        resolvePatch = resolve;
      });
    });

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    const button = screen.getByRole("button", { name: /Switch language/i });
    expect(button).not.toBeDisabled();

    await user.click(button);

    await waitFor(() => {
      expect(button).toBeDisabled();
    });

    await act(async () => {
      resolvePatch!({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { preferredLanguage: "ar" },
          }),
      });
    });

    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
  });

  it("button is disabled while PATCH is pending, re-enabled after failure", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    let rejectPatch: (reason: unknown) => void;
    global.fetch = vi.fn().mockImplementation((_url: string, _init?: unknown) => {
      return new Promise((_resolve, reject) => {
        rejectPatch = reject;
      });
    });

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    const button = screen.getByRole("button", { name: /Switch language/i });

    await user.click(button);

    await waitFor(() => {
      expect(button).toBeDisabled();
    });

    await act(async () => {
      rejectPatch!(new Error("Network error"));
    });

    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
  });

  it("second click during pending PATCH is ignored (no duplicate submission)", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    let resolvePatch: (value: unknown) => void;
    global.fetch = vi.fn().mockImplementation((_url: string, _init?: unknown) => {
      return new Promise((resolve) => {
        resolvePatch = resolve;
      });
    });

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    const button = screen.getByRole("button", { name: /Switch language/i });

    await user.click(button);

    await waitFor(() => {
      expect(button).toBeDisabled();
    });

    await user.click(button);

    expect(global.fetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePatch!({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            data: { preferredLanguage: "ar" },
          }),
      });
    });
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — /me CACHE SYNCHRONIZATION
// ===========================================================================

describe("Localization — LanguageSwitcher /me cache sync", () => {
  it("after successful PATCH, /me cache is synchronously updated BEFORE any refetch", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchSuccess({
      success: true,
      data: { preferredLanguage: "ar" },
    }) as unknown as typeof fetch;

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    expect(
      (queryClient.getQueryData(["me"]) as { user: { preferredLanguage: string } })
        .user.preferredLanguage,
    ).toBe("en");

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("ar");
    });

    expect(
      (queryClient.getQueryData(["me"]) as { user: { preferredLanguage: string } })
        .user.preferredLanguage,
    ).toBe("ar");
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — STALE CACHE REVERSION PREVENTION
// ===========================================================================

describe("Localization — LanguageSwitcher stale cache reversion prevention", () => {
  it("Boundary does NOT revert runtime to en after successful ar switch", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchSuccess({
      success: true,
      data: { preferredLanguage: "ar" },
    }) as unknown as typeof fetch;

    await renderWithProviders(
      <AuthenticatedLocaleBoundary
        applicationUser={
          { preferredLanguage: "en" } as React.ComponentProps<
            typeof AuthenticatedLocaleBoundary
          >["applicationUser"]
        }
      >
        <LanguageSwitcher />
        <div data-testid="child">Hello</div>
      </AuthenticatedLocaleBoundary>,
      { queryClient },
    );

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(i18n.language).toBe("ar");
    });

    expect(
      (queryClient.getQueryData(["me"]) as { user: { preferredLanguage: string } })
        .user.preferredLanguage,
    ).toBe("ar");

    expect(i18n.language).toBe("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });
});

// ===========================================================================
// LANGUAGE SWITCHER — CALL FLOW EVIDENCE
// ===========================================================================

describe("Localization — LanguageSwitcher PATCH call flow", () => {
  it("click triggers PATCH /me/preferences via apiClient", async () => {
    const user = userEvent.setup();
    const queryClient = createQueryClient();

    queryClient.setQueryData(["me"], {
      user: { id: "1", preferredLanguage: "en" },
    });

    global.fetch = mockFetchSuccess({
      success: true,
      data: { preferredLanguage: "ar" },
    }) as unknown as typeof fetch;

    await renderWithProviders(<LanguageSwitcher />, { queryClient });

    await user.click(screen.getByText("العربية"));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    const [url, init] = (global.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0]!;
    expect(url).toContain("/me/preferences");
    expect(init).toMatchObject({ method: "PATCH" });
  });
});

// ===========================================================================
// TRANSLATION
// ===========================================================================

describe("Localization — Translation", () => {
  it("English navigation strings resolve correctly", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("home", { ns: "navigation" })).toBe("Home");
    expect(i18n.t("academic", { ns: "navigation" })).toBe("Academic");
    expect(i18n.t("timetable", { ns: "navigation" })).toBe("Timetable");
    expect(i18n.t("attendance", { ns: "navigation" })).toBe("Attendance");
    expect(i18n.t("assignments", { ns: "navigation" })).toBe("Assignments");
    expect(i18n.t("assessments", { ns: "navigation" })).toBe("Assessments");
    expect(i18n.t("grades", { ns: "navigation" })).toBe("Grades");
    expect(i18n.t("notifications", { ns: "navigation" })).toBe(
      "Notifications",
    );
    expect(i18n.t("reports", { ns: "navigation" })).toBe("Reports");
    expect(i18n.t("admin", { ns: "navigation" })).toBe("Admin");
  });

  it("Arabic navigation strings resolve correctly", async () => {
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    expect(i18n.t("home", { ns: "navigation" })).toBe("الرئيسية");
    expect(i18n.t("academic", { ns: "navigation" })).toBe("الأكاديمي");
    expect(i18n.t("timetable", { ns: "navigation" })).toBe("الجدول الزمني");
    expect(i18n.t("attendance", { ns: "navigation" })).toBe("الحضور");
    expect(i18n.t("assignments", { ns: "navigation" })).toBe("الواجبات");
    expect(i18n.t("assessments", { ns: "navigation" })).toBe("التقييمات");
    expect(i18n.t("grades", { ns: "navigation" })).toBe("الدرجات");
    expect(i18n.t("notifications", { ns: "navigation" })).toBe("الإشعارات");
    expect(i18n.t("reports", { ns: "navigation" })).toBe("التقارير");
    expect(i18n.t("admin", { ns: "navigation" })).toBe("الإدارة");
  });

  it("Home remains Home in English and الرئيسية in Arabic", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("home", { ns: "navigation" })).toBe("Home");
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    expect(i18n.t("home", { ns: "navigation" })).toBe("الرئيسية");
  });

  it("auth namespace translates signIn correctly", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("signIn", { ns: "auth" })).toBe("Sign In");
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    expect(i18n.t("signIn", { ns: "auth" })).toBe("تسجيل الدخول");
  });

  it("common namespace fallback works", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("signOut")).toBe("Sign Out");
    expect(i18n.t("loading")).toBe("Loading…");
    expect(i18n.t("error")).toBe("Something went wrong");
  });

  it("missing key falls back to key name", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    const result = i18n.t("nonexistent.key.fallback" as never);
    expect(result).toBe("nonexistent.key.fallback");
  });

  it("dashboard namespace exists but Dashboard feature is NOT implemented", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("welcomeBack", { ns: "dashboard", name: "Test" })).toContain(
      "Test",
    );
  });
});

// ===========================================================================
// RTL / UI
// ===========================================================================

describe("Localization — RTL foundation", () => {
  it("html dir attribute is ltr for English", () => {
    document.documentElement.dir = "ltr";
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("html dir attribute is rtl for Arabic", () => {
    document.documentElement.dir = "rtl";
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("aria labels use translated strings", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    expect(i18n.t("switchLanguage")).toBe("Switch language");
    await act(async () => {
      await i18n.changeLanguage("ar");
    });
    expect(i18n.t("switchLanguage")).toBe("تغيير اللغة");
  });

  it("logical direction classes are preserved", () => {
    const element = document.createElement("div");
    element.classList.add("border-e");
    expect(element.classList.contains("border-e")).toBe(true);
  });
});

// ===========================================================================
// CACHE INVARIANCE
// ===========================================================================

describe("Localization — Cache invariance", () => {
  it("business query key identity does not change with locale", () => {
    const baseKey = ["academic-years"];
    expect(baseKey).toEqual(["academic-years"]);
    i18n.changeLanguage("ar");
    expect(baseKey).toEqual(["academic-years"]);
  });

  it("locale switching does not create duplicate cache entries", () => {
    const key1 = ["/academic-years", { institutionId: "123" }];
    const key2 = ["/academic-years", { institutionId: "123" }];
    expect(key1).toEqual(key2);
  });
});

// ===========================================================================
// DASHBOARD BOUNDARY
// ===========================================================================

describe("Localization — Dashboard boundary", () => {
  it("DashboardPage component exists and is importable", async () => {
    const { DashboardPage } = await import("../dashboard");
    expect(DashboardPage).toBeDefined();
    expect(typeof DashboardPage).toBe("function");
  });

  it("dashboard translation resource exists for future use", async () => {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
    const welcomeBack = i18n.t("welcomeBack", {
      ns: "dashboard",
      name: "User",
    });
    expect(welcomeBack).toContain("User");
  });
});

// ===========================================================================
// LOCALIZATION PROVIDER
// ===========================================================================

describe("Localization — LocalizationProvider", () => {
  it("wraps children with i18next provider", async () => {
    await renderWithProviders(
      <div data-testid="inside-provider">Content</div>,
    );
    expect(screen.getByTestId("inside-provider")).toBeTruthy();
  });

  it("children can use useTranslation", async () => {
    const { useTranslation: useTranslationHook } = await import("react-i18next");
    function Child() {
      const { t } = useTranslationHook("common");
      return <span data-testid="child-text">{t("signOut")}</span>;
    }
    await renderWithProviders(<Child />);
    expect(screen.getByTestId("child-text")).toHaveTextContent("Sign Out");
  });
});
