CREATE TABLE "avatars" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guest_id" uuid,
	"couple_slot" smallint,
	"display_name" text,
	"wedding_outfit" text,
	"look" jsonb NOT NULL,
	"message" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "avatars_owner" CHECK (("avatars"."guest_id" is null) <> ("avatars"."couple_slot" is null)),
	CONSTRAINT "avatars_couple_slot_range" CHECK ("avatars"."couple_slot" is null or "avatars"."couple_slot" in (1, 2)),
	CONSTRAINT "avatars_message_length" CHECK ("avatars"."message" is null or length("avatars"."message") <= 280)
);
--> statement-breakpoint
CREATE TABLE "game_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "avatars" ADD CONSTRAINT "avatars_guest_id_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "avatars_guest_key" ON "avatars" USING btree ("guest_id");--> statement-breakpoint
CREATE UNIQUE INDEX "avatars_couple_slot_key" ON "avatars" USING btree ("couple_slot");