ALTER TABLE "households" DROP CONSTRAINT "households_max_extra_guests_range";--> statement-breakpoint
ALTER TABLE "households" ADD COLUMN "number" integer NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "households_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
CREATE UNIQUE INDEX "households_number_key" ON "households" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "households_label_key" ON "households" USING btree (lower(trim("label")));--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_max_extra_guests_range" CHECK ("households"."max_extra_guests" between 0 and 10);