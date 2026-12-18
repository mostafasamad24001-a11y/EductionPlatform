import { describe, it, expect } from "vitest";
import {
  brandingForegroundFor,
  hexToRelativeLuminance,
  applyInstitutionBrandTokens,
  resetInstitutionBrandTokens,
} from "./branding-tokens";

describe("hexToRelativeLuminance", () => {
  it("returns 0 for black and 1 for white", () => {
    expect(hexToRelativeLuminance("#000000")).toBeCloseTo(0, 5);
    expect(hexToRelativeLuminance("#FFFFFF")).toBeCloseTo(1, 5);
  });
});

describe("brandingForegroundFor", () => {
  it("prefers light text on dark brand", () => {
    expect(brandingForegroundFor("#1a56db")).toBe("#FFFFFF");
    expect(brandingForegroundFor("#000000")).toBe("#FFFFFF");
  });

  it("prefers dark text on light brand", () => {
    expect(brandingForegroundFor("#ffffff")).toBe("#111827");
    expect(brandingForegroundFor("#0ea5e9")).toBe("#111827");
  });
});

describe("applyInstitutionBrandTokens + resetInstitutionBrandTokens", () => {
  it("sets and removes the four application-owned properties", () => {
    applyInstitutionBrandTokens("#1a56db", null);
    expect(document.documentElement.style.getPropertyValue("--institution-brand-primary")).toBe("#1a56db");
    expect(document.documentElement.style.getPropertyValue("--institution-brand-primary-foreground")).toBe("#FFFFFF");
    resetInstitutionBrandTokens();
    expect(document.documentElement.style.getPropertyValue("--institution-brand-primary")).toBe("");
  });

  it("applies secondary token pair when provided", () => {
    applyInstitutionBrandTokens("#1a56db", "#0ea5e9");
    expect(document.documentElement.style.getPropertyValue("--institution-brand-accent")).toBe("#0ea5e9");
    expect(document.documentElement.style.getPropertyValue("--institution-brand-accent-foreground")).toBe("#111827");
    resetInstitutionBrandTokens();
  });
});
