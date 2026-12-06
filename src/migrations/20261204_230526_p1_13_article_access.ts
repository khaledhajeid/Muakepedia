import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles" ADD COLUMN "latest_node_id" integer;
  ALTER TABLE "_articles_v" ADD COLUMN "version_latest_node_id" integer;
  ALTER TABLE "articles" ADD CONSTRAINT "articles_latest_node_id_classification_nodes_id_fk" FOREIGN KEY ("latest_node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_latest_node_id_classification_nodes_id_fk" FOREIGN KEY ("version_latest_node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "articles_latest_node_idx" ON "articles" USING btree ("latest_node_id");
  CREATE INDEX "_articles_v_version_version_latest_node_idx" ON "_articles_v" USING btree ("version_latest_node_id");`)

  // Backfill: the latest version's placement (drafts never write the main row), else the
  // published one.
  await db.execute(sql`
  UPDATE "_articles_v" SET "version_latest_node_id" = "version_primary_node_id";
  UPDATE "articles" a SET "latest_node_id" = COALESCE(
    (SELECT v."version_primary_node_id" FROM "_articles_v" v
      WHERE v."parent_id" = a."id" AND v."latest" = true LIMIT 1),
    a."primary_node_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles" DROP CONSTRAINT IF EXISTS "articles_latest_node_id_classification_nodes_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT IF EXISTS "_articles_v_version_latest_node_id_classification_nodes_id_fk";
  
  DROP INDEX IF EXISTS "articles_latest_node_idx";
  DROP INDEX IF EXISTS "_articles_v_version_version_latest_node_idx";
  ALTER TABLE "articles" DROP COLUMN "latest_node_id";
  ALTER TABLE "_articles_v" DROP COLUMN "version_latest_node_id";`)
}
