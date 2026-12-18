/**
 * Development uses the active local origin for the reset screen.
 * Production omits redirectTo so Supabase Auth uses its operator-configured
 * Site URL/allowlist instead of trusting the browser's current hostname.
 */
export function resolvePasswordResetRedirect(
  isProduction: boolean,
  currentOrigin: string,
): string | undefined {
  if (isProduction) return undefined;
  return new URL("/reset-password", currentOrigin).toString();
}
