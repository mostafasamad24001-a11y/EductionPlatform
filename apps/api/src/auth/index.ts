export { parseBearerToken } from "./bearer-parse.js";
export { verifySupabaseAccessToken } from "./jwt-verify.js";
export type { VerifiedSupabaseIdentity } from "./jwt-verify.js";
export {
  verifyLocalToken,
  createLocalToken,
  isLocalAuthMode,
  isSupabaseAuthMode,
  isNoAuthMode,
  LOCAL_PERSONA_ALLOWLIST,
  LOCAL_DEMO_IDENTITIES,
  getDemoIdentity,
} from "./local-strategy.js";
export type { LocalVerifiedIdentity } from "./local-strategy.js";
export { AuthMissingTokenError, AuthInvalidTokenError, AuthTokenExpiredError, AuthLocalNonLoopbackError } from "./local-errors.js";
export { AuthLocalModeError, AuthLocalInProductionError, AuthPersonaNotAllowedError } from "./local-errors.js";
export { SessionExpiredError, CsrfInvalidError } from "./session-errors.js";
export { LocalRefreshStore, DEFAULT_REFRESH_TTL_MS } from "./refresh-store.js";
export type { RefreshSession, IssuedRefreshToken } from "./refresh-store.js";
export {
  LocalAuthProvider,
  SupabaseAuthProvider,
  createAuthProvider,
} from "./auth-provider.js";
export type {
  AuthProvider,
  SessionAuthProvider,
  AuthSessionIdentity,
  VerifiedAuthIdentity,
  IssuedAccessToken,
  IssuedSession,
} from "./auth-provider.js";
export { authSessionRoutes } from "./auth-session.routes.js";
export type { AuthSessionRouteOptions } from "./auth-session.routes.js";
export { assertLoopback, isLoopbackAddress } from "./loopback.js";
export { assertCsrfToken } from "./csrf.js";
export {
  setSessionCookies,
  clearSessionCookies,
  newCsrfToken,
  csrfMatches,
} from "./session-cookie.js";
