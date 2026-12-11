CREATE TABLE "share_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"transport_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"message" text,
	"leg_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transports" ADD COLUMN "share_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transports" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "transports" ADD COLUMN "share_origin" text;--> statement-breakpoint
ALTER TABLE "transports" ADD COLUMN "share_dest" text;--> statement-breakpoint
ALTER TABLE "transports" ADD COLUMN "share_towns" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "share_responses" ADD CONSTRAINT "share_responses_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_responses" ADD CONSTRAINT "share_responses_transport_id_transports_id_fk" FOREIGN KEY ("transport_id") REFERENCES "public"."transports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_responses_transport_idx" ON "share_responses" USING btree ("transport_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transports_share_token_idx" ON "transports" USING btree ("share_token");