# Web Form Architecture

Authority for how forms in `apps/web` validate input, surface errors, guard
unsaved changes, and integrate with server validation. Complements
[`web-routing-resilience.md`](web-routing-resilience.md) (routing) and the
error-envelope contract produced by `apps/api/src/lib/errors/error-handler.ts`.

## Authority and parity

- `@education-template/shared` zod schemas are the single wire contract. The
  API validates request bodies by parsing those schemas directly, so a client
  form schema that ends in `.pipe(sharedSchema)` cannot drift from the server.
- Client validation is UX-only (fast, friendly messages). Server validation
  stays authoritative; a server `VALIDATION_ERROR` envelope
  (`details: [{path, message}]`, dotted unprefixed paths) is always rendered.
- Feature form schema shape: a raw `z.object` with friendly required messages
  → a `transform` that coerces/maps to the wire shape (add `ctx.addIssue`
  instead of throwing for semantic failures such as ambiguous local times) →
  `.pipe(sharedRequestSchema)`. Output type is the request DTO; the API's
  parse is a second, identical gate.

## Canonical stack (`apps/web/src/lib/forms/`)

| Export | Role |
|---|---|
| `useCanonicalForm` | `useForm` wrapper: `zodResolver(schema)`, `mode: "onSubmit"`, `criteriaMode: "firstError"` |
| `FormInput` / `FormTextarea` / `FormSelect` / `FormCheckbox` / `FieldHint` | Field components: `<label htmlFor>` (plain text, no asterisk), `aria-required` (never native `required`), `aria-invalid`, `aria-describedby` → error `<p role="alert">`, `useId()` ids |
| `FormAlert` | Renders the form-level `root` error message with `role="alert"` |
| `resolveSubmitError` / `applySubmitError` / `setFormRootMessage` | Classify thrown errors: `VALIDATION_ERROR` details → `setError` per field (allowlist-filtered, first dotted segment, ≤50 details) or `root`; status→friendly message map (401/403/404/409/429/5xx/network) |
| `useDirtyNavigationGuard` / `confirmDiscardChanges` | Unsaved-change protection (see below) |

Forms are always `noValidate`; Enter-to-submit works because submit buttons
carry `type="submit"` and Cancel/secondary buttons carry `type="button"`.

## Submit consistency

- Disable submit while `form.formState.isSubmitting || mutation.isPending`;
  await `mutateAsync` inside `handleSubmit` (never `mutate`) so double submits
  are structurally impossible.
- Render mutation failures with `applySubmitError` (field + form level) or
  `setFormRootMessage(form, mapFeatureError(...))` when a feature keeps a
  domain error map (timetable, rooms, session types keep their maps; the map
  output goes to `root`).

## Dirty and close consistency

- Route-level forms: `useDirtyNavigationGuard(isDirty)` arms a `beforeunload`
  prompt. The app uses declarative `<Routes>` (no data router), so there is no
  `useBlocker`; in-app navigation blocking is out of scope by decision.
- Drawers and Cancel buttons: gate `onClose` with `confirmDiscardChanges()`
  when the form is dirty.
- Edit forms reset state per entity id (ref-gated `form.reset`) so refetched
  or sibling entities never inherit stale values.

## When not to use RHF

- **Local array editors** (e.g. `QuestionManagementPage` choice rows): keep
  local state, but the form must still be a real `<form noValidate>` with
  labeled fields, `type="submit"`, a visible guard message for empty input,
  and surfaced server errors via `resolveSubmitError`.
- **Academics forms** (`Academic*Form` + `Academic*Field`): the established
  `safeParse` + field-error map pattern; stays as-is. Same obligations apply:
  `noValidate`, `htmlFor` labels, `aria-invalid`, `role="alert"` errors.

## Tenant defaults and settings writes

- A create form may seed a field from the institution's effective settings.
  `AcademicCohortForm` takes `defaultYearId` and preselects the institution's
  `defaultAcademicYearId` **only** in create mode and **only** when that year
  is present in the loaded list; a ref-gate means a settings response that
  arrives after first paint fills an untouched field but never overwrites a
  value the user already chose.
- Settings writes are plain RHF/mutation flows, but they own more than their
  own form: `PATCH /institution-config` additionally invalidates
  `institutionConfigKeys.effective(institutionId)` so the shell's timezone,
  week start, language rules and support contact refresh with the save.
- Timezone/week-start/locale are consumed through
  `useInstitutionSettings()` / `useInstitutionDateFormatters()` — never by
  reading the admin aggregate (403 for members) or the browser zone.

## Verification

- `pnpm --filter @education-template/web run typecheck`
- `pnpm --filter @education-template/web run test` (form/schema suites live
  next to their features as `*.test.ts(x)`)
- `pnpm lint && pnpm build` from the repository root
