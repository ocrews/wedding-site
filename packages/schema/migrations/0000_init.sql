CREATE TYPE "public"."actor_type" AS ENUM('guest', 'admin', 'system');--> statement-breakpoint
CREATE TYPE "public"."age_group" AS ENUM('adult', 'child');--> statement-breakpoint
CREATE TYPE "public"."code_status" AS ENUM('active', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."content_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TYPE "public"."guest_kind" AS ENUM('invited', 'extra');--> statement-breakpoint
CREATE TYPE "public"."rsvp_source" AS ENUM('web', 'game', 'admin');--> statement-breakpoint
CREATE TYPE "public"."song_kind" AS ENUM('dj', 'karaoke');--> statement-breakpoint
CREATE TYPE "public"."song_singer" AS ENUM('me', 'us', 'couple');--> statement-breakpoint
CREATE TYPE "public"."song_status" AS ENUM('pending', 'approved', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('public', 'household');--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"github_user_id" bigint NOT NULL,
	"github_login" text,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "admin_users_github_user_id_unique" UNIQUE("github_user_id")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" text,
	"entity" text NOT NULL,
	"entity_id" text,
	"action" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"request_id" text
);
--> statement-breakpoint
CREATE TABLE "content_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"section_key" text NOT NULL,
	"type" text NOT NULL,
	"visibility" "visibility" DEFAULT 'public' NOT NULL,
	"body" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_sections" (
	"key" text PRIMARY KEY NOT NULL,
	"status" "content_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text,
	"kind" "guest_kind" DEFAULT 'invited' NOT NULL,
	"age_group" "age_group" DEFAULT 'adult' NOT NULL,
	"email" text,
	"dietary" text,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guests_first_name_nonempty" CHECK (length(trim("guests"."first_name")) > 0),
	CONSTRAINT "guests_email_format" CHECK ("guests"."email" is null or "guests"."email" ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
	CONSTRAINT "guests_dietary_length" CHECK ("guests"."dietary" is null or length("guests"."dietary") <= 500)
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"greeting" text NOT NULL,
	"max_extra_guests" smallint DEFAULT 0 NOT NULL,
	"code_digest" "bytea",
	"code_ciphertext" "bytea",
	"code_status" "code_status" DEFAULT 'active' NOT NULL,
	"code_issued_at" timestamp with time zone,
	"slip_printed_at" timestamp with time zone,
	"mailed_at" timestamp with time zone,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "households_max_extra_guests_range" CHECK ("households"."max_extra_guests" between 0 and 5),
	CONSTRAINT "households_label_nonempty" CHECK (length(trim("households"."label")) > 0),
	CONSTRAINT "households_code_pair" CHECK (("households"."code_digest" is null) = ("households"."code_ciphertext" is null))
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"household_id" uuid NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"status_code" smallint NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_household_id_key_pk" PRIMARY KEY("household_id","key")
);
--> statement-breakpoint
CREATE TABLE "rsvps" (
	"guest_id" uuid PRIMARY KEY NOT NULL,
	"attending" boolean NOT NULL,
	"source" "rsvp_source" DEFAULT 'web' NOT NULL,
	"responded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "song_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"guest_id" uuid,
	"kind" "song_kind" NOT NULL,
	"title" text NOT NULL,
	"artist" text NOT NULL,
	"normalized_key" text NOT NULL,
	"singer" "song_singer",
	"dedication" text,
	"status" "song_status" DEFAULT 'pending' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "song_requests_karaoke_singer" CHECK ("song_requests"."kind" <> 'karaoke' or "song_requests"."singer" is not null),
	CONSTRAINT "song_requests_lengths" CHECK (length("song_requests"."title") between 1 and 200 and length("song_requests"."artist") between 1 and 200 and ("song_requests"."dedication" is null or length("song_requests"."dedication") <= 280))
);
--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_section_key_content_sections_key_fk" FOREIGN KEY ("section_key") REFERENCES "public"."content_sections"("key") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsvps" ADD CONSTRAINT "rsvps_guest_id_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_requests" ADD CONSTRAINT "song_requests_household_id_households_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_requests" ADD CONSTRAINT "song_requests_guest_id_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "content_items_section_idx" ON "content_items" USING btree ("section_key","sort_order");--> statement-breakpoint
CREATE INDEX "guests_household_idx" ON "guests" USING btree ("household_id");--> statement-breakpoint
CREATE UNIQUE INDEX "households_code_digest_key" ON "households" USING btree ("code_digest");--> statement-breakpoint
CREATE INDEX "idempotency_keys_created_idx" ON "idempotency_keys" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "song_requests_household_idx" ON "song_requests" USING btree ("household_id");--> statement-breakpoint
CREATE INDEX "song_requests_kind_key_idx" ON "song_requests" USING btree ("kind","normalized_key");