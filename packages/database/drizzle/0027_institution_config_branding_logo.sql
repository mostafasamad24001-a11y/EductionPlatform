ALTER TABLE "institution_configs" ADD COLUMN "logo_object_key" text;--> statement-breakpoint
ALTER TABLE "institution_configs" ADD COLUMN "logo_content_type" text;--> statement-breakpoint
ALTER TABLE "institution_configs" ADD COLUMN "logo_byte_size" integer;--> statement-breakpoint
ALTER TABLE "institution_configs" ADD CONSTRAINT "institution_configs_logo_ck" CHECK (("institution_configs"."logo_object_key" IS NULL AND "institution_configs"."logo_content_type" IS NULL AND "institution_configs"."logo_byte_size" IS NULL)
          OR ("institution_configs"."logo_object_key" IS NOT NULL
              AND "institution_configs"."logo_content_type" IN ('image/png','image/jpeg','image/webp')
              AND "institution_configs"."logo_byte_size" > 0
              AND "institution_configs"."logo_byte_size" <= 2097152));