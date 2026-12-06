import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_classification_nodes_level" AS ENUM('L1', 'L2', 'L3', 'L4', 'L5');
  CREATE TYPE "public"."enum_classification_nodes_parent_relation_type" AS ENUM('genusSpecies', 'wholePart', 'instance');
  CREATE TYPE "public"."enum_classification_nodes_status" AS ENUM('proposed', 'underReview', 'approved', 'archived');
  CREATE TYPE "public"."enum_classification_nodes_activation" AS ENUM('active', 'listed');
  CREATE TABLE "users_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"classification_nodes_id" integer
  );
  
  CREATE TABLE "classification_nodes_synonyms_ar" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"key" varchar
  );
  
  CREATE TABLE "classification_nodes_alternates_en" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL
  );
  
  CREATE TABLE "classification_nodes_includes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"item" varchar NOT NULL
  );
  
  CREATE TABLE "classification_nodes_excludes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"item" varchar NOT NULL
  );
  
  CREATE TABLE "classification_nodes_sources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"citation" varchar NOT NULL
  );
  
  CREATE TABLE "classification_nodes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name_ar" varchar NOT NULL,
  	"name_en" varchar NOT NULL,
  	"definition" varchar,
  	"definition_source" varchar,
  	"scope" varchar,
  	"justification" varchar,
  	"code" varchar NOT NULL,
  	"level" "enum_classification_nodes_level" NOT NULL,
  	"parent_id" integer,
  	"parent_relation_type" "enum_classification_nodes_parent_relation_type",
  	"status" "enum_classification_nodes_status" DEFAULT 'proposed' NOT NULL,
  	"activation" "enum_classification_nodes_activation" DEFAULT 'listed' NOT NULL,
  	"tree_version" varchar DEFAULT '0.1' NOT NULL,
  	"path" varchar,
  	"label" varchar,
  	"name_key" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "classification_nodes_id" integer;
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users_rels" ADD CONSTRAINT "users_rels_classification_nodes_fk" FOREIGN KEY ("classification_nodes_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes_synonyms_ar" ADD CONSTRAINT "classification_nodes_synonyms_ar_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes_alternates_en" ADD CONSTRAINT "classification_nodes_alternates_en_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes_includes" ADD CONSTRAINT "classification_nodes_includes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes_excludes" ADD CONSTRAINT "classification_nodes_excludes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes_sources" ADD CONSTRAINT "classification_nodes_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "classification_nodes" ADD CONSTRAINT "classification_nodes_parent_id_classification_nodes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "users_rels_order_idx" ON "users_rels" USING btree ("order");
  CREATE INDEX "users_rels_parent_idx" ON "users_rels" USING btree ("parent_id");
  CREATE INDEX "users_rels_path_idx" ON "users_rels" USING btree ("path");
  CREATE INDEX "users_rels_classification_nodes_id_idx" ON "users_rels" USING btree ("classification_nodes_id");
  CREATE INDEX "classification_nodes_synonyms_ar_order_idx" ON "classification_nodes_synonyms_ar" USING btree ("_order");
  CREATE INDEX "classification_nodes_synonyms_ar_parent_id_idx" ON "classification_nodes_synonyms_ar" USING btree ("_parent_id");
  CREATE INDEX "classification_nodes_synonyms_ar_key_idx" ON "classification_nodes_synonyms_ar" USING btree ("key");
  CREATE INDEX "classification_nodes_alternates_en_order_idx" ON "classification_nodes_alternates_en" USING btree ("_order");
  CREATE INDEX "classification_nodes_alternates_en_parent_id_idx" ON "classification_nodes_alternates_en" USING btree ("_parent_id");
  CREATE INDEX "classification_nodes_includes_order_idx" ON "classification_nodes_includes" USING btree ("_order");
  CREATE INDEX "classification_nodes_includes_parent_id_idx" ON "classification_nodes_includes" USING btree ("_parent_id");
  CREATE INDEX "classification_nodes_excludes_order_idx" ON "classification_nodes_excludes" USING btree ("_order");
  CREATE INDEX "classification_nodes_excludes_parent_id_idx" ON "classification_nodes_excludes" USING btree ("_parent_id");
  CREATE INDEX "classification_nodes_sources_order_idx" ON "classification_nodes_sources" USING btree ("_order");
  CREATE INDEX "classification_nodes_sources_parent_id_idx" ON "classification_nodes_sources" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "classification_nodes_code_idx" ON "classification_nodes" USING btree ("code");
  CREATE INDEX "classification_nodes_parent_idx" ON "classification_nodes" USING btree ("parent_id");
  CREATE INDEX "classification_nodes_path_idx" ON "classification_nodes" USING btree ("path");
  CREATE UNIQUE INDEX "classification_nodes_name_key_idx" ON "classification_nodes" USING btree ("name_key");
  CREATE INDEX "classification_nodes_updated_at_idx" ON "classification_nodes" USING btree ("updated_at");
  CREATE INDEX "classification_nodes_created_at_idx" ON "classification_nodes" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_classification_nodes_fk" FOREIGN KEY ("classification_nodes_id") REFERENCES "public"."classification_nodes"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_classification_nodes_id_idx" ON "payload_locked_documents_rels" USING btree ("classification_nodes_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- Before the tables: dropping classification_nodes CASCADE would remove this FK first.
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_classification_nodes_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_classification_nodes_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "classification_nodes_id";
  ALTER TABLE "users_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes_synonyms_ar" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes_alternates_en" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes_includes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes_excludes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes_sources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "classification_nodes" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "users_rels" CASCADE;
  DROP TABLE "classification_nodes_synonyms_ar" CASCADE;
  DROP TABLE "classification_nodes_alternates_en" CASCADE;
  DROP TABLE "classification_nodes_includes" CASCADE;
  DROP TABLE "classification_nodes_excludes" CASCADE;
  DROP TABLE "classification_nodes_sources" CASCADE;
  DROP TABLE "classification_nodes" CASCADE;
  DROP TYPE "public"."enum_classification_nodes_level";
  DROP TYPE "public"."enum_classification_nodes_parent_relation_type";
  DROP TYPE "public"."enum_classification_nodes_status";
  DROP TYPE "public"."enum_classification_nodes_activation";`)
}
