import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_capabilities" AS ENUM('knowledgeEngineer');
  CREATE TYPE "public"."enum_users_role" AS ENUM('superAdmin', 'editor', 'reviewer');
  CREATE TABLE "users_capabilities" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "enum_users_capabilities",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  ALTER TABLE "users" ADD COLUMN "name" varchar;
  ALTER TABLE "users" ADD COLUMN "role" "enum_users_role" DEFAULT 'reviewer' NOT NULL;
  ALTER TABLE "users" ADD COLUMN "supervisor_id" integer;
  ALTER TABLE "users" ADD COLUMN "active" boolean DEFAULT true;
  ALTER TABLE "users_capabilities" ADD CONSTRAINT "users_capabilities_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_capabilities_order_idx" ON "users_capabilities" USING btree ("order");
  CREATE INDEX "users_capabilities_parent_idx" ON "users_capabilities" USING btree ("parent_id");
  ALTER TABLE "users" ADD CONSTRAINT "users_supervisor_id_users_id_fk" FOREIGN KEY ("supervisor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "users_supervisor_idx" ON "users" USING btree ("supervisor_id");`)

  // Accounts created before roles existed all had full access (create-first-user or a
  // Super-Admin seed). Keep them Super Admins so nobody is locked out by the column default.
  await db.execute(sql`UPDATE "users" SET "role" = 'superAdmin';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users_capabilities" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "users_capabilities" CASCADE;
  ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_supervisor_id_users_id_fk";
  
  DROP INDEX IF EXISTS "users_supervisor_idx";
  ALTER TABLE "users" DROP COLUMN "name";
  ALTER TABLE "users" DROP COLUMN "role";
  ALTER TABLE "users" DROP COLUMN "supervisor_id";
  ALTER TABLE "users" DROP COLUMN "active";
  DROP TYPE "public"."enum_users_capabilities";
  DROP TYPE "public"."enum_users_role";`)
}
