import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_revision_requests_status" AS ENUM('pending', 'changesRequested', 'approved', 'rejected', 'withdrawn');
  CREATE TABLE "revision_requests_comments" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"body" varchar NOT NULL,
  	"author_id" integer,
  	"at" timestamp(3) with time zone
  );
  
  CREATE TABLE "revision_requests" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer NOT NULL,
  	"status" "enum_revision_requests_status" DEFAULT 'pending' NOT NULL,
  	"note" varchar,
  	"submitter_id" integer,
  	"assigned_editor_id" integer,
  	"decided_by_id" integer,
  	"submitted_at" timestamp(3) with time zone,
  	"decided_at" timestamp(3) with time zone,
  	"version" numeric,
  	"base_version" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "articles_rels" ADD COLUMN "users_id" integer;
  ALTER TABLE "_articles_v_rels" ADD COLUMN "users_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "revision_requests_id" integer;
  ALTER TABLE "revision_requests_comments" ADD CONSTRAINT "revision_requests_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "revision_requests_comments" ADD CONSTRAINT "revision_requests_comments_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."revision_requests"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_submitter_id_users_id_fk" FOREIGN KEY ("submitter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_assigned_editor_id_users_id_fk" FOREIGN KEY ("assigned_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "revision_requests" ADD CONSTRAINT "revision_requests_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "revision_requests_comments_order_idx" ON "revision_requests_comments" USING btree ("_order");
  CREATE INDEX "revision_requests_comments_parent_id_idx" ON "revision_requests_comments" USING btree ("_parent_id");
  CREATE INDEX "revision_requests_comments_author_idx" ON "revision_requests_comments" USING btree ("author_id");
  CREATE INDEX "revision_requests_article_idx" ON "revision_requests" USING btree ("article_id");
  CREATE INDEX "revision_requests_status_idx" ON "revision_requests" USING btree ("status");
  CREATE INDEX "revision_requests_submitter_idx" ON "revision_requests" USING btree ("submitter_id");
  CREATE INDEX "revision_requests_assigned_editor_idx" ON "revision_requests" USING btree ("assigned_editor_id");
  CREATE INDEX "revision_requests_decided_by_idx" ON "revision_requests" USING btree ("decided_by_id");
  CREATE INDEX "revision_requests_submitted_at_idx" ON "revision_requests" USING btree ("submitted_at");
  CREATE INDEX "revision_requests_updated_at_idx" ON "revision_requests" USING btree ("updated_at");
  CREATE INDEX "revision_requests_created_at_idx" ON "revision_requests" USING btree ("created_at");
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_revision_requests_fk" FOREIGN KEY ("revision_requests_id") REFERENCES "public"."revision_requests"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_rels_users_id_idx" ON "articles_rels" USING btree ("users_id");
  CREATE INDEX "_articles_v_rels_users_id_idx" ON "_articles_v_rels" USING btree ("users_id");
  CREATE INDEX "payload_locked_documents_rels_revision_requests_id_idx" ON "payload_locked_documents_rels" USING btree ("revision_requests_id");`)

  // Backfill: an article whose latest version is a draft last saved by a reviewer holds that
  // reviewer's unpublished changes, which only their supervising editor may now publish.
  await db.execute(sql`
  INSERT INTO "_articles_v_rels" ("order", "parent_id", "path", "users_id")
  SELECT 1, v."id", 'version.pendingReviewers', v."version_last_edited_by_id"
    FROM "_articles_v" v JOIN "users" u ON u."id" = v."version_last_edited_by_id"
   WHERE v."latest" = true AND v."version__status" = 'draft' AND u."role" = 'reviewer';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "revision_requests_comments" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "revision_requests" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "revision_requests_comments" CASCADE;
  DROP TABLE "revision_requests" CASCADE;
  ALTER TABLE "articles_rels" DROP CONSTRAINT IF EXISTS "articles_rels_users_fk";
  
  ALTER TABLE "_articles_v_rels" DROP CONSTRAINT IF EXISTS "_articles_v_rels_users_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_revision_requests_fk";
  
  DROP INDEX IF EXISTS "articles_rels_users_id_idx";
  DROP INDEX IF EXISTS "_articles_v_rels_users_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_revision_requests_id_idx";
  DELETE FROM "_articles_v_rels" WHERE "users_id" IS NOT NULL;
  DELETE FROM "articles_rels" WHERE "users_id" IS NOT NULL;
  ALTER TABLE "articles_rels" DROP COLUMN "users_id";
  ALTER TABLE "_articles_v_rels" DROP COLUMN "users_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "revision_requests_id";
  DROP TYPE "public"."enum_revision_requests_status";`)
}
