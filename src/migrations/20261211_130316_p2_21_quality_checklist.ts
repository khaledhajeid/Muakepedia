import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_article_checklists_items_item" AS ENUM('level', 'code', 'definition', 'claimsSourced', 'minReferences', 'referencesConsulted', 'originality', 'terms', 'novelty', 'review', 'disclosures', 'media', 'links', 'metadata', 'language', 'signature');
  CREATE TYPE "public"."enum_article_checklists_items_method" AS ENUM('auto', 'attested', 'both', 'signed');
  CREATE TABLE "article_checklists_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"item" "enum_article_checklists_items_item" NOT NULL,
  	"method" "enum_article_checklists_items_method" NOT NULL
  );
  
  CREATE TABLE "article_checklists" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer NOT NULL,
  	"version" varchar NOT NULL,
  	"signed_by_id" integer,
  	"signed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "articles" ADD COLUMN "checklist_definition" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_claims_sourced" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_references_consulted" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_originality" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_terms" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_novelty" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_disclosures" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_links" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_language" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_signed" boolean DEFAULT false;
  ALTER TABLE "articles" ADD COLUMN "checklist_signed_by_id" integer;
  ALTER TABLE "articles" ADD COLUMN "checklist_signed_at" timestamp(3) with time zone;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_definition" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_claims_sourced" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_references_consulted" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_originality" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_terms" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_novelty" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_disclosures" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_links" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_language" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_signed" boolean DEFAULT false;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_signed_by_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_checklist_signed_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "article_checklists_id" integer;
  ALTER TABLE "article_checklists_items" ADD CONSTRAINT "article_checklists_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."article_checklists"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "article_checklists" ADD CONSTRAINT "article_checklists_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "article_checklists" ADD CONSTRAINT "article_checklists_signed_by_id_users_id_fk" FOREIGN KEY ("signed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "article_checklists_items_order_idx" ON "article_checklists_items" USING btree ("_order");
  CREATE INDEX "article_checklists_items_parent_id_idx" ON "article_checklists_items" USING btree ("_parent_id");
  CREATE INDEX "article_checklists_article_idx" ON "article_checklists" USING btree ("article_id");
  CREATE INDEX "article_checklists_version_idx" ON "article_checklists" USING btree ("version");
  CREATE INDEX "article_checklists_signed_by_idx" ON "article_checklists" USING btree ("signed_by_id");
  CREATE INDEX "article_checklists_updated_at_idx" ON "article_checklists" USING btree ("updated_at");
  CREATE INDEX "article_checklists_created_at_idx" ON "article_checklists" USING btree ("created_at");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_checklist_signed_by_id_users_id_fk" FOREIGN KEY ("checklist_signed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_checklist_signed_by_id_users_id_fk" FOREIGN KEY ("version_checklist_signed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_article_checklists_fk" FOREIGN KEY ("article_checklists_id") REFERENCES "public"."article_checklists"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_checklist_checklist_signed_by_idx" ON "articles" USING btree ("checklist_signed_by_id");
  CREATE INDEX "_articles_v_version_checklist_version_checklist_signed_b_idx" ON "_articles_v" USING btree ("version_checklist_signed_by_id");
  CREATE INDEX "payload_locked_documents_rels_article_checklists_id_idx" ON "payload_locked_documents_rels" USING btree ("article_checklists_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "article_checklists_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "article_checklists" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "article_checklists_items" CASCADE;
  DROP TABLE "article_checklists" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT "articles_checklist_signed_by_id_users_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT "_articles_v_version_checklist_signed_by_id_users_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_article_checklists_fk";
  
  DROP INDEX "articles_checklist_checklist_signed_by_idx";
  DROP INDEX "_articles_v_version_checklist_version_checklist_signed_b_idx";
  DROP INDEX "payload_locked_documents_rels_article_checklists_id_idx";
  ALTER TABLE "articles" DROP COLUMN "checklist_definition";
  ALTER TABLE "articles" DROP COLUMN "checklist_claims_sourced";
  ALTER TABLE "articles" DROP COLUMN "checklist_references_consulted";
  ALTER TABLE "articles" DROP COLUMN "checklist_originality";
  ALTER TABLE "articles" DROP COLUMN "checklist_terms";
  ALTER TABLE "articles" DROP COLUMN "checklist_novelty";
  ALTER TABLE "articles" DROP COLUMN "checklist_disclosures";
  ALTER TABLE "articles" DROP COLUMN "checklist_links";
  ALTER TABLE "articles" DROP COLUMN "checklist_language";
  ALTER TABLE "articles" DROP COLUMN "checklist_signed";
  ALTER TABLE "articles" DROP COLUMN "checklist_signed_by_id";
  ALTER TABLE "articles" DROP COLUMN "checklist_signed_at";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_definition";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_claims_sourced";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_references_consulted";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_originality";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_terms";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_novelty";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_disclosures";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_links";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_language";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_signed";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_signed_by_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_checklist_signed_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "article_checklists_id";
  DROP TYPE "public"."enum_article_checklists_items_item";
  DROP TYPE "public"."enum_article_checklists_items_method";`)
}
