import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_theoretical_framework_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__theoretical_framework_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "theoretical_framework" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar DEFAULT 'الإطار النظري للموسوعية البحثية الانتقائية',
  	"version_label" varchar,
  	"effective_date" timestamp(3) with time zone,
  	"change_summary" varchar,
  	"body" jsonb,
  	"pdf_id" integer,
  	"_status" "enum_theoretical_framework_status" DEFAULT 'draft',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_theoretical_framework_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_title" varchar DEFAULT 'الإطار النظري للموسوعية البحثية الانتقائية',
  	"version_version_label" varchar,
  	"version_effective_date" timestamp(3) with time zone,
  	"version_change_summary" varchar,
  	"version_body" jsonb,
  	"version_pdf_id" integer,
  	"version__status" "enum__theoretical_framework_v_version_status" DEFAULT 'draft',
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "editorial_policy" ALTER COLUMN "title" SET DEFAULT 'السياسة التحريرية والعلمية';
  ALTER TABLE "_editorial_policy_v" ALTER COLUMN "version_title" SET DEFAULT 'السياسة التحريرية والعلمية';
  ALTER TABLE "theoretical_framework" ADD CONSTRAINT "theoretical_framework_pdf_id_documents_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_theoretical_framework_v" ADD CONSTRAINT "_theoretical_framework_v_version_pdf_id_documents_id_fk" FOREIGN KEY ("version_pdf_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "theoretical_framework_pdf_idx" ON "theoretical_framework" USING btree ("pdf_id");
  CREATE INDEX "theoretical_framework__status_idx" ON "theoretical_framework" USING btree ("_status");
  CREATE INDEX "_theoretical_framework_v_version_version_pdf_idx" ON "_theoretical_framework_v" USING btree ("version_pdf_id");
  CREATE INDEX "_theoretical_framework_v_version_version__status_idx" ON "_theoretical_framework_v" USING btree ("version__status");
  CREATE INDEX "_theoretical_framework_v_created_at_idx" ON "_theoretical_framework_v" USING btree ("created_at");
  CREATE INDEX "_theoretical_framework_v_updated_at_idx" ON "_theoretical_framework_v" USING btree ("updated_at");
  CREATE INDEX "_theoretical_framework_v_latest_idx" ON "_theoretical_framework_v" USING btree ("latest");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "theoretical_framework" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_theoretical_framework_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "theoretical_framework" CASCADE;
  DROP TABLE "_theoretical_framework_v" CASCADE;
  ALTER TABLE "editorial_policy" ALTER COLUMN "title" SET DEFAULT 'السياسة التحريرية';
  ALTER TABLE "_editorial_policy_v" ALTER COLUMN "version_title" SET DEFAULT 'السياسة التحريرية';
  DROP TYPE "public"."enum_theoretical_framework_status";
  DROP TYPE "public"."enum__theoretical_framework_v_version_status";`)
}
