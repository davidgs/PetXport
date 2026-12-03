ALTER TABLE "transport_animals" DROP CONSTRAINT "transport_animals_transport_id_transports_id_fk";
--> statement-breakpoint
ALTER TABLE "transport_animals" ALTER COLUMN "transport_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transport_animals" ADD CONSTRAINT "transport_animals_transport_id_transports_id_fk" FOREIGN KEY ("transport_id") REFERENCES "public"."transports"("id") ON DELETE set null ON UPDATE no action;