import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_references_contributors_role" AS ENUM('author', 'editor', 'translator');
  CREATE TYPE "public"."enum_references_contributors_kind" AS ENUM('person', 'organization');
  CREATE TYPE "public"."enum_references_type" AS ENUM('book', 'chapter', 'article-journal', 'paper-conference', 'thesis', 'report', 'entry-encyclopedia', 'article-newspaper', 'article-magazine', 'webpage', 'dataset', 'manuscript');
  CREATE TYPE "public"."enum_references_language" AS ENUM('ar', 'en', 'fr', 'de', 'es', 'tr', 'fa');
  CREATE TABLE "references_contributors" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"role" "enum_references_contributors_role" DEFAULT 'author' NOT NULL,
  	"kind" "enum_references_contributors_kind" DEFAULT 'person' NOT NULL,
  	"family" varchar,
  	"given" varchar,
  	"name" varchar
  );
  
  CREATE TABLE "references" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"type" "enum_references_type" DEFAULT 'book' NOT NULL,
  	"language" "enum_references_language",
  	"title" varchar NOT NULL,
  	"year" numeric,
  	"month" numeric,
  	"day" numeric,
  	"container_title" varchar,
  	"collection_title" varchar,
  	"collection_number" varchar,
  	"publisher" varchar,
  	"publisher_place" varchar,
  	"edition" varchar,
  	"volume" varchar,
  	"issue" varchar,
  	"number" varchar,
  	"page" varchar,
  	"number_of_pages" varchar,
  	"genre" varchar,
  	"archive" varchar,
  	"archive_location" varchar,
  	"doi" varchar,
  	"isbn" varchar,
  	"issn" varchar,
  	"url" varchar,
  	"accessed" timestamp(3) with time zone,
  	"note" varchar,
  	"label" varchar,
  	"csl" jsonb,
  	"sort_key" varchar,
  	"created_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "references_id" integer;
  ALTER TABLE "references_contributors" ADD CONSTRAINT "references_contributors_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."references"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "references" ADD CONSTRAINT "references_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "references_contributors_order_idx" ON "references_contributors" USING btree ("_order");
  CREATE INDEX "references_contributors_parent_id_idx" ON "references_contributors" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "references_doi_idx" ON "references" USING btree ("doi");
  CREATE INDEX "references_sort_key_idx" ON "references" USING btree ("sort_key");
  CREATE INDEX "references_created_by_idx" ON "references" USING btree ("created_by_id");
  CREATE INDEX "references_updated_at_idx" ON "references" USING btree ("updated_at");
  CREATE INDEX "references_created_at_idx" ON "references" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_references_fk" FOREIGN KEY ("references_id") REFERENCES "public"."references"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_references_id_idx" ON "payload_locked_documents_rels" USING btree ("references_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Locked-document links first: dropping the tables with CASCADE would remove their key.
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_references_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_references_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "references_id";
  DROP TABLE "references_contributors" CASCADE;
  DROP TABLE "references" CASCADE;
  DROP TYPE "public"."enum_references_contributors_role";
  DROP TYPE "public"."enum_references_contributors_kind";
  DROP TYPE "public"."enum_references_type";
  DROP TYPE "public"."enum_references_language";`)
}
