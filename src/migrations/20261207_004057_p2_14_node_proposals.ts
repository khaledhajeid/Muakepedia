import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_node_proposals_relations_type" AS ENUM('foundational', 'methodological', 'applied', 'thematic', 'regional', 'associative');
  CREATE TYPE "public"."enum_node_proposals_kind" AS ENUM('create', 'update', 'move', 'merge', 'archive', 'link', 'other');
  CREATE TYPE "public"."enum_node_proposals_level" AS ENUM('L1', 'L2', 'L3', 'L4', 'L5');
  CREATE TYPE "public"."enum_node_proposals_parent_relation_type" AS ENUM('genusSpecies', 'wholePart', 'instance');
  CREATE TYPE "public"."enum_node_proposals_status" AS ENUM('submitted', 'returned', 'screened', 'approved', 'rejected', 'implemented', 'withdrawn');
  CREATE TYPE "public"."enum_node_proposals_category" AS ENUM('minor', 'major');
  CREATE TABLE "node_proposals_synonyms_ar" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL
  );
  
  CREATE TABLE "node_proposals_includes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"item" varchar
  );
  
  CREATE TABLE "node_proposals_excludes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"item" varchar
  );
  
  CREATE TABLE "node_proposals_relations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"node_id" integer,
  	"type" "enum_node_proposals_relations_type",
  	"note" varchar
  );
  
  CREATE TABLE "node_proposals_sources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"citation" varchar NOT NULL
  );
  
  CREATE TABLE "node_proposals_comments" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"body" varchar NOT NULL,
  	"author_id" integer,
  	"at" timestamp(3) with time zone
  );
  
  CREATE TABLE "node_proposals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum_node_proposals_kind" NOT NULL,
  	"target_id" integer,
  	"name_ar" varchar,
  	"name_en" varchar,
  	"level" "enum_node_proposals_level",
  	"definition" varchar,
  	"scope" varchar,
  	"proposed_code" varchar,
  	"parent_id" integer,
  	"parent_relation_type" "enum_node_proposals_parent_relation_type",
  	"merge_into_id" integer,
  	"justification" varchar,
  	"expected_material" varchar,
  	"coi" varchar,
  	"status" "enum_node_proposals_status" DEFAULT 'submitted' NOT NULL,
  	"category" "enum_node_proposals_category",
  	"escalated" boolean DEFAULT false,
  	"submitter_id" integer,
  	"submitted_at" timestamp(3) with time zone,
  	"screened_by_id" integer,
  	"screened_at" timestamp(3) with time zone,
  	"consultation_consultant" varchar,
  	"consultation_external" boolean,
  	"consultation_opinion" varchar,
  	"consultation_consulted_at" timestamp(3) with time zone,
  	"rationale" varchar,
  	"decider_coi" varchar,
  	"decided_by_id" integer,
  	"decided_at" timestamp(3) with time zone,
  	"leadership_notified_at" timestamp(3) with time zone,
  	"implemented_by_id" integer,
  	"implemented_at" timestamp(3) with time zone,
  	"result_node_id" integer,
  	"title" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "node_changes" ADD COLUMN "proposal_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "node_proposals_id" integer;
  ALTER TABLE "node_proposals_synonyms_ar" ADD CONSTRAINT "node_proposals_synonyms_ar_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals_includes" ADD CONSTRAINT "node_proposals_includes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals_excludes" ADD CONSTRAINT "node_proposals_excludes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals_relations" ADD CONSTRAINT "node_proposals_relations_node_id_classification_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals_relations" ADD CONSTRAINT "node_proposals_relations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals_sources" ADD CONSTRAINT "node_proposals_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals_comments" ADD CONSTRAINT "node_proposals_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals_comments" ADD CONSTRAINT "node_proposals_comments_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_target_id_classification_nodes_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_parent_id_classification_nodes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_merge_into_id_classification_nodes_id_fk" FOREIGN KEY ("merge_into_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_submitter_id_users_id_fk" FOREIGN KEY ("submitter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_screened_by_id_users_id_fk" FOREIGN KEY ("screened_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_implemented_by_id_users_id_fk" FOREIGN KEY ("implemented_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_proposals" ADD CONSTRAINT "node_proposals_result_node_id_classification_nodes_id_fk" FOREIGN KEY ("result_node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "node_proposals_synonyms_ar_order_idx" ON "node_proposals_synonyms_ar" USING btree ("_order");
  CREATE INDEX "node_proposals_synonyms_ar_parent_id_idx" ON "node_proposals_synonyms_ar" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_includes_order_idx" ON "node_proposals_includes" USING btree ("_order");
  CREATE INDEX "node_proposals_includes_parent_id_idx" ON "node_proposals_includes" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_excludes_order_idx" ON "node_proposals_excludes" USING btree ("_order");
  CREATE INDEX "node_proposals_excludes_parent_id_idx" ON "node_proposals_excludes" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_relations_order_idx" ON "node_proposals_relations" USING btree ("_order");
  CREATE INDEX "node_proposals_relations_parent_id_idx" ON "node_proposals_relations" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_relations_node_idx" ON "node_proposals_relations" USING btree ("node_id");
  CREATE INDEX "node_proposals_sources_order_idx" ON "node_proposals_sources" USING btree ("_order");
  CREATE INDEX "node_proposals_sources_parent_id_idx" ON "node_proposals_sources" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_comments_order_idx" ON "node_proposals_comments" USING btree ("_order");
  CREATE INDEX "node_proposals_comments_parent_id_idx" ON "node_proposals_comments" USING btree ("_parent_id");
  CREATE INDEX "node_proposals_comments_author_idx" ON "node_proposals_comments" USING btree ("author_id");
  CREATE INDEX "node_proposals_target_idx" ON "node_proposals" USING btree ("target_id");
  CREATE INDEX "node_proposals_proposed_code_idx" ON "node_proposals" USING btree ("proposed_code");
  CREATE INDEX "node_proposals_parent_idx" ON "node_proposals" USING btree ("parent_id");
  CREATE INDEX "node_proposals_merge_into_idx" ON "node_proposals" USING btree ("merge_into_id");
  CREATE INDEX "node_proposals_status_idx" ON "node_proposals" USING btree ("status");
  CREATE INDEX "node_proposals_category_idx" ON "node_proposals" USING btree ("category");
  CREATE INDEX "node_proposals_submitter_idx" ON "node_proposals" USING btree ("submitter_id");
  CREATE INDEX "node_proposals_submitted_at_idx" ON "node_proposals" USING btree ("submitted_at");
  CREATE INDEX "node_proposals_screened_by_idx" ON "node_proposals" USING btree ("screened_by_id");
  CREATE INDEX "node_proposals_decided_by_idx" ON "node_proposals" USING btree ("decided_by_id");
  CREATE INDEX "node_proposals_implemented_by_idx" ON "node_proposals" USING btree ("implemented_by_id");
  CREATE INDEX "node_proposals_result_node_idx" ON "node_proposals" USING btree ("result_node_id");
  CREATE INDEX "node_proposals_updated_at_idx" ON "node_proposals" USING btree ("updated_at");
  CREATE INDEX "node_proposals_created_at_idx" ON "node_proposals" USING btree ("created_at");
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_proposal_id_node_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."node_proposals"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_node_proposals_fk" FOREIGN KEY ("node_proposals_id") REFERENCES "public"."node_proposals"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "node_changes_proposal_idx" ON "node_changes" USING btree ("proposal_id");
  CREATE INDEX "payload_locked_documents_rels_node_proposals_id_idx" ON "payload_locked_documents_rels" USING btree ("node_proposals_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "node_proposals_synonyms_ar" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals_includes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals_excludes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals_relations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals_sources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals_comments" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "node_proposals" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "node_proposals_synonyms_ar" CASCADE;
  DROP TABLE "node_proposals_includes" CASCADE;
  DROP TABLE "node_proposals_excludes" CASCADE;
  DROP TABLE "node_proposals_relations" CASCADE;
  DROP TABLE "node_proposals_sources" CASCADE;
  DROP TABLE "node_proposals_comments" CASCADE;
  DROP TABLE "node_proposals" CASCADE;
  ALTER TABLE "node_changes" DROP CONSTRAINT "node_changes_proposal_id_node_proposals_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_node_proposals_fk";
  
  DROP INDEX "node_changes_proposal_idx";
  DROP INDEX "payload_locked_documents_rels_node_proposals_id_idx";
  ALTER TABLE "node_changes" DROP COLUMN "proposal_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "node_proposals_id";
  DROP TYPE "public"."enum_node_proposals_relations_type";
  DROP TYPE "public"."enum_node_proposals_kind";
  DROP TYPE "public"."enum_node_proposals_level";
  DROP TYPE "public"."enum_node_proposals_parent_relation_type";
  DROP TYPE "public"."enum_node_proposals_status";
  DROP TYPE "public"."enum_node_proposals_category";`)
}
