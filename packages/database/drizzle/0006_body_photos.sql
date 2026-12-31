ALTER TABLE "body_scans" ADD COLUMN "date" date NOT NULL;--> statement-breakpoint
ALTER TABLE "stored_objects" ADD COLUMN "storage" text DEFAULT 'disk' NOT NULL;--> statement-breakpoint
ALTER TABLE "stored_objects" ADD COLUMN "view" text;--> statement-breakpoint
ALTER TABLE "stored_objects" ADD COLUMN "body_scan_id" uuid;--> statement-breakpoint
ALTER TABLE "stored_objects" ADD CONSTRAINT "stored_objects_body_scan_id_body_scans_id_fk" FOREIGN KEY ("body_scan_id") REFERENCES "public"."body_scans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "body_scans_user_date_idx" ON "body_scans" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "stored_objects_scan_idx" ON "stored_objects" USING btree ("body_scan_id");