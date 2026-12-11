import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_review_reports_source" AS ENUM('self', 'external');
  CREATE TYPE "public"."enum_review_reports_coi_financial" AS ENUM('no', 'yes');
  CREATE TYPE "public"."enum_review_reports_coi_relations" AS ENUM('no', 'yes');
  CREATE TYPE "public"."enum_review_reports_coi_other" AS ENUM('no', 'yes');
  CREATE TYPE "public"."enum_review_reports_ratings_accuracy_rating" AS ENUM('excellent', 'good', 'needsRevision', 'unacceptable');
  CREATE TYPE "public"."enum_review_reports_ratings_sourcing_rating" AS ENUM('excellent', 'good', 'needsRevision', 'unacceptable');
  CREATE TYPE "public"."enum_review_reports_ratings_coverage_rating" AS ENUM('excellent', 'good', 'needsRevision', 'unacceptable');
  CREATE TYPE "public"."enum_review_reports_ratings_terminology_rating" AS ENUM('excellent', 'good', 'needsRevision', 'unacceptable');
  CREATE TYPE "public"."enum_review_reports_recommendation" AS ENUM('accept', 'minor', 'reReview', 'reject');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'purgeReviewReports' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'purgeReviewReports' BEFORE 'schedulePublish';
  CREATE TABLE "review_reports" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar,
  	"article_id" integer NOT NULL,
  	"source" "enum_review_reports_source" DEFAULT 'self' NOT NULL,
  	"reviewer_name" varchar,
  	"capacity" varchar,
  	"coi_financial" "enum_review_reports_coi_financial" NOT NULL,
  	"coi_financial_details" varchar,
  	"coi_relations" "enum_review_reports_coi_relations" NOT NULL,
  	"coi_relations_details" varchar,
  	"coi_other" "enum_review_reports_coi_other" NOT NULL,
  	"coi_other_details" varchar,
  	"coi_attested" boolean DEFAULT false,
  	"ratings_accuracy_rating" "enum_review_reports_ratings_accuracy_rating" NOT NULL,
  	"ratings_accuracy_reason" varchar NOT NULL,
  	"ratings_sourcing_rating" "enum_review_reports_ratings_sourcing_rating" NOT NULL,
  	"ratings_sourcing_reason" varchar NOT NULL,
  	"ratings_coverage_rating" "enum_review_reports_ratings_coverage_rating" NOT NULL,
  	"ratings_coverage_reason" varchar NOT NULL,
  	"ratings_terminology_rating" "enum_review_reports_ratings_terminology_rating" NOT NULL,
  	"ratings_terminology_reason" varchar NOT NULL,
  	"notes" varchar,
  	"recommendation" "enum_review_reports_recommendation" NOT NULL,
  	"recommendation_reason" varchar NOT NULL,
  	"reviewer_id" integer,
  	"version" varchar,
  	"conflict" boolean,
  	"submitted_by_id" integer,
  	"submitted_at" timestamp(3) with time zone,
  	"prefix" varchar DEFAULT 'review-reports',
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "payload_jobs_stats" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"stats" jsonb,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "articles_reviews" ADD COLUMN "report_id" integer;
  ALTER TABLE "_articles_v_version_reviews" ADD COLUMN "report_id" integer;
  ALTER TABLE "payload_jobs" ADD COLUMN "meta" jsonb;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "review_reports_id" integer;
  ALTER TABLE "editorial_standards" ADD COLUMN "report_retention_years" numeric;
  ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_submitted_by_id_users_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "review_reports_article_idx" ON "review_reports" USING btree ("article_id");
  CREATE INDEX "review_reports_reviewer_idx" ON "review_reports" USING btree ("reviewer_id");
  CREATE INDEX "review_reports_submitted_by_idx" ON "review_reports" USING btree ("submitted_by_id");
  CREATE INDEX "review_reports_submitted_at_idx" ON "review_reports" USING btree ("submitted_at");
  CREATE INDEX "review_reports_updated_at_idx" ON "review_reports" USING btree ("updated_at");
  CREATE INDEX "review_reports_created_at_idx" ON "review_reports" USING btree ("created_at");
  CREATE UNIQUE INDEX "review_reports_filename_idx" ON "review_reports" USING btree ("filename");
  ALTER TABLE "articles_reviews" ADD CONSTRAINT "articles_reviews_report_id_review_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."review_reports"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_version_reviews" ADD CONSTRAINT "_articles_v_version_reviews_report_id_review_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."review_reports"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_reports_fk" FOREIGN KEY ("review_reports_id") REFERENCES "public"."review_reports"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_reviews_report_idx" ON "articles_reviews" USING btree ("report_id");
  CREATE INDEX "_articles_v_version_reviews_report_idx" ON "_articles_v_version_reviews" USING btree ("report_id");
  CREATE INDEX "payload_locked_documents_rels_review_reports_id_idx" ON "payload_locked_documents_rels" USING btree ("review_reports_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "review_reports" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload_jobs_stats" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "review_reports" CASCADE;
  DROP TABLE "payload_jobs_stats" CASCADE;
  ALTER TABLE "articles_reviews" DROP CONSTRAINT "articles_reviews_report_id_review_reports_id_fk";
  
  ALTER TABLE "_articles_v_version_reviews" DROP CONSTRAINT "_articles_v_version_reviews_report_id_review_reports_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_review_reports_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "articles_reviews_report_idx";
  DROP INDEX "_articles_v_version_reviews_report_idx";
  DROP INDEX "payload_locked_documents_rels_review_reports_id_idx";
  ALTER TABLE "articles_reviews" DROP COLUMN "report_id";
  ALTER TABLE "_articles_v_version_reviews" DROP COLUMN "report_id";
  ALTER TABLE "payload_jobs" DROP COLUMN "meta";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "review_reports_id";
  ALTER TABLE "editorial_standards" DROP COLUMN "report_retention_years";
  DROP TYPE "public"."enum_review_reports_source";
  DROP TYPE "public"."enum_review_reports_coi_financial";
  DROP TYPE "public"."enum_review_reports_coi_relations";
  DROP TYPE "public"."enum_review_reports_coi_other";
  DROP TYPE "public"."enum_review_reports_ratings_accuracy_rating";
  DROP TYPE "public"."enum_review_reports_ratings_sourcing_rating";
  DROP TYPE "public"."enum_review_reports_ratings_coverage_rating";
  DROP TYPE "public"."enum_review_reports_ratings_terminology_rating";
  DROP TYPE "public"."enum_review_reports_recommendation";`)
}
