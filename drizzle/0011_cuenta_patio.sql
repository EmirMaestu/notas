ALTER TABLE "sessions" ADD COLUMN "patio_sid" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "patio_sub" text;--> statement-breakpoint
CREATE INDEX "sessions_patio_idx" ON "sessions" USING btree ("patio_sid");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_patio_sub_unique" UNIQUE("patio_sub");