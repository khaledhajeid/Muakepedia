import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_team_members_group" AS ENUM('leadership', 'editorial', 'knowledgeEngineering', 'advisory', 'technical');
  CREATE TYPE "public"."enum_site_settings_socials_platform" AS ENUM('x', 'facebook', 'instagram', 'youtube', 'linkedin', 'telegram', 'whatsapp', 'tiktok');
  CREATE TYPE "public"."enum_editorial_policy_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__editorial_policy_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "team_members" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"role" varchar,
  	"group" "enum_team_members_group" NOT NULL,
  	"order" numeric DEFAULT 0,
  	"bio" varchar,
  	"photo_id" integer,
  	"author_id" integer,
  	"listed" boolean DEFAULT false,
  	"email" varchar,
  	"contactable" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"prefix" varchar DEFAULT 'documents',
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "site_settings_socials" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"platform" "enum_site_settings_socials_platform" NOT NULL,
  	"url" varchar NOT NULL
  );
  
  CREATE TABLE "site_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"contact_email" varchar,
  	"phone" varchar,
  	"address" varchar,
  	"banner_enabled" boolean DEFAULT false,
  	"banner_text" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "home" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"hero_title" varchar DEFAULT 'موسوعة مُواكب عربي العلمية' NOT NULL,
  	"hero_text" varchar DEFAULT 'موسوعة علمية عربية تنتظم مقالاتها في شجرة تصنيف معرفي.',
  	"featured_limit" numeric DEFAULT 6 NOT NULL,
  	"latest_limit" numeric DEFAULT 6 NOT NULL,
  	"show_index" boolean DEFAULT true,
  	"show_newsletter" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "about" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar DEFAULT 'عن الموسوعة' NOT NULL,
  	"intro" varchar,
  	"body" jsonb,
  	"team_heading" varchar DEFAULT 'فريق العمل',
  	"team_intro" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "editorial_policy" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar DEFAULT 'السياسة التحريرية',
  	"version_label" varchar,
  	"effective_date" timestamp(3) with time zone,
  	"change_summary" varchar,
  	"body" jsonb,
  	"pdf_id" integer,
  	"_status" "enum_editorial_policy_status" DEFAULT 'draft',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "_editorial_policy_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_title" varchar DEFAULT 'السياسة التحريرية',
  	"version_version_label" varchar,
  	"version_effective_date" timestamp(3) with time zone,
  	"version_change_summary" varchar,
  	"version_body" jsonb,
  	"version_pdf_id" integer,
  	"version__status" "enum__editorial_policy_v_version_status" DEFAULT 'draft',
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "team_members_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documents_id" integer;
  ALTER TABLE "team_members" ADD CONSTRAINT "team_members_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "team_members" ADD CONSTRAINT "team_members_author_id_authors_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."authors"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings_socials" ADD CONSTRAINT "site_settings_socials_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "editorial_policy" ADD CONSTRAINT "editorial_policy_pdf_id_documents_id_fk" FOREIGN KEY ("pdf_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_editorial_policy_v" ADD CONSTRAINT "_editorial_policy_v_version_pdf_id_documents_id_fk" FOREIGN KEY ("version_pdf_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "team_members_group_idx" ON "team_members" USING btree ("group");
  CREATE INDEX "team_members_photo_idx" ON "team_members" USING btree ("photo_id");
  CREATE INDEX "team_members_author_idx" ON "team_members" USING btree ("author_id");
  CREATE INDEX "team_members_listed_idx" ON "team_members" USING btree ("listed");
  CREATE INDEX "team_members_updated_at_idx" ON "team_members" USING btree ("updated_at");
  CREATE INDEX "team_members_created_at_idx" ON "team_members" USING btree ("created_at");
  CREATE INDEX "documents_updated_at_idx" ON "documents" USING btree ("updated_at");
  CREATE INDEX "documents_created_at_idx" ON "documents" USING btree ("created_at");
  CREATE UNIQUE INDEX "documents_filename_idx" ON "documents" USING btree ("filename");
  CREATE INDEX "site_settings_socials_order_idx" ON "site_settings_socials" USING btree ("_order");
  CREATE INDEX "site_settings_socials_parent_id_idx" ON "site_settings_socials" USING btree ("_parent_id");
  CREATE INDEX "editorial_policy_pdf_idx" ON "editorial_policy" USING btree ("pdf_id");
  CREATE INDEX "editorial_policy__status_idx" ON "editorial_policy" USING btree ("_status");
  CREATE INDEX "_editorial_policy_v_version_version_pdf_idx" ON "_editorial_policy_v" USING btree ("version_pdf_id");
  CREATE INDEX "_editorial_policy_v_version_version__status_idx" ON "_editorial_policy_v" USING btree ("version__status");
  CREATE INDEX "_editorial_policy_v_created_at_idx" ON "_editorial_policy_v" USING btree ("created_at");
  CREATE INDEX "_editorial_policy_v_updated_at_idx" ON "_editorial_policy_v" USING btree ("updated_at");
  CREATE INDEX "_editorial_policy_v_latest_idx" ON "_editorial_policy_v" USING btree ("latest");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_team_members_fk" FOREIGN KEY ("team_members_id") REFERENCES "public"."team_members"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documents_fk" FOREIGN KEY ("documents_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_team_members_id_idx" ON "payload_locked_documents_rels" USING btree ("team_members_id");
  CREATE INDEX "payload_locked_documents_rels_documents_id_idx" ON "payload_locked_documents_rels" USING btree ("documents_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "team_members" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "documents" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings_socials" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "site_settings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "home" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "about" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "editorial_policy" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_editorial_policy_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "team_members" CASCADE;
  DROP TABLE "documents" CASCADE;
  DROP TABLE "site_settings_socials" CASCADE;
  DROP TABLE "site_settings" CASCADE;
  DROP TABLE "home" CASCADE;
  DROP TABLE "about" CASCADE;
  DROP TABLE "editorial_policy" CASCADE;
  DROP TABLE "_editorial_policy_v" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_team_members_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_documents_fk";
  
  DROP INDEX IF EXISTS "payload_locked_documents_rels_team_members_id_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_documents_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "team_members_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documents_id";
  DROP TYPE "public"."enum_team_members_group";
  DROP TYPE "public"."enum_site_settings_socials_platform";
  DROP TYPE "public"."enum_editorial_policy_status";
  DROP TYPE "public"."enum__editorial_policy_v_version_status";`)
}
