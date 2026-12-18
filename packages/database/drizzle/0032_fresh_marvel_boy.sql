CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"institution_id" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"description" text,
	"category" text DEFAULT 'institution_closure',
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"academic_year_id" uuid,
	"term_id" uuid,
	"created_by_membership_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holidays_category_check" CHECK ("holidays"."category" IN ('institution_closure', 'academic_break', 'instructional_exception')),
	CONSTRAINT "holidays_date_range_check" CHECK ("holidays"."start_date" <= "holidays"."end_date"),
	CONSTRAINT "holidays_name_not_empty_check" CHECK (char_length("holidays"."name") >= 1),
	CONSTRAINT "holidays_term_requires_year_check" CHECK ("holidays"."term_id" IS NULL OR "holidays"."academic_year_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_institution_year_fk" FOREIGN KEY ("institution_id","academic_year_id") REFERENCES "public"."academic_years"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_institution_term_fk" FOREIGN KEY ("institution_id","term_id") REFERENCES "public"."academic_terms"("institution_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_created_by_fk" FOREIGN KEY ("created_by_membership_id") REFERENCES "public"."institution_memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "holidays_institution_name_range_key" ON "holidays" USING btree ("institution_id","name","start_date","end_date");--> statement-breakpoint
CREATE INDEX "holidays_institution_start_idx" ON "holidays" USING btree ("institution_id","start_date");--> statement-breakpoint
CREATE INDEX "holidays_institution_end_idx" ON "holidays" USING btree ("institution_id","end_date");--> statement-breakpoint
CREATE INDEX "holidays_institution_academic_year_idx" ON "holidays" USING btree ("institution_id","academic_year_id");--> statement-breakpoint
CREATE INDEX "holidays_institution_term_idx" ON "holidays" USING btree ("institution_id","term_id");