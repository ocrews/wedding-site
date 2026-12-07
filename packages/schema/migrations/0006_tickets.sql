CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"context" jsonb,
	"status" text DEFAULT 'open' NOT NULL,
	"admin_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "tickets_category" CHECK ("tickets"."category" in ('site', 'rsvp', 'game', 'login', 'other')),
	CONSTRAINT "tickets_status" CHECK ("tickets"."status" in ('open', 'resolved')),
	CONSTRAINT "tickets_description_length" CHECK (length("tickets"."description") between 5 and 2000),
	CONSTRAINT "tickets_note_length" CHECK ("tickets"."admin_note" is null or length("tickets"."admin_note") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tickets_status_idx" ON "tickets" USING btree ("status","created_at");