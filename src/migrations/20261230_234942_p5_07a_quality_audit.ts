import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_quality_samples_articles_findings" AS ENUM('level', 'code', 'minReferences', 'terms', 'review', 'disclosures', 'media', 'links', 'metadata', 'brokenLinks', 'reviewOverdue');
  CREATE TYPE "public"."enum_quality_samples_articles_level" AS ENUM('A', 'B', 'C', 'D');
  CREATE TYPE "public"."enum_quality_samples_articles_metadata" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_articles_sources" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_articles_links" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_articles_terminology" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_terms_findings" AS ENUM('sources', 'definition', 'secondCheck', 'brokenLinks');
  CREATE TYPE "public"."enum_quality_samples_terms_metadata" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_terms_sources" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_terms_links" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_terms_terminology" AS ENUM('ok', 'issue', 'notApplicable');
  CREATE TYPE "public"."enum_quality_samples_status" AS ENUM('open', 'closed');
  CREATE TYPE "public"."enum_link_checks_status" AS ENUM('broken', 'unverified', 'pending', 'ok');
  CREATE TYPE "public"."enum_link_checks_reason" AS ENUM('notFound', 'noDoi', 'noHost', 'refused', 'server', 'unreachable', 'certificate', 'redirects', 'address');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'checkLinks' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'drawQualitySample' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'checkLinks' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'drawQualitySample' BEFORE 'schedulePublish';
  CREATE TABLE "quality_samples_articles_findings" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_quality_samples_articles_findings",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "quality_samples_articles" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"code" varchar,
  	"title" varchar,
  	"article_id" integer,
  	"level" "enum_quality_samples_articles_level",
  	"version" varchar,
  	"metadata" "enum_quality_samples_articles_metadata",
  	"sources" "enum_quality_samples_articles_sources",
  	"links" "enum_quality_samples_articles_links",
  	"terminology" "enum_quality_samples_articles_terminology",
  	"note" varchar,
  	"checked_by_id" integer,
  	"checked_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "quality_samples_terms_findings" (
  	"order" integer NOT NULL,
  	"parent_id" varchar NOT NULL,
  	"value" "enum_quality_samples_terms_findings",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "quality_samples_terms" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"code" varchar,
  	"title" varchar,
  	"term_id" integer,
  	"metadata" "enum_quality_samples_terms_metadata",
  	"sources" "enum_quality_samples_terms_sources",
  	"links" "enum_quality_samples_terms_links",
  	"terminology" "enum_quality_samples_terms_terminology",
  	"note" varchar,
  	"checked_by_id" integer,
  	"checked_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "quality_samples" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"period" varchar,
  	"conclusion" varchar,
  	"status" "enum_quality_samples_status" DEFAULT 'open',
  	"drawn_at" timestamp(3) with time zone,
  	"articles_total" numeric,
  	"terms_total" numeric,
  	"closed_at" timestamp(3) with time zone,
  	"closed_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "link_checks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"url" varchar NOT NULL,
  	"status" "enum_link_checks_status" DEFAULT 'pending' NOT NULL,
  	"reason" "enum_link_checks_reason",
  	"http_status" numeric,
  	"archive_url" varchar,
  	"use_archive" boolean DEFAULT false,
  	"checked_at" timestamp(3) with time zone,
  	"failing_since" timestamp(3) with time zone,
  	"next_check_at" timestamp(3) with time zone NOT NULL,
  	"failures" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "link_checks_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"references_id" integer,
  	"articles_id" integer
  );
  
  ALTER TABLE "references" ADD COLUMN "url_dead" boolean DEFAULT false;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "quality_samples_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "link_checks_id" integer;
  ALTER TABLE "editorial_standards" ADD COLUMN "sample_articles" numeric DEFAULT 10 NOT NULL;
  ALTER TABLE "editorial_standards" ADD COLUMN "sample_terms" numeric DEFAULT 20 NOT NULL;
  ALTER TABLE "quality_samples_articles_findings" ADD CONSTRAINT "quality_samples_articles_findings_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."quality_samples_articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "quality_samples_articles" ADD CONSTRAINT "quality_samples_articles_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quality_samples_articles" ADD CONSTRAINT "quality_samples_articles_checked_by_id_users_id_fk" FOREIGN KEY ("checked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quality_samples_articles" ADD CONSTRAINT "quality_samples_articles_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."quality_samples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "quality_samples_terms_findings" ADD CONSTRAINT "quality_samples_terms_findings_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."quality_samples_terms"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "quality_samples_terms" ADD CONSTRAINT "quality_samples_terms_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quality_samples_terms" ADD CONSTRAINT "quality_samples_terms_checked_by_id_users_id_fk" FOREIGN KEY ("checked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "quality_samples_terms" ADD CONSTRAINT "quality_samples_terms_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."quality_samples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "quality_samples" ADD CONSTRAINT "quality_samples_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "link_checks_rels" ADD CONSTRAINT "link_checks_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."link_checks"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "link_checks_rels" ADD CONSTRAINT "link_checks_rels_references_fk" FOREIGN KEY ("references_id") REFERENCES "public"."references"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "link_checks_rels" ADD CONSTRAINT "link_checks_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "quality_samples_articles_findings_order_idx" ON "quality_samples_articles_findings" USING btree ("order");
  CREATE INDEX "quality_samples_articles_findings_parent_idx" ON "quality_samples_articles_findings" USING btree ("parent_id");
  CREATE INDEX "quality_samples_articles_order_idx" ON "quality_samples_articles" USING btree ("_order");
  CREATE INDEX "quality_samples_articles_parent_id_idx" ON "quality_samples_articles" USING btree ("_parent_id");
  CREATE INDEX "quality_samples_articles_article_idx" ON "quality_samples_articles" USING btree ("article_id");
  CREATE INDEX "quality_samples_articles_checked_by_idx" ON "quality_samples_articles" USING btree ("checked_by_id");
  CREATE INDEX "quality_samples_terms_findings_order_idx" ON "quality_samples_terms_findings" USING btree ("order");
  CREATE INDEX "quality_samples_terms_findings_parent_idx" ON "quality_samples_terms_findings" USING btree ("parent_id");
  CREATE INDEX "quality_samples_terms_order_idx" ON "quality_samples_terms" USING btree ("_order");
  CREATE INDEX "quality_samples_terms_parent_id_idx" ON "quality_samples_terms" USING btree ("_parent_id");
  CREATE INDEX "quality_samples_terms_term_idx" ON "quality_samples_terms" USING btree ("term_id");
  CREATE INDEX "quality_samples_terms_checked_by_idx" ON "quality_samples_terms" USING btree ("checked_by_id");
  CREATE UNIQUE INDEX "quality_samples_period_idx" ON "quality_samples" USING btree ("period");
  CREATE INDEX "quality_samples_status_idx" ON "quality_samples" USING btree ("status");
  CREATE INDEX "quality_samples_closed_by_idx" ON "quality_samples" USING btree ("closed_by_id");
  CREATE INDEX "quality_samples_updated_at_idx" ON "quality_samples" USING btree ("updated_at");
  CREATE INDEX "quality_samples_created_at_idx" ON "quality_samples" USING btree ("created_at");
  CREATE UNIQUE INDEX "link_checks_url_idx" ON "link_checks" USING btree ("url");
  CREATE INDEX "link_checks_status_idx" ON "link_checks" USING btree ("status");
  CREATE INDEX "link_checks_next_check_at_idx" ON "link_checks" USING btree ("next_check_at");
  CREATE INDEX "link_checks_updated_at_idx" ON "link_checks" USING btree ("updated_at");
  CREATE INDEX "link_checks_created_at_idx" ON "link_checks" USING btree ("created_at");
  CREATE INDEX "link_checks_rels_order_idx" ON "link_checks_rels" USING btree ("order");
  CREATE INDEX "link_checks_rels_parent_idx" ON "link_checks_rels" USING btree ("parent_id");
  CREATE INDEX "link_checks_rels_path_idx" ON "link_checks_rels" USING btree ("path");
  CREATE INDEX "link_checks_rels_references_id_idx" ON "link_checks_rels" USING btree ("references_id");
  CREATE INDEX "link_checks_rels_articles_id_idx" ON "link_checks_rels" USING btree ("articles_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_quality_samples_fk" FOREIGN KEY ("quality_samples_id") REFERENCES "public"."quality_samples"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_link_checks_fk" FOREIGN KEY ("link_checks_id") REFERENCES "public"."link_checks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_quality_samples_id_idx" ON "payload_locked_documents_rels" USING btree ("quality_samples_id");
  CREATE INDEX "payload_locked_documents_rels_link_checks_id_idx" ON "payload_locked_documents_rels" USING btree ("link_checks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "quality_samples_articles_findings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "quality_samples_articles" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "quality_samples_terms_findings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "quality_samples_terms" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "quality_samples" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "link_checks" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "link_checks_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "quality_samples_articles_findings" CASCADE;
  DROP TABLE "quality_samples_articles" CASCADE;
  DROP TABLE "quality_samples_terms_findings" CASCADE;
  DROP TABLE "quality_samples_terms" CASCADE;
  DROP TABLE "quality_samples" CASCADE;
  DROP TABLE "link_checks" CASCADE;
  DROP TABLE "link_checks_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_quality_samples_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_link_checks_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'purgeReviewReports', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'purgeReviewReports', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_quality_samples_id_idx";
  DROP INDEX "payload_locked_documents_rels_link_checks_id_idx";
  ALTER TABLE "references" DROP COLUMN "url_dead";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "quality_samples_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "link_checks_id";
  ALTER TABLE "editorial_standards" DROP COLUMN "sample_articles";
  ALTER TABLE "editorial_standards" DROP COLUMN "sample_terms";
  DROP TYPE "public"."enum_quality_samples_articles_findings";
  DROP TYPE "public"."enum_quality_samples_articles_level";
  DROP TYPE "public"."enum_quality_samples_articles_metadata";
  DROP TYPE "public"."enum_quality_samples_articles_sources";
  DROP TYPE "public"."enum_quality_samples_articles_links";
  DROP TYPE "public"."enum_quality_samples_articles_terminology";
  DROP TYPE "public"."enum_quality_samples_terms_findings";
  DROP TYPE "public"."enum_quality_samples_terms_metadata";
  DROP TYPE "public"."enum_quality_samples_terms_sources";
  DROP TYPE "public"."enum_quality_samples_terms_links";
  DROP TYPE "public"."enum_quality_samples_terms_terminology";
  DROP TYPE "public"."enum_quality_samples_status";
  DROP TYPE "public"."enum_link_checks_status";
  DROP TYPE "public"."enum_link_checks_reason";`)
}
