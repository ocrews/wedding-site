CREATE TABLE "story_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"scene" text,
	"video_bytes" integer,
	"caption" text NOT NULL,
	"seconds" smallint DEFAULT 8 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "story_pages_seconds" CHECK ("story_pages"."seconds" between 3 and 30),
	CONSTRAINT "story_pages_caption_length" CHECK (length("story_pages"."caption") between 1 and 300),
	CONSTRAINT "story_pages_picture" CHECK ("story_pages"."scene" is not null or "story_pages"."video_bytes" is not null)
);
--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "simple_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "story_watched_at" timestamp with time zone;--> statement-breakpoint
-- Placeholder pages (generic text, replaced in Admin → Story; nothing real lives in the repo).
INSERT INTO "story_pages" ("sort_order", "scene", "caption", "seconds") VALUES
  (0, 'fireside', 'Come in, come in… pull up a chair by the fire. Let me tell you a story about two people I know rather well.', 9),
  (1, 'cafe', '[Placeholder] It all started at a little café, under a string of lights…', 8),
  (2, 'cafe', '[Placeholder] One of them ordered the last cinnamon roll. The other pretended not to mind.', 8),
  (3, 'roadtrip', '[Placeholder] Before long they were sharing snacks on long drives to nowhere in particular.', 8),
  (4, 'home', '[Placeholder] They found a little place to call home, and filled it with laughter.', 8),
  (5, 'proposal', '[Placeholder] And one evening, a question was asked… and the answer was yes.', 9),
  (6, 'tent', 'So now the lanterns are going up under the big tent… and you, my friend, are invited.', 9);
