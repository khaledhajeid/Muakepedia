import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE SEQUENCE IF NOT EXISTS "dossiers_code_seq" START 1;
  CREATE TYPE "public"."enum_dossiers_status" AS ENUM('proposed', 'approvedForSelection', 'building', 'approvedForProduction', 'inProduction', 'complete', 'updating', 'rejected');
  CREATE TYPE "public"."enum_dossier_assessments_coi_has_interest" AS ENUM('no', 'yes');
  CREATE TYPE "public"."enum_dossier_decisions_gate" AS ENUM('selection', 'production');
  CREATE TYPE "public"."enum_dossier_decisions_outcome" AS ENUM('approve', 'reject', 'defer');
  CREATE TABLE "dossiers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title_ar" varchar NOT NULL,
  	"rationale" varchar NOT NULL,
  	"scope" varchar NOT NULL,
  	"exclusions" varchar,
  	"scientific_map" varchar,
  	"research_questions" varchar,
  	"terminology_map" varchar,
  	"encyclopedic_plan" varchar,
  	"production_plan" varchar,
  	"standing_count" numeric,
  	"standing_score" numeric,
  	"standing_lowest" numeric,
  	"standing_means_significance" numeric,
  	"standing_means_arabic_need" numeric,
  	"standing_means_currency" numeric,
  	"standing_means_terminology" numeric,
  	"standing_means_feasibility" numeric,
  	"standing_means_outreach" numeric,
  	"code" varchar,
  	"status" "enum_dossiers_status" DEFAULT 'proposed' NOT NULL,
  	"field_id" integer,
  	"title_en" varchar,
  	"lead_id" integer,
  	"version" varchar,
  	"selection_summary" varchar,
  	"selected_at" timestamp(3) with time zone,
  	"production_approved_at" timestamp(3) with time zone,
  	"completed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "dossiers_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"concepts_id" integer
  );
  
  CREATE TABLE "dossier_assessments" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"dossier_id" integer NOT NULL,
  	"coi_has_interest" "enum_dossier_assessments_coi_has_interest",
  	"coi_details" varchar,
  	"coi_material" boolean,
  	"criteria_significance_score" numeric,
  	"criteria_significance_reason" varchar,
  	"criteria_arabic_need_score" numeric,
  	"criteria_arabic_need_reason" varchar,
  	"criteria_currency_score" numeric,
  	"criteria_currency_reason" varchar,
  	"criteria_terminology_score" numeric,
  	"criteria_terminology_reason" varchar,
  	"criteria_feasibility_score" numeric,
  	"criteria_feasibility_reason" varchar,
  	"criteria_outreach_score" numeric,
  	"criteria_outreach_reason" varchar,
  	"weighted" numeric,
  	"assessor_id" integer,
  	"submitted_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "dossier_decisions_alternatives" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"topic" varchar,
  	"reason" varchar
  );
  
  CREATE TABLE "dossier_decisions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"dossier_id" integer NOT NULL,
  	"gate" "enum_dossier_decisions_gate" NOT NULL,
  	"outcome" "enum_dossier_decisions_outcome" NOT NULL,
  	"rationale" varchar NOT NULL,
  	"public_summary" varchar,
  	"score" numeric,
  	"assessor_count" numeric,
  	"snapshot" jsonb,
  	"decided_by_id" integer,
  	"decided_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "articles" ADD COLUMN "primary_dossier_id" integer;
  ALTER TABLE "articles_rels" ADD COLUMN "dossiers_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_primary_dossier_id" integer;
  ALTER TABLE "_articles_v_rels" ADD COLUMN "dossiers_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "dossiers_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "dossier_assessments_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "dossier_decisions_id" integer;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_significance" numeric DEFAULT 20 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_arabic_need" numeric DEFAULT 20 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_currency" numeric DEFAULT 15 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_terminology" numeric DEFAULT 20 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_feasibility" numeric DEFAULT 15 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_weights_outreach" numeric DEFAULT 10 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_threshold" numeric DEFAULT 65 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_min_criterion" numeric DEFAULT 2 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "selection_min_assessors" numeric DEFAULT 2 NOT NULL;
  ALTER TABLE "dossiers" ADD CONSTRAINT "dossiers_field_id_classification_nodes_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dossiers" ADD CONSTRAINT "dossiers_lead_id_users_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dossiers_rels" ADD CONSTRAINT "dossiers_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."dossiers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "dossiers_rels" ADD CONSTRAINT "dossiers_rels_concepts_fk" FOREIGN KEY ("concepts_id") REFERENCES "public"."concepts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "dossier_assessments" ADD CONSTRAINT "dossier_assessments_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dossier_assessments" ADD CONSTRAINT "dossier_assessments_assessor_id_users_id_fk" FOREIGN KEY ("assessor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dossier_decisions_alternatives" ADD CONSTRAINT "dossier_decisions_alternatives_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."dossier_decisions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "dossier_decisions" ADD CONSTRAINT "dossier_decisions_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "dossier_decisions" ADD CONSTRAINT "dossier_decisions_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "dossiers_title_ar_idx" ON "dossiers" USING btree ("title_ar");
  CREATE UNIQUE INDEX "dossiers_code_idx" ON "dossiers" USING btree ("code");
  CREATE INDEX "dossiers_status_idx" ON "dossiers" USING btree ("status");
  CREATE INDEX "dossiers_field_idx" ON "dossiers" USING btree ("field_id");
  CREATE INDEX "dossiers_lead_idx" ON "dossiers" USING btree ("lead_id");
  CREATE INDEX "dossiers_updated_at_idx" ON "dossiers" USING btree ("updated_at");
  CREATE INDEX "dossiers_created_at_idx" ON "dossiers" USING btree ("created_at");
  CREATE INDEX "dossiers_rels_order_idx" ON "dossiers_rels" USING btree ("order");
  CREATE INDEX "dossiers_rels_parent_idx" ON "dossiers_rels" USING btree ("parent_id");
  CREATE INDEX "dossiers_rels_path_idx" ON "dossiers_rels" USING btree ("path");
  CREATE INDEX "dossiers_rels_concepts_id_idx" ON "dossiers_rels" USING btree ("concepts_id");
  CREATE INDEX "dossier_assessments_dossier_idx" ON "dossier_assessments" USING btree ("dossier_id");
  CREATE INDEX "dossier_assessments_assessor_idx" ON "dossier_assessments" USING btree ("assessor_id");
  CREATE INDEX "dossier_assessments_updated_at_idx" ON "dossier_assessments" USING btree ("updated_at");
  CREATE INDEX "dossier_assessments_created_at_idx" ON "dossier_assessments" USING btree ("created_at");
  CREATE UNIQUE INDEX "dossier_assessor_idx" ON "dossier_assessments" USING btree ("dossier_id","assessor_id");
  CREATE INDEX "dossier_decisions_alternatives_order_idx" ON "dossier_decisions_alternatives" USING btree ("_order");
  CREATE INDEX "dossier_decisions_alternatives_parent_id_idx" ON "dossier_decisions_alternatives" USING btree ("_parent_id");
  CREATE INDEX "dossier_decisions_dossier_idx" ON "dossier_decisions" USING btree ("dossier_id");
  CREATE INDEX "dossier_decisions_decided_by_idx" ON "dossier_decisions" USING btree ("decided_by_id");
  CREATE INDEX "dossier_decisions_updated_at_idx" ON "dossier_decisions" USING btree ("updated_at");
  CREATE INDEX "dossier_decisions_created_at_idx" ON "dossier_decisions" USING btree ("created_at");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_primary_dossier_id_dossiers_id_fk" FOREIGN KEY ("primary_dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_dossiers_fk" FOREIGN KEY ("dossiers_id") REFERENCES "public"."dossiers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_primary_dossier_id_dossiers_id_fk" FOREIGN KEY ("version_primary_dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_dossiers_fk" FOREIGN KEY ("dossiers_id") REFERENCES "public"."dossiers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_dossiers_fk" FOREIGN KEY ("dossiers_id") REFERENCES "public"."dossiers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_dossier_assessments_fk" FOREIGN KEY ("dossier_assessments_id") REFERENCES "public"."dossier_assessments"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_dossier_decisions_fk" FOREIGN KEY ("dossier_decisions_id") REFERENCES "public"."dossier_decisions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_primary_dossier_idx" ON "articles" USING btree ("primary_dossier_id");
  CREATE INDEX "articles_rels_dossiers_id_idx" ON "articles_rels" USING btree ("dossiers_id");
  CREATE INDEX "_articles_v_version_version_primary_dossier_idx" ON "_articles_v" USING btree ("version_primary_dossier_id");
  CREATE INDEX "_articles_v_rels_dossiers_id_idx" ON "_articles_v_rels" USING btree ("dossiers_id");
  CREATE INDEX "payload_locked_documents_rels_dossiers_id_idx" ON "payload_locked_documents_rels" USING btree ("dossiers_id");
  CREATE INDEX "payload_locked_documents_rels_dossier_assessments_id_idx" ON "payload_locked_documents_rels" USING btree ("dossier_assessments_id");
  CREATE INDEX "payload_locked_documents_rels_dossier_decisions_id_idx" ON "payload_locked_documents_rels" USING btree ("dossier_decisions_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "dossiers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "dossiers_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "dossier_assessments" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "dossier_decisions_alternatives" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "dossier_decisions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "dossiers" CASCADE;
  DROP TABLE "dossiers_rels" CASCADE;
  DROP TABLE "dossier_assessments" CASCADE;
  DROP TABLE "dossier_decisions_alternatives" CASCADE;
  DROP TABLE "dossier_decisions" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT "articles_primary_dossier_id_dossiers_id_fk";
  
  ALTER TABLE "articles_rels" DROP CONSTRAINT "articles_rels_dossiers_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT "_articles_v_version_primary_dossier_id_dossiers_id_fk";
  
  ALTER TABLE "_articles_v_rels" DROP CONSTRAINT "_articles_v_rels_dossiers_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_dossiers_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_dossier_assessments_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_dossier_decisions_fk";
  
  DROP INDEX "articles_primary_dossier_idx";
  DROP INDEX "articles_rels_dossiers_id_idx";
  DROP INDEX "_articles_v_version_version_primary_dossier_idx";
  DROP INDEX "_articles_v_rels_dossiers_id_idx";
  DROP INDEX "payload_locked_documents_rels_dossiers_id_idx";
  DROP INDEX "payload_locked_documents_rels_dossier_assessments_id_idx";
  DROP INDEX "payload_locked_documents_rels_dossier_decisions_id_idx";
  ALTER TABLE "articles" DROP COLUMN "primary_dossier_id";
  ALTER TABLE "articles_rels" DROP COLUMN "dossiers_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_primary_dossier_id";
  ALTER TABLE "_articles_v_rels" DROP COLUMN "dossiers_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "dossiers_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "dossier_assessments_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "dossier_decisions_id";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_significance";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_arabic_need";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_currency";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_terminology";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_feasibility";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_weights_outreach";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_threshold";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_min_criterion";
  ALTER TABLE "editorial_standards" DROP COLUMN "selection_min_assessors";
  DROP TYPE "public"."enum_dossiers_status";
  DROP TYPE "public"."enum_dossier_assessments_coi_has_interest";
  DROP TYPE "public"."enum_dossier_decisions_gate";
  DROP TYPE "public"."enum_dossier_decisions_outcome";
  DROP SEQUENCE IF EXISTS "dossiers_code_seq";`)
}
