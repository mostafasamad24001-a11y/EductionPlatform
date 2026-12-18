# Production private file storage

This guide records the production storage contract. It does not provision a
Supabase project, create a bucket, or copy any credential into the repository.
Local development continues to use the local storage provider and does not
require Supabase.

## Server configuration

- `STORAGE_PROVIDER=supabase` (production rejects local filesystem storage).
- `SUPABASE_URL` must be the HTTPS project origin, without a path, query, or
  credentials.
- `SUPABASE_SERVICE_ROLE_KEY` is a server-only secret. Do not use a `VITE_`
  prefix, place it in a client bundle, or include it in logs.
- `SUPABASE_STORAGE_BUCKET` is optional and defaults to `content`.

The application authorizes the tenant and resource before minting a signed
capability. Database metadata remains canonical; object keys and signed URLs
are not authorization records. Signed read links expire after 15 minutes and
signed write links after 30 minutes. The API does not persist those URLs and
marks capability responses `private, no-store`.

## Private bucket contract

The bucket must remain private, with a 50 MiB per-object limit and the current
content MIME allowlist: PDF, legacy and OOXML Office documents, PNG, JPEG, GIF,
MP3, and WAV. The repository script
`node packages/database/setup-content-storage.mjs` creates or updates only the
configured content bucket and enforces those properties, including
`public: false`. It was not run in this development environment.

If browser uploads are enabled for the production project, configure the
Supabase project's storage CORS rules with only the exact deployed web origins
and the methods/headers required by the signed upload flow. Do not use wildcard
origins. Those production origins have not been selected, so CORS remains an
operator task.

## Retention and reconciliation

Ready academic files remain governed by their content-item lifecycle; archiving
does not trigger a blanket purge. Failed or expired pending uploads retain a
`cleanup_pending` record until the object deletion succeeds. The content service
provides an explicit dry-run-first cleanup operation limited to expired
database-tracked pending uploads; it is not scheduled or exposed to ordinary
users. Support attachments follow the support-message record lifecycle. No
bucket-wide listing, automatic retention purge, or unsourced orphan deletion is
configured. Untracked-object discovery remains an operator reconciliation task
for the selected production project.

Before operating on a production project, verify the provider, private bucket,
allowed MIME types, size limit, exact CORS origins, signed upload/read flow, and
server-only secret handling. No production project, bucket, CORS rule, or secret
was configured or accessed for this task.
