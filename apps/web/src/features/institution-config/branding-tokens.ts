/**
 * Deterministic contrast helper using standard relative-luminance logic.
 *
 * Given a brand surface colour, pick the best foreground from a
 * practically-limited black/white set. No dependency required; produces the
 * same answer on client and server.
 */

export function hexToRelativeLuminance(hex: string): number {
  const raw = hex.replace("#", "");
  const r = Number.parseInt(raw.slice(0, 2), 16) / 255;
  const g = Number.parseInt(raw.slice(2, 4), 16) / 255;
  const b = Number.parseInt(raw.slice(4, 6), 16) / 255;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function channel(value: number): number {
  return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}

function contrastRatio(a: string, b: string): number {
  const la = hexToRelativeLuminance(a) + 0.05;
  const lb = hexToRelativeLuminance(b) + 0.05;
  return Math.max(la, lb) / Math.min(la, lb);
}

/** Best stable readable foreground on top of `hex`. */
export function brandingForegroundFor(hex: string): "#FFFFFF" | "#111827" {
  const white = contrastRatio(hex, "#FFFFFF");
  const dark = contrastRatio(hex, "#111827");
  return white >= dark ? "#FFFFFF" : "#111827";
}

/**
 * Apply institution branding tokens to the document root. Only defined
 * application-owned custom properties are set — nothing injected or
 * administrator-named reaches the DOM.
 */
export function applyInstitutionBrandTokens(
  primaryColor: string | null,
  secondaryColor: string | null,
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (primaryColor) {
    root.style.setProperty("--institution-brand-primary", primaryColor);
    root.style.setProperty(
      "--institution-brand-primary-foreground",
      brandingForegroundFor(primaryColor),
    );
  }
  if (secondaryColor) {
    root.style.setProperty("--institution-brand-accent", secondaryColor);
    root.style.setProperty(
      "--institution-brand-accent-foreground",
      brandingForegroundFor(secondaryColor),
    );
  }
}

/** Remove institution-specific CSS custom properties back to global defaults. */
export function resetInstitutionBrandTokens(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.removeProperty("--institution-brand-primary");
  root.style.removeProperty("--institution-brand-primary-foreground");
  root.style.removeProperty("--institution-brand-accent");
  root.style.removeProperty("--institution-brand-accent-foreground");
}
