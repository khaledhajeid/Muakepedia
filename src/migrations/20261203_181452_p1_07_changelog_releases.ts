import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_node_changes_entity" AS ENUM('node', 'link');
  CREATE TYPE "public"."enum_node_changes_type" AS ENUM('created', 'updated', 'moved', 'statusChanged', 'archived', 'deleted', 'linkAdded', 'linkUpdated', 'linkRemoved');
  CREATE TYPE "public"."enum_tree_releases_status" AS ENUM('draft', 'published');
  CREATE TABLE "node_changes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"entity" "enum_node_changes_entity" NOT NULL,
  	"type" "enum_node_changes_type" NOT NULL,
  	"node_id" integer,
  	"node_code" varchar,
  	"target_id" integer,
  	"link_id" integer,
  	"link_label" varchar,
  	"reason" varchar,
  	"diff" jsonb,
  	"release_id" integer,
  	"approver_id" integer,
  	"summary" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "tree_releases" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version" varchar NOT NULL,
  	"summary" varchar,
  	"status" "enum_tree_releases_status" DEFAULT 'draft' NOT NULL,
  	"published_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "node_changes_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tree_releases_id" integer;
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_node_id_classification_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_target_id_classification_nodes_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."classification_nodes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_link_id_node_relations_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."node_relations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_release_id_tree_releases_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."tree_releases"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "node_changes" ADD CONSTRAINT "node_changes_approver_id_users_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "node_changes_type_idx" ON "node_changes" USING btree ("type");
  CREATE INDEX "node_changes_node_idx" ON "node_changes" USING btree ("node_id");
  CREATE INDEX "node_changes_node_code_idx" ON "node_changes" USING btree ("node_code");
  CREATE INDEX "node_changes_target_idx" ON "node_changes" USING btree ("target_id");
  CREATE INDEX "node_changes_link_idx" ON "node_changes" USING btree ("link_id");
  CREATE INDEX "node_changes_release_idx" ON "node_changes" USING btree ("release_id");
  CREATE INDEX "node_changes_approver_idx" ON "node_changes" USING btree ("approver_id");
  CREATE INDEX "node_changes_updated_at_idx" ON "node_changes" USING btree ("updated_at");
  CREATE INDEX "node_changes_created_at_idx" ON "node_changes" USING btree ("created_at");
  CREATE UNIQUE INDEX "tree_releases_version_idx" ON "tree_releases" USING btree ("version");
  CREATE INDEX "tree_releases_updated_at_idx" ON "tree_releases" USING btree ("updated_at");
  CREATE INDEX "tree_releases_created_at_idx" ON "tree_releases" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_node_changes_fk" FOREIGN KEY ("node_changes_id") REFERENCES "public"."node_changes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tree_releases_fk" FOREIGN KEY ("tree_releases_id") REFERENCES "public"."tree_releases"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_node_changes_id_idx" ON "payload_locked_documents_rels" USING btree ("node_changes_id");
  CREATE INDEX "payload_locked_documents_rels_tree_releases_id_idx" ON "payload_locked_documents_rels" USING btree ("tree_releases_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Generated order dropped the tables (CASCADE removes these FKs) before dropping the
  // FKs by name, which fails; detach payload_locked_documents_rels first.
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_node_changes_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_tree_releases_fk";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_node_changes_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_tree_releases_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "node_changes_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tree_releases_id";
  DROP TABLE "node_changes" CASCADE;
  DROP TABLE "tree_releases" CASCADE;
  DROP TYPE "public"."enum_node_changes_entity";
  DROP TYPE "public"."enum_node_changes_type";
  DROP TYPE "public"."enum_tree_releases_status";`)
}
