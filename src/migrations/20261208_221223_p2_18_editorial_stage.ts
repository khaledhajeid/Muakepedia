import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_articles_reviews_kind" AS ENUM('editorial', 'internal', 'specialist', 'external', 'terminology');
  CREATE TYPE "public"."enum_articles_stage" AS ENUM('draft', 'editing', 'peerReview', 'approved', 'published', 'underRevision', 'withdrawn');
  CREATE TYPE "public"."enum_articles_review_level" AS ENUM('external', 'specialist', 'terminology', 'editorial', 'none');
  CREATE TYPE "public"."enum__articles_v_version_reviews_kind" AS ENUM('editorial', 'internal', 'specialist', 'external', 'terminology');
  CREATE TYPE "public"."enum__articles_v_version_stage" AS ENUM('draft', 'editing', 'peerReview', 'approved', 'published', 'underRevision', 'withdrawn');
  CREATE TYPE "public"."enum__articles_v_version_review_level" AS ENUM('external', 'specialist', 'terminology', 'editorial', 'none');
  CREATE TABLE "articles_reviews" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "enum_articles_reviews_kind",
  	"completed_at" timestamp(3) with time zone,
  	"reviewer_id" integer,
  	"reviewer_name" varchar,
  	"note" varchar,
  	"recorded_by_id" integer
  );
  
  CREATE TABLE "_articles_v_version_reviews" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum__articles_v_version_reviews_kind",
  	"completed_at" timestamp(3) with time zone,
  	"reviewer_id" integer,
  	"reviewer_name" varchar,
  	"note" varchar,
  	"recorded_by_id" integer,
  	"_uuid" varchar
  );
  
  ALTER TABLE "articles" ADD COLUMN "review_exception_granted" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "review_exception_reason" varchar;
  ALTER TABLE "articles" ADD COLUMN "review_exception_granted_by_id" integer;
  ALTER TABLE "articles" ADD COLUMN "review_exception_granted_at" timestamp(3) with time zone;
  ALTER TABLE "articles" ADD COLUMN "stage" "enum_articles_stage" DEFAULT 'draft';
  ALTER TABLE "articles" ADD COLUMN "review_level" "enum_articles_review_level" DEFAULT 'none';
  ALTER TABLE "_articles_v" ADD COLUMN "version_review_exception_granted" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_review_exception_reason" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_review_exception_granted_by_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_review_exception_granted_at" timestamp(3) with time zone;
  ALTER TABLE "_articles_v" ADD COLUMN "version_stage" "enum__articles_v_version_stage" DEFAULT 'draft';
  ALTER TABLE "_articles_v" ADD COLUMN "version_review_level" "enum__articles_v_version_review_level" DEFAULT 'none';
  ALTER TABLE "articles_reviews" ADD CONSTRAINT "articles_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "articles_reviews" ADD CONSTRAINT "articles_reviews_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "articles_reviews" ADD CONSTRAINT "articles_reviews_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_reviews" ADD CONSTRAINT "_articles_v_version_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_version_reviews" ADD CONSTRAINT "_articles_v_version_reviews_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_version_reviews" ADD CONSTRAINT "_articles_v_version_reviews_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_reviews_order_idx" ON "articles_reviews" USING btree ("_order");
  CREATE INDEX "articles_reviews_parent_id_idx" ON "articles_reviews" USING btree ("_parent_id");
  CREATE INDEX "articles_reviews_reviewer_idx" ON "articles_reviews" USING btree ("reviewer_id");
  CREATE INDEX "articles_reviews_recorded_by_idx" ON "articles_reviews" USING btree ("recorded_by_id");
  CREATE INDEX "_articles_v_version_reviews_order_idx" ON "_articles_v_version_reviews" USING btree ("_order");
  CREATE INDEX "_articles_v_version_reviews_parent_id_idx" ON "_articles_v_version_reviews" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_reviews_reviewer_idx" ON "_articles_v_version_reviews" USING btree ("reviewer_id");
  CREATE INDEX "_articles_v_version_reviews_recorded_by_idx" ON "_articles_v_version_reviews" USING btree ("recorded_by_id");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_review_exception_granted_by_id_users_id_fk" FOREIGN KEY ("review_exception_granted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_review_exception_granted_by_id_users_id_fk" FOREIGN KEY ("version_review_exception_granted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "articles_review_exception_review_exception_granted_by_idx" ON "articles" USING btree ("review_exception_granted_by_id");
  CREATE INDEX "articles_stage_idx" ON "articles" USING btree ("stage");
  CREATE INDEX "_articles_v_version_review_exception_version_review_exce_idx" ON "_articles_v" USING btree ("version_review_exception_granted_by_id");
  CREATE INDEX "_articles_v_version_version_stage_idx" ON "_articles_v" USING btree ("version_stage");`)
  // Articles published before stages existed are at the «published» stage.
  await db.execute(sql`
   UPDATE "articles" SET "stage" = 'published' WHERE "published_at" IS NOT NULL;
   UPDATE "_articles_v" SET "version_stage" = 'published' WHERE "version_published_at" IS NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles_reviews" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_reviews" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "articles_reviews" CASCADE;
  DROP TABLE "_articles_v_version_reviews" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT "articles_review_exception_granted_by_id_users_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT "_articles_v_version_review_exception_granted_by_id_users_id_fk";
  
  DROP INDEX "articles_review_exception_review_exception_granted_by_idx";
  DROP INDEX "articles_stage_idx";
  DROP INDEX "_articles_v_version_review_exception_version_review_exce_idx";
  DROP INDEX "_articles_v_version_version_stage_idx";
  ALTER TABLE "articles" DROP COLUMN "review_exception_granted";
  ALTER TABLE "articles" DROP COLUMN "review_exception_reason";
  ALTER TABLE "articles" DROP COLUMN "review_exception_granted_by_id";
  ALTER TABLE "articles" DROP COLUMN "review_exception_granted_at";
  ALTER TABLE "articles" DROP COLUMN "stage";
  ALTER TABLE "articles" DROP COLUMN "review_level";
  ALTER TABLE "_articles_v" DROP COLUMN "version_review_exception_granted";
  ALTER TABLE "_articles_v" DROP COLUMN "version_review_exception_reason";
  ALTER TABLE "_articles_v" DROP COLUMN "version_review_exception_granted_by_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_review_exception_granted_at";
  ALTER TABLE "_articles_v" DROP COLUMN "version_stage";
  ALTER TABLE "_articles_v" DROP COLUMN "version_review_level";
  DROP TYPE "public"."enum_articles_reviews_kind";
  DROP TYPE "public"."enum_articles_stage";
  DROP TYPE "public"."enum_articles_review_level";
  DROP TYPE "public"."enum__articles_v_version_reviews_kind";
  DROP TYPE "public"."enum__articles_v_version_stage";
  DROP TYPE "public"."enum__articles_v_version_review_level";`)
}
