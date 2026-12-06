import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_node_relations_type" AS ENUM('foundational', 'methodological', 'applied', 'thematic', 'regional', 'associative');
  CREATE TABLE "node_relations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"from_id" integer NOT NULL,
  	"type" "enum_node_relations_type" NOT NULL,
  	"to_id" integer NOT NULL,
  	"note" varchar,
  	"date" timestamp(3) with time zone NOT NULL,
  	"label" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "node_relations_id" integer;
  ALTER TABLE "node_relations" ADD CONSTRAINT "node_relations_from_id_classification_nodes_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_relations" ADD CONSTRAINT "node_relations_to_id_classification_nodes_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "node_relations_from_idx" ON "node_relations" USING btree ("from_id");
  CREATE INDEX "node_relations_to_idx" ON "node_relations" USING btree ("to_id");
  CREATE INDEX "node_relations_updated_at_idx" ON "node_relations" USING btree ("updated_at");
  CREATE INDEX "node_relations_created_at_idx" ON "node_relations" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_node_relations_fk" FOREIGN KEY ("node_relations_id") REFERENCES "public"."node_relations"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_node_relations_id_idx" ON "payload_locked_documents_rels" USING btree ("node_relations_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- Before the table: dropping node_relations CASCADE would remove this FK first.
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_node_relations_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_node_relations_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "node_relations_id";
  ALTER TABLE "node_relations" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "node_relations" CASCADE;
  DROP TYPE "public"."enum_node_relations_type";`)
}
