import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { I18nextProvider } from "react-i18next";
import i18n from "@/features/localization/i18n";
import { AboutPlatformPage } from "./AboutPlatformPage";

const permissions = vi.hoisted(() => ({ values: ["support.cases.create"] as string[] }));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    can: (permission: string) => permissions.values.includes(permission),
  }),
}));

function renderPage() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <AboutPlatformPage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe("AboutPlatformPage", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_APP_VERSION", "0.1.0");
    permissions.values = ["support.cases.create"];
    void i18n.changeLanguage("en");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows Campus identity and the real aligned package version", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "About Campus" })).toBeInTheDocument();
    expect(screen.getByText("0.1.0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open support" })).toHaveAttribute("href", "/support");
  });

  it("does not expose a support route when the member lacks its capability", () => {
    permissions.values = [];
    renderPage();
    expect(screen.queryByRole("link", { name: "Open support" })).toBeNull();
  });
});
