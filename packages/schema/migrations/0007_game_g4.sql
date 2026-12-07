CREATE TABLE "game_progress" (
	"guest_id" uuid PRIMARY KEY NOT NULL,
	"unlocked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"gnomes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quests" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "game_scores" (
	"guest_id" uuid NOT NULL,
	"game" text NOT NULL,
	"best" integer NOT NULL,
	"plays" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_scores_guest_id_game_pk" PRIMARY KEY("guest_id","game"),
	CONSTRAINT "game_scores_game" CHECK ("game_scores"."game" in ('dance', 'fishing', 'cornhole', 'fireflies', 'trivia')),
	CONSTRAINT "game_scores_best" CHECK ("game_scores"."best" >= 0)
);
--> statement-breakpoint
CREATE TABLE "trivia_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prompt" text NOT NULL,
	"choices" jsonb NOT NULL,
	"answer" smallint NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trivia_answer_range" CHECK ("trivia_questions"."answer" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "game_progress" ADD CONSTRAINT "game_progress_guest_id_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_scores" ADD CONSTRAINT "game_scores_guest_id_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_scores_board_idx" ON "game_scores" USING btree ("game","best");