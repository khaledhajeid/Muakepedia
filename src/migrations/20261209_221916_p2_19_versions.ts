import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_articles_changelog_kind" AS ENUM('first', 'minor', 'substantial', 'restore');
  CREATE TYPE "public"."enum_articles_correction_kind" AS ENUM('minor', 'substantial');
  CREATE TYPE "public"."enum__articles_v_version_changelog_kind" AS ENUM('first', 'minor', 'substantial', 'restore');
  CREATE TYPE "public"."enum__articles_v_version_correction_kind" AS ENUM('minor', 'substantial');
  CREATE TABLE "articles_changelog" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"version" varchar,
  	"date" timestamp(3) with time zone,
  	"kind" "enum_articles_changelog_kind",
  	"note" varchar,
  	"reason" varchar
  );
  
  CREATE TABLE "_articles_v_version_changelog" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"version" varchar,
  	"date" timestamp(3) with time zone,
  	"kind" "enum__articles_v_version_changelog_kind",
  	"note" varchar,
  	"reason" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "articles" ADD COLUMN "version_number" varchar;
  ALTER TABLE "articles" ADD COLUMN "correction_kind" "enum_articles_correction_kind" DEFAULT 'minor';
  ALTER TABLE "articles" ADD COLUMN "correction_note" varchar;
  ALTER TABLE "articles" ADD COLUMN "correction_reason" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_version_number" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_correction_kind" "enum__articles_v_version_correction_kind" DEFAULT 'minor';
  ALTER TABLE "_articles_v" ADD COLUMN "version_correction_note" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_correction_reason" varchar;
  ALTER TABLE "articles_changelog" ADD CONSTRAINT "articles_changelog_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_changelog" ADD CONSTRAINT "_articles_v_version_changelog_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_changelog_order_idx" ON "articles_changelog" USING btree ("_order");
  CREATE INDEX "articles_changelog_parent_id_idx" ON "articles_changelog" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_changelog_order_idx" ON "_articles_v_version_changelog" USING btree ("_order");
  CREATE INDEX "_articles_v_version_changelog_parent_id_idx" ON "_articles_v_version_changelog" USING btree ("_parent_id");
  CREATE INDEX "articles_version_number_idx" ON "articles" USING btree ("version_number");
  CREATE INDEX "_articles_v_version_version_version_number_idx" ON "_articles_v" USING btree ("version_version_number");`)
  // Articles published before versions existed are version 1.0.
  await db.execute(sql`
   UPDATE "articles" SET "version_number" = '1.0' WHERE "published_at" IS NOT NULL;
   UPDATE "_articles_v" SET "version_version_number" = '1.0'
     WHERE "version_published_at" IS NOT NULL;`)
}


export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles_changelog" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_changelog" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "articles_changelog" CASCADE;
  DROP TABLE "_articles_v_version_changelog" CASCADE;
  DROP INDEX "articles_version_number_idx";
  DROP INDEX "_articles_v_version_version_version_number_idx";
  ALTER TABLE "articles" DROP COLUMN "version_number";
  ALTER TABLE "articles" DROP COLUMN "correction_kind";
  ALTER TABLE "articles" DROP COLUMN "correction_note";
  ALTER TABLE "articles" DROP COLUMN "correction_reason";
  ALTER TABLE "_articles_v" DROP COLUMN "version_version_number";
  ALTER TABLE "_articles_v" DROP COLUMN "version_correction_kind";
  ALTER TABLE "_articles_v" DROP COLUMN "version_correction_note";
  ALTER TABLE "_articles_v" DROP COLUMN "version_correction_reason";
  DROP TYPE "public"."enum_articles_changelog_kind";
  DROP TYPE "public"."enum_articles_correction_kind";
  DROP TYPE "public"."enum__articles_v_version_changelog_kind";
  DROP TYPE "public"."enum__articles_v_version_correction_kind";`)
}
