import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "article_withdrawals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer NOT NULL,
  	"reason" varchar NOT NULL,
  	"scientific_editor_id" integer NOT NULL,
  	"internal_note" varchar,
  	"withdrawn_at" timestamp(3) with time zone,
  	"decided_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "article_withdrawals_id" integer;
  ALTER TABLE "article_withdrawals" ADD CONSTRAINT "article_withdrawals_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "article_withdrawals" ADD CONSTRAINT "article_withdrawals_scientific_editor_id_users_id_fk" FOREIGN KEY ("scientific_editor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "article_withdrawals" ADD CONSTRAINT "article_withdrawals_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "article_withdrawals_article_idx" ON "article_withdrawals" USING btree ("article_id");
  CREATE INDEX "article_withdrawals_scientific_editor_idx" ON "article_withdrawals" USING btree ("scientific_editor_id");
  CREATE INDEX "article_withdrawals_withdrawn_at_idx" ON "article_withdrawals" USING btree ("withdrawn_at");
  CREATE INDEX "article_withdrawals_decided_by_idx" ON "article_withdrawals" USING btree ("decided_by_id");
  CREATE INDEX "article_withdrawals_updated_at_idx" ON "article_withdrawals" USING btree ("updated_at");
  CREATE INDEX "article_withdrawals_created_at_idx" ON "article_withdrawals" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_article_withdrawals_fk" FOREIGN KEY ("article_withdrawals_id") REFERENCES "public"."article_withdrawals"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_article_withdrawals_id_idx" ON "payload_locked_documents_rels" USING btree ("article_withdrawals_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "article_withdrawals" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "article_withdrawals" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_article_withdrawals_fk";
  
  DROP INDEX "payload_locked_documents_rels_article_withdrawals_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "article_withdrawals_id";`)
}
