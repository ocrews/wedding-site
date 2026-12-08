ALTER TABLE "game_progress" ADD COLUMN "chickens" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "game_progress" ADD COLUMN "chicken_ms" integer DEFAULT 0 NOT NULL;