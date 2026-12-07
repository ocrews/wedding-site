ALTER TABLE "avatars" ADD COLUMN "message_status" text;--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "is_test" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "avatars" ADD CONSTRAINT "avatars_message_status" CHECK ("avatars"."message_status" is null or "avatars"."message_status" in ('pending', 'approved', 'hidden'));