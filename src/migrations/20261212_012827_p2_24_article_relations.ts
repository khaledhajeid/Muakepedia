import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_articles_relations_type" AS ENUM('broader', 'narrower', 'related');
  CREATE TYPE "public"."enum__articles_v_version_relations_type" AS ENUM('broader', 'narrower', 'related');
  CREATE TABLE "articles_relations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"article_id" integer,
  	"type" "enum_articles_relations_type" DEFAULT 'related',
  	"note" varchar
  );
  
  CREATE TABLE "_articles_v_version_relations" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer,
  	"type" "enum__articles_v_version_relations_type" DEFAULT 'related',
  	"note" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "editorial_standards" ADD COLUMN "min_relations" numeric;
  ALTER TABLE "articles_relations" ADD CONSTRAINT "articles_relations_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "articles_relations" ADD CONSTRAINT "articles_relations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_relations" ADD CONSTRAINT "_articles_v_version_relations_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_version_relations" ADD CONSTRAINT "_articles_v_version_relations_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_relations_order_idx" ON "articles_relations" USING btree ("_order");
  CREATE INDEX "articles_relations_parent_id_idx" ON "articles_relations" USING btree ("_parent_id");
  CREATE INDEX "articles_relations_article_idx" ON "articles_relations" USING btree ("article_id");
  CREATE INDEX "_articles_v_version_relations_order_idx" ON "_articles_v_version_relations" USING btree ("_order");
  CREATE INDEX "_articles_v_version_relations_parent_id_idx" ON "_articles_v_version_relations" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_relations_article_idx" ON "_articles_v_version_relations" USING btree ("article_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "articles_relations" CASCADE;
  DROP TABLE "_articles_v_version_relations" CASCADE;
  ALTER TABLE "editorial_standards" DROP COLUMN "min_relations";
  DROP TYPE "public"."enum_articles_relations_type";
  DROP TYPE "public"."enum__articles_v_version_relations_type";`)
}
