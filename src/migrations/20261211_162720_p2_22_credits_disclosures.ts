import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_articles_credited_reviewers_kind" AS ENUM('editorial', 'internal', 'specialist', 'external', 'terminology');
  CREATE TYPE "public"."enum_articles_disclosures_coi" AS ENUM('none', 'declared');
  CREATE TYPE "public"."enum_articles_disclosures_ai_use" AS ENUM('none', 'assisted', 'substantial');
  CREATE TYPE "public"."enum__articles_v_version_credited_reviewers_kind" AS ENUM('editorial', 'internal', 'specialist', 'external', 'terminology');
  CREATE TYPE "public"."enum__articles_v_version_disclosures_coi" AS ENUM('none', 'declared');
  CREATE TYPE "public"."enum__articles_v_version_disclosures_ai_use" AS ENUM('none', 'assisted', 'substantial');
  CREATE TABLE "articles_credited_reviewers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"kind" "enum_articles_credited_reviewers_kind"
  );
  
  CREATE TABLE "_articles_v_version_credited_reviewers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"kind" "enum__articles_v_version_credited_reviewers_kind",
  	"_uuid" varchar
  );
  
  ALTER TABLE "articles_reviews" ADD COLUMN "credited" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "scientific_editor_id" integer;
  ALTER TABLE "articles" ADD COLUMN "scientific_editor_name" varchar;
  ALTER TABLE "articles" ADD COLUMN "disclosures_coi" "enum_articles_disclosures_coi";
  ALTER TABLE "articles" ADD COLUMN "disclosures_coi_statement" varchar;
  ALTER TABLE "articles" ADD COLUMN "disclosures_ai_use" "enum_articles_disclosures_ai_use";
  ALTER TABLE "articles" ADD COLUMN "disclosures_ai_tools" varchar;
  ALTER TABLE "articles" ADD COLUMN "disclosures_ai_purpose" varchar;
  ALTER TABLE "articles" ADD COLUMN "disclosures_ai_statement" varchar;
  ALTER TABLE "articles" ADD COLUMN "acknowledgements" varchar;
  ALTER TABLE "_articles_v_version_reviews" ADD COLUMN "credited" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_scientific_editor_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_scientific_editor_name" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_coi" "enum__articles_v_version_disclosures_coi";
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_coi_statement" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_ai_use" "enum__articles_v_version_disclosures_ai_use";
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_ai_tools" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_ai_purpose" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_disclosures_ai_statement" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_acknowledgements" varchar;
  ALTER TABLE "authors" ADD COLUMN "user_id" integer;
  ALTER TABLE "articles_credited_reviewers" ADD CONSTRAINT "articles_credited_reviewers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_credited_reviewers" ADD CONSTRAINT "_articles_v_version_credited_reviewers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_credited_reviewers_order_idx" ON "articles_credited_reviewers" USING btree ("_order");
  CREATE INDEX "articles_credited_reviewers_parent_id_idx" ON "articles_credited_reviewers" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_credited_reviewers_order_idx" ON "_articles_v_version_credited_reviewers" USING btree ("_order");
  CREATE INDEX "_articles_v_version_credited_reviewers_parent_id_idx" ON "_articles_v_version_credited_reviewers" USING btree ("_parent_id");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_scientific_editor_id_users_id_fk" FOREIGN KEY ("scientific_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_scientific_editor_id_users_id_fk" FOREIGN KEY ("version_scientific_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "authors" ADD CONSTRAINT "authors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "articles_scientific_editor_idx" ON "articles" USING btree ("scientific_editor_id");
  CREATE INDEX "_articles_v_version_version_scientific_editor_idx" ON "_articles_v" USING btree ("version_scientific_editor_id");
  CREATE UNIQUE INDEX "authors_user_idx" ON "authors" USING btree ("user_id");
  ALTER TABLE "articles" DROP COLUMN "checklist_disclosures";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_disclosures";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles_credited_reviewers" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_credited_reviewers" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "articles_credited_reviewers" CASCADE;
  DROP TABLE "_articles_v_version_credited_reviewers" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT "articles_scientific_editor_id_users_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT "_articles_v_version_scientific_editor_id_users_id_fk";
  
  ALTER TABLE "authors" DROP CONSTRAINT "authors_user_id_users_id_fk";
  
  DROP INDEX "articles_scientific_editor_idx";
  DROP INDEX "_articles_v_version_version_scientific_editor_idx";
  DROP INDEX "authors_user_idx";
  ALTER TABLE "articles" ADD COLUMN "checklist_disclosures" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_disclosures" boolean DEFAULT false;
  ALTER TABLE "articles_reviews" DROP COLUMN "credited";
  ALTER TABLE "articles" DROP COLUMN "scientific_editor_id";
  ALTER TABLE "articles" DROP COLUMN "scientific_editor_name";
  ALTER TABLE "articles" DROP COLUMN "disclosures_coi";
  ALTER TABLE "articles" DROP COLUMN "disclosures_coi_statement";
  ALTER TABLE "articles" DROP COLUMN "disclosures_ai_use";
  ALTER TABLE "articles" DROP COLUMN "disclosures_ai_tools";
  ALTER TABLE "articles" DROP COLUMN "disclosures_ai_purpose";
  ALTER TABLE "articles" DROP COLUMN "disclosures_ai_statement";
  ALTER TABLE "articles" DROP COLUMN "acknowledgements";
  ALTER TABLE "_articles_v_version_reviews" DROP COLUMN "credited";
  ALTER TABLE "_articles_v" DROP COLUMN "version_scientific_editor_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_scientific_editor_name";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_coi";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_coi_statement";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_ai_use";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_ai_tools";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_ai_purpose";
  ALTER TABLE "_articles_v" DROP COLUMN "version_disclosures_ai_statement";
  ALTER TABLE "_articles_v" DROP COLUMN "version_acknowledgements";
  ALTER TABLE "authors" DROP COLUMN "user_id";
  DROP TYPE "public"."enum_articles_credited_reviewers_kind";
  DROP TYPE "public"."enum_articles_disclosures_coi";
  DROP TYPE "public"."enum_articles_disclosures_ai_use";
  DROP TYPE "public"."enum__articles_v_version_credited_reviewers_kind";
  DROP TYPE "public"."enum__articles_v_version_disclosures_coi";
  DROP TYPE "public"."enum__articles_v_version_disclosures_ai_use";`)
}
