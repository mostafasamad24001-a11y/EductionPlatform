# Web routing, code splitting, and recovery

Authority for how the React app (`apps/web`) splits its bundle, guards its
routes, and recovers from failed route chunks. Implementation lives in
`apps/web/src/app/`; the enforcing tests are `route-architecture.test.ts`,
`route-lazy.test.tsx`, `error-boundaries.test.tsx`, `chunk-recovery.test.ts`,
and `auth-gate.test.tsx`.

## Invariants

1. **Single lazy strategy.** Route pages load through `lazyRouteModule()`
   (`app/route-lazy.ts`), which wraps `React.lazy` + `Suspense`. There is no
   second loading mechanism (no loadable-components, no component-level ad-hoc
   `import()` calls, no `React.lazy(` outside the helper).
2. **One lazy manifest.** All lazy page bindings live in `app/route-pages.ts`;
   each binding is `factory("ExportName")` where `factory` is a
   `lazyRouteModule(() => import("@/features/..."))`. Pages of one feature
   share one dynamic import and therefore one chunk.
3. **Small eager allowlist.** `App.tsx` statically imports only: the auth and
   authorization guards, the authenticated shell, the password-recovery guard,
   and the login page (the unauthenticated entry route, which must render with
   no secondary fetch). Every such import carries a justification comment; the
   allowlist size and contents are asserted by `route-architecture.test.ts`.
4. **Boundary placement.**
   - `RouteBoundary` (Suspense + error boundary, keyed by pathname so
     navigation resets error state) wraps `<Outlet />` in `AppShell` — the
     shell stays mounted while a route chunk loads or fails — and wraps each
     public route element (`/login`, `/forgot-password`, `/reset-password`,
     `/activate`).
   - `AppErrorBoundary` in `main.tsx` sits above every provider and is the
     last-resort fallback for root/provider failures.
5. **Fallbacks expose no internals.** Route and app fallbacks render localized
   copy plus Reload / Go home / Try again controls only — never error objects,
   stack traces, tokens, CSRF values, raw exception paths, or component names.
   Lazy-load failures log safe metadata (export name + error name).
6. **Auth gates protected routes.** `AuthGuard` holds the loading state while
   the session initializes, so a protected route's chunk is not even requested
   until authentication resolves — no flash of protected content.
7. **Responsive layout stays presentation-only.** Tailwind's default `sm`, `md`,
   `lg`, `xl`, and `2xl` breakpoints remain in use; the shell switches from its
   mobile navigation to the desktop sidebar at `md` (48rem / 768px). The
   matching global CSS split is 768px. Responsive views use the same route,
   authorization model, and page state.
8. **Keyboard focus follows page context.** The authenticated shell exposes a
   localized skip link to its single `main` landmark. A pushed/replaced
   pathname change focuses that landmark; query/filter changes and browser
   Back/Forward do not. Modal focus is contained while open, the background is
   inert, Escape follows each dialog's existing close rules, and closing
   restores focus to the element that opened it.
9. **Wide data tables remain operable.** Tables that can scroll horizontally
   are keyboard-focusable; the attendance roster names its scroll region.
   Reduced-motion preferences disable non-essential transitions and animation.
10. **Native Android Back stays inside the one router.** The coordinator records
    only observed React Router location keys and routes; it never constructs a
    second screen stack or pops unrelated WebView history. Active modal owners
    register their existing close action, so Back dismisses the newest overlay
    before navigating. An authenticated cold resource link has a safe home
    fallback; the ordinary root does not force-exit the app.
11. **Native resource links remain parser- and auth-gated.** The one app URL
    listener accepts only the existing custom-scheme resource parser. Cold
    starts replace the launch route; warm links push onto React Router history.
    Events are buffered until the cold-start URL is read, then duplicate
    delivery is ignored. Resource paths still pass through the existing auth,
    tenant, permission, and API checks.
12. **Outgoing links use an explicit scheme policy.** Only HTTPS links use the
    native system browser; plain validated support-email addresses retain the
    OS mail handler. Exact same-origin links use React Router without carrying
    query or fragment data. Other schemes, credentials, malformed URLs, and
    unsupported ports are not rendered as links. Authorized attachment URLs
    remain on their existing private download path.

## Chunk-load recovery

A lazy chunk can fail after a deploy (hashed asset names change) or while
offline. Recovery is conservative and session scoped (`app/chunk-recovery.ts`):

- recognized chunk failure → write the marker `education-template:chunk-recovery`
  (a numeric timestamp only — never auth data) and reload **once**;
- a fresh marker inside the recovery window blocks further reloads and shows
  the stable route fallback — no reload → chunk failure → reload loop;
- offline → no reload, offline fallback;
- a successful dynamic import clears the marker, so a later genuine failure
  can recover again; stale markers expire after the window;
- every application reload goes through `app/reload.ts` (the only caller of
  `window.location.reload()`).

## Adding a route

1. Export the page from `app/route-pages.ts` with `lazyRouteModule(...)`.
2. Keep `App.tsx`'s eager allowlist unchanged unless the new import is a guard
   or layout; justify any addition in a comment.
3. Wrap new public (outside-shell) route elements in `<RouteBoundary>`;
   authenticated routes are already covered by the `AppShell` outlet boundary.

## Verification

```bash
pnpm --filter @education-template/web run typecheck
pnpm --filter @education-template/web run lint
pnpm --filter @education-template/web run test    # includes the architecture suite
pnpm --filter @education-template/web run build   # inspect the emitted chunk list
pnpm local:verify                                 # full local foundation gate
```
