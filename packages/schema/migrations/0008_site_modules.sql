CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_votes" (
	"household_id" uuid NOT NULL,
	"normalized_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "song_votes_household_id_normalized_key_pk" PRIMARY KEY("household_id","normalized_key")
);
--> statement-breakpoint
ALTER TABLE "content_sections" ADD COLUMN "sort_order" integer;--> statement-breakpoint
ALTER TABLE "content_sections" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "song_votes" ADD CONSTRAINT "song_votes_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "song_votes_key_idx" ON "song_votes" USING btree ("normalized_key");