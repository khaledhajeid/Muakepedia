import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_redirects_target_type" AS ENUM('article', 'node', 'path');
  CREATE TYPE "public"."enum_redirects_reason" AS ENUM('manual', 'slugChange');
  ALTER TYPE "public"."enum_node_changes_type" ADD VALUE 'merged' BEFORE 'deleted';
  CREATE TABLE "redirects" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"from" varchar NOT NULL,
  	"target_type" "enum_redirects_target_type" DEFAULT 'article' NOT NULL,
  	"to_article_id" integer,
  	"to_node_id" integer,
  	"to_path" varchar,
  	"reason" "enum_redirects_reason" DEFAULT 'manual',
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "articles" ADD COLUMN "merged_into_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_merged_into_id" integer;
  ALTER TABLE "classification_nodes" ADD COLUMN "merged_into_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "redirects_id" integer;
  ALTER TABLE "redirects" ADD CONSTRAINT "redirects_to_article_id_articles_id_fk" FOREIGN KEY ("to_article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "redirects" ADD CONSTRAINT "redirects_to_node_id_classification_nodes_id_fk" FOREIGN KEY ("to_node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "redirects_from_idx" ON "redirects" USING btree ("from");
  CREATE INDEX "redirects_to_article_idx" ON "redirects" USING btree ("to_article_id");
  CREATE INDEX "redirects_to_node_idx" ON "redirects" USING btree ("to_node_id");
  CREATE INDEX "redirects_updated_at_idx" ON "redirects" USING btree ("updated_at");
  CREATE INDEX "redirects_created_at_idx" ON "redirects" USING btree ("created_at");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_merged_into_id_articles_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_merged_into_id_articles_id_fk" FOREIGN KEY ("version_merged_into_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "classification_nodes" ADD CONSTRAINT "classification_nodes_merged_into_id_classification_nodes_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_redirects_fk" FOREIGN KEY ("redirects_id") REFERENCES "public"."redirects"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_merged_into_idx" ON "articles" USING btree ("merged_into_id");
  CREATE INDEX "_articles_v_version_version_merged_into_idx" ON "_articles_v" USING btree ("version_merged_into_id");
  CREATE INDEX "classification_nodes_merged_into_idx" ON "classification_nodes" USING btree ("merged_into_id");
  CREATE INDEX "payload_locked_documents_rels_redirects_id_idx" ON "payload_locked_documents_rels" USING btree ("redirects_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "redirects" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "redirects" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT IF EXISTS "articles_merged_into_id_articles_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT IF EXISTS "_articles_v_version_merged_into_id_articles_id_fk";
  
  ALTER TABLE "classification_nodes" DROP CONSTRAINT IF EXISTS "classification_nodes_merged_into_id_classification_nodes_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_redirects_fk";
  
  ALTER TABLE "node_changes" ALTER COLUMN "type" SET DATA TYPE text;
  UPDATE "node_changes" SET "type" = 'archived' WHERE "type" = 'merged';
  DROP TYPE "public"."enum_node_changes_type";
  CREATE TYPE "public"."enum_node_changes_type" AS ENUM('created', 'updated', 'moved', 'statusChanged', 'archived', 'deleted', 'linkAdded', 'linkUpdated', 'linkRemoved');
  ALTER TABLE "node_changes" ALTER COLUMN "type" SET DATA TYPE "public"."enum_node_changes_type" USING "type"::"public"."enum_node_changes_type";
  DROP INDEX IF EXISTS "articles_merged_into_idx";
  DROP INDEX IF EXISTS "_articles_v_version_version_merged_into_idx";
  DROP INDEX IF EXISTS "classification_nodes_merged_into_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_redirects_id_idx";
  ALTER TABLE "articles" DROP COLUMN "merged_into_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_merged_into_id";
  ALTER TABLE "classification_nodes" DROP COLUMN "merged_into_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "redirects_id";
  DROP TYPE "public"."enum_redirects_target_type";
  DROP TYPE "public"."enum_redirects_reason";`)
}
