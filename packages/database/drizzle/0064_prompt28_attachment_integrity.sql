ALTER TABLE "public"."content_attachments"
  ADD COLUMN IF NOT EXISTS "content_sha256" text;

DO $prompt28_content_hash$
BEGIN
  ALTER TABLE "public"."content_attachments"
    ADD CONSTRAINT "content_attachments_sha256_check"
    CHECK ("content_sha256" IS NULL OR "content_sha256" ~ '^[a-f0-9]{64}$');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$prompt28_content_hash$;

ALTER TABLE "public"."support_case_attachments"
  ADD COLUMN IF NOT EXISTS "content_sha256" text;

DO $prompt28_support_hash$
BEGIN
  ALTER TABLE "public"."support_case_attachments"
    ADD CONSTRAINT "support_case_attachments_sha256_check"
    CHECK ("content_sha256" IS NULL OR "content_sha256" ~ '^[a-f0-9]{64}$');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$prompt28_support_hash$;

CREATE UNIQUE INDEX IF NOT EXISTS "assignment_attachments_institution_file_key_unique"
  ON "public"."assignment_attachments" ("institution_id", "file_key");
