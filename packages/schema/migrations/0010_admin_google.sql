ALTER TABLE "admin_users" ALTER COLUMN "github_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "admin_users" ADD CONSTRAINT "admin_users_google_sub_unique" UNIQUE("google_sub");--> statement-breakpoint
ALTER TABLE "admin_users" ADD CONSTRAINT "admin_users_one_identity" CHECK (("admin_users"."github_user_id" is null) <> ("admin_users"."google_sub" is null));