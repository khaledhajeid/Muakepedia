import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE SEQUENCE IF NOT EXISTS "concepts_code_seq" START 1;
  CREATE SEQUENCE IF NOT EXISTS "terms_code_seq" START 1;
  CREATE TYPE "public"."enum_concepts_status" AS ENUM('draft', 'active', 'deprecated', 'merged', 'split');
  CREATE TYPE "public"."enum_terms_form" AS ENUM('arabic', 'original', 'abbreviation');
  CREATE TYPE "public"."enum_terms_usage" AS ENUM('preferred', 'alternate', 'proposed');
  CREATE TYPE "public"."enum_terms_category" AS ENUM('stable', 'renewing', 'unstable', 'new');
  CREATE TYPE "public"."enum_terms_status" AS ENUM('documented', 'verifying', 'proposed', 'disputed');
  CREATE TYPE "public"."enum_terms_novelty_sense" AS ENUM('original', 'arabic', 'usage', 'revived');
  CREATE TYPE "public"."enum_concept_history_kind" AS ENUM('definition', 'equivalent', 'merge', 'split', 'deprecation', 'reinstatement');
  ALTER TYPE "public"."enum_users_capabilities" ADD VALUE 'terminologist';
  CREATE TABLE "concepts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name_ar" varchar NOT NULL,
  	"definition" varchar,
  	"definition_source_id" integer,
  	"definition_locator" varchar,
  	"team_authored" boolean DEFAULT false,
  	"scope_note" varchar,
  	"code" varchar,
  	"status" "enum_concepts_status" DEFAULT 'draft' NOT NULL,
  	"field_id" integer,
  	"merged_into_id" integer,
  	"retirement_note" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "concepts_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"concepts_id" integer,
  	"articles_id" integer
  );
  
  CREATE TABLE "terms" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept_id" integer NOT NULL,
  	"text" varchar NOT NULL,
  	"form" "enum_terms_form" DEFAULT 'arabic' NOT NULL,
  	"lang" varchar,
  	"usage" "enum_terms_usage" DEFAULT 'alternate' NOT NULL,
  	"category" "enum_terms_category" NOT NULL,
  	"status" "enum_terms_status" NOT NULL,
  	"dispute_note" varchar,
  	"coiner" varchar,
  	"coiner_source_id" integer,
  	"novelty_claimed" boolean DEFAULT false,
  	"novelty_sense" "enum_terms_novelty_sense",
  	"novelty_searched_at" timestamp(3) with time zone,
  	"novelty_databases" varchar,
  	"novelty_queries" varchar,
  	"code" varchar,
  	"verification_second_check" boolean DEFAULT false,
  	"verification_checked_by_id" integer,
  	"verification_checked_at" timestamp(3) with time zone,
  	"verification_documented_by_id" integer,
  	"verification_documented_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "terms_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"references_id" integer
  );
  
  CREATE TABLE "concept_history" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"concept_id" integer NOT NULL,
  	"concept_code" varchar,
  	"kind" "enum_concept_history_kind" NOT NULL,
  	"term_id" integer,
  	"term_code" varchar,
  	"before" varchar,
  	"after" varchar,
  	"source_id" integer,
  	"note" varchar,
  	"by_id" integer,
  	"at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "concept_history_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"concepts_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "concepts_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "terms_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "concept_history_id" integer;
  ALTER TABLE "concepts" ADD CONSTRAINT "concepts_definition_source_id_references_id_fk" FOREIGN KEY ("definition_source_id") REFERENCES "public"."references"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concepts" ADD CONSTRAINT "concepts_field_id_classification_nodes_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concepts" ADD CONSTRAINT "concepts_merged_into_id_concepts_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."concepts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concepts_rels" ADD CONSTRAINT "concepts_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "concepts_rels" ADD CONSTRAINT "concepts_rels_concepts_fk" FOREIGN KEY ("concepts_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "concepts_rels" ADD CONSTRAINT "concepts_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_concept_id_concepts_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concepts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_coiner_source_id_references_id_fk" FOREIGN KEY ("coiner_source_id") REFERENCES "public"."references"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_verification_checked_by_id_users_id_fk" FOREIGN KEY ("verification_checked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "terms" ADD CONSTRAINT "terms_verification_documented_by_id_users_id_fk" FOREIGN KEY ("verification_documented_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "terms_rels" ADD CONSTRAINT "terms_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "terms_rels" ADD CONSTRAINT "terms_rels_references_fk" FOREIGN KEY ("references_id") REFERENCES "public"."references"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "concept_history" ADD CONSTRAINT "concept_history_concept_id_concepts_id_fk" FOREIGN KEY ("concept_id") REFERENCES "public"."concepts"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concept_history" ADD CONSTRAINT "concept_history_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concept_history" ADD CONSTRAINT "concept_history_source_id_references_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."references"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concept_history" ADD CONSTRAINT "concept_history_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "concept_history_rels" ADD CONSTRAINT "concept_history_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."concept_history"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "concept_history_rels" ADD CONSTRAINT "concept_history_rels_concepts_fk" FOREIGN KEY ("concepts_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "concepts_name_ar_idx" ON "concepts" USING btree ("name_ar");
  CREATE INDEX "concepts_definition_source_idx" ON "concepts" USING btree ("definition_source_id");
  CREATE UNIQUE INDEX "concepts_code_idx" ON "concepts" USING btree ("code");
  CREATE INDEX "concepts_status_idx" ON "concepts" USING btree ("status");
  CREATE INDEX "concepts_field_idx" ON "concepts" USING btree ("field_id");
  CREATE INDEX "concepts_merged_into_idx" ON "concepts" USING btree ("merged_into_id");
  CREATE INDEX "concepts_updated_at_idx" ON "concepts" USING btree ("updated_at");
  CREATE INDEX "concepts_created_at_idx" ON "concepts" USING btree ("created_at");
  CREATE INDEX "concepts_rels_order_idx" ON "concepts_rels" USING btree ("order");
  CREATE INDEX "concepts_rels_parent_idx" ON "concepts_rels" USING btree ("parent_id");
  CREATE INDEX "concepts_rels_path_idx" ON "concepts_rels" USING btree ("path");
  CREATE INDEX "concepts_rels_concepts_id_idx" ON "concepts_rels" USING btree ("concepts_id");
  CREATE INDEX "concepts_rels_articles_id_idx" ON "concepts_rels" USING btree ("articles_id");
  CREATE INDEX "terms_concept_idx" ON "terms" USING btree ("concept_id");
  CREATE INDEX "terms_text_idx" ON "terms" USING btree ("text");
  CREATE INDEX "terms_status_idx" ON "terms" USING btree ("status");
  CREATE INDEX "terms_coiner_source_idx" ON "terms" USING btree ("coiner_source_id");
  CREATE UNIQUE INDEX "terms_code_idx" ON "terms" USING btree ("code");
  CREATE INDEX "terms_verification_verification_checked_by_idx" ON "terms" USING btree ("verification_checked_by_id");
  CREATE INDEX "terms_verification_verification_documented_by_idx" ON "terms" USING btree ("verification_documented_by_id");
  CREATE INDEX "terms_updated_at_idx" ON "terms" USING btree ("updated_at");
  CREATE INDEX "terms_created_at_idx" ON "terms" USING btree ("created_at");
  CREATE INDEX "terms_rels_order_idx" ON "terms_rels" USING btree ("order");
  CREATE INDEX "terms_rels_parent_idx" ON "terms_rels" USING btree ("parent_id");
  CREATE INDEX "terms_rels_path_idx" ON "terms_rels" USING btree ("path");
  CREATE INDEX "terms_rels_references_id_idx" ON "terms_rels" USING btree ("references_id");
  CREATE INDEX "concept_history_concept_idx" ON "concept_history" USING btree ("concept_id");
  CREATE INDEX "concept_history_term_idx" ON "concept_history" USING btree ("term_id");
  CREATE INDEX "concept_history_source_idx" ON "concept_history" USING btree ("source_id");
  CREATE INDEX "concept_history_by_idx" ON "concept_history" USING btree ("by_id");
  CREATE INDEX "concept_history_at_idx" ON "concept_history" USING btree ("at");
  CREATE INDEX "concept_history_updated_at_idx" ON "concept_history" USING btree ("updated_at");
  CREATE INDEX "concept_history_created_at_idx" ON "concept_history" USING btree ("created_at");
  CREATE INDEX "concept_history_rels_order_idx" ON "concept_history_rels" USING btree ("order");
  CREATE INDEX "concept_history_rels_parent_idx" ON "concept_history_rels" USING btree ("parent_id");
  CREATE INDEX "concept_history_rels_path_idx" ON "concept_history_rels" USING btree ("path");
  CREATE INDEX "concept_history_rels_concepts_id_idx" ON "concept_history_rels" USING btree ("concepts_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_concepts_fk" FOREIGN KEY ("concepts_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_terms_fk" FOREIGN KEY ("terms_id") REFERENCES "public"."terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_concept_history_fk" FOREIGN KEY ("concept_history_id") REFERENCES "public"."concept_history"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_concepts_id_idx" ON "payload_locked_documents_rels" USING btree ("concepts_id");
  CREATE INDEX "payload_locked_documents_rels_terms_id_idx" ON "payload_locked_documents_rels" USING btree ("terms_id");
  CREATE INDEX "payload_locked_documents_rels_concept_history_id_idx" ON "payload_locked_documents_rels" USING btree ("concept_history_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "concepts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "concepts_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "terms" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "terms_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "concept_history" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "concept_history_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "concepts" CASCADE;
  DROP TABLE "concepts_rels" CASCADE;
  DROP TABLE "terms" CASCADE;
  DROP TABLE "terms_rels" CASCADE;
  DROP TABLE "concept_history" CASCADE;
  DROP TABLE "concept_history_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_concepts_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_terms_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_concept_history_fk";
  
  ALTER TABLE "users_capabilities" ALTER COLUMN "value" SET DATA TYPE text;
  DROP TYPE "public"."enum_users_capabilities";
  CREATE TYPE "public"."enum_users_capabilities" AS ENUM('knowledgeEngineer');
  ALTER TABLE "users_capabilities" ALTER COLUMN "value" SET DATA TYPE "public"."enum_users_capabilities" USING "value"::"public"."enum_users_capabilities";
  DROP INDEX "payload_locked_documents_rels_concepts_id_idx";
  DROP INDEX "payload_locked_documents_rels_terms_id_idx";
  DROP INDEX "payload_locked_documents_rels_concept_history_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "concepts_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "terms_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "concept_history_id";
  DROP TYPE "public"."enum_concepts_status";
  DROP TYPE "public"."enum_terms_form";
  DROP TYPE "public"."enum_terms_usage";
  DROP TYPE "public"."enum_terms_category";
  DROP TYPE "public"."enum_terms_status";
  DROP TYPE "public"."enum_terms_novelty_sense";
  DROP TYPE "public"."enum_concept_history_kind";
  DROP SEQUENCE IF EXISTS "concepts_code_seq";
  DROP SEQUENCE IF EXISTS "terms_code_seq";`)
}
