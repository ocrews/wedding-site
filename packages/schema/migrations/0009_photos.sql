CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid,
	"credit" text NOT NULL,
	"caption" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "photos_status" CHECK ("photos"."status" in ('pending', 'approved', 'hidden')),
	CONSTRAINT "photos_caption_length" CHECK ("photos"."caption" is null or length("photos"."caption") <= 140),
	CONSTRAINT "photos_credit_length" CHECK (length("photos"."credit") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_status_idx" ON "photos" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "photos_household_idx" ON "photos" USING btree ("household_id");