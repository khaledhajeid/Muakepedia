import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_editorial_standards_a_tier_rule" AS ENUM('majority', 'half', 'one', 'topTwo');
  CREATE TYPE "public"."enum_editorial_standards_b_tier_rule" AS ENUM('majority', 'half', 'one', 'topTwo');
  CREATE TYPE "public"."enum_editorial_standards_c_tier_rule" AS ENUM('majority', 'half', 'one', 'topTwo');
  CREATE TYPE "public"."enum_editorial_standards_d_tier_rule" AS ENUM('majority', 'half', 'one', 'topTwo');
  CREATE TABLE "editorial_standards_a_sections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL
  );
  
  CREATE TABLE "editorial_standards_b_sections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL
  );
  
  CREATE TABLE "editorial_standards_c_sections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL
  );
  
  CREATE TABLE "editorial_standards_d_sections" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL
  );
  
  CREATE TABLE "editorial_standards" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"a_min_references" numeric DEFAULT 10 NOT NULL,
  	"a_tier_rule" "enum_editorial_standards_a_tier_rule" DEFAULT 'majority' NOT NULL,
  	"a_review_months" numeric DEFAULT 12,
  	"a_weight" numeric DEFAULT 5 NOT NULL,
  	"a_annual_sample" boolean DEFAULT false,
  	"b_min_references" numeric DEFAULT 6 NOT NULL,
  	"b_tier_rule" "enum_editorial_standards_b_tier_rule" DEFAULT 'half' NOT NULL,
  	"b_review_months" numeric DEFAULT 12,
  	"b_weight" numeric DEFAULT 3 NOT NULL,
  	"b_annual_sample" boolean DEFAULT false,
  	"c_min_references" numeric DEFAULT 3 NOT NULL,
  	"c_tier_rule" "enum_editorial_standards_c_tier_rule" DEFAULT 'one' NOT NULL,
  	"c_review_months" numeric DEFAULT 18,
  	"c_weight" numeric DEFAULT 2 NOT NULL,
  	"c_annual_sample" boolean DEFAULT false,
  	"d_min_references" numeric DEFAULT 1 NOT NULL,
  	"d_tier_rule" "enum_editorial_standards_d_tier_rule" DEFAULT 'topTwo' NOT NULL,
  	"d_review_months" numeric,
  	"d_weight" numeric DEFAULT 1 NOT NULL,
  	"d_annual_sample" boolean DEFAULT true,
  	"target_items" numeric DEFAULT 1000 NOT NULL,
  	"target_date" timestamp(3) with time zone DEFAULT '2027-06-30' NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "editorial_standards_a_sections" ADD CONSTRAINT "editorial_standards_a_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."editorial_standards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "editorial_standards_b_sections" ADD CONSTRAINT "editorial_standards_b_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."editorial_standards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "editorial_standards_c_sections" ADD CONSTRAINT "editorial_standards_c_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."editorial_standards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "editorial_standards_d_sections" ADD CONSTRAINT "editorial_standards_d_sections_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."editorial_standards"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "editorial_standards_a_sections_order_idx" ON "editorial_standards_a_sections" USING btree ("_order");
  CREATE INDEX "editorial_standards_a_sections_parent_id_idx" ON "editorial_standards_a_sections" USING btree ("_parent_id");
  CREATE INDEX "editorial_standards_b_sections_order_idx" ON "editorial_standards_b_sections" USING btree ("_order");
  CREATE INDEX "editorial_standards_b_sections_parent_id_idx" ON "editorial_standards_b_sections" USING btree ("_parent_id");
  CREATE INDEX "editorial_standards_c_sections_order_idx" ON "editorial_standards_c_sections" USING btree ("_order");
  CREATE INDEX "editorial_standards_c_sections_parent_id_idx" ON "editorial_standards_c_sections" USING btree ("_parent_id");
  CREATE INDEX "editorial_standards_d_sections_order_idx" ON "editorial_standards_d_sections" USING btree ("_order");
  CREATE INDEX "editorial_standards_d_sections_parent_id_idx" ON "editorial_standards_d_sections" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "editorial_standards_a_sections" CASCADE;
  DROP TABLE "editorial_standards_b_sections" CASCADE;
  DROP TABLE "editorial_standards_c_sections" CASCADE;
  DROP TABLE "editorial_standards_d_sections" CASCADE;
  DROP TABLE "editorial_standards" CASCADE;
  DROP TYPE "public"."enum_editorial_standards_a_tier_rule";
  DROP TYPE "public"."enum_editorial_standards_b_tier_rule";
  DROP TYPE "public"."enum_editorial_standards_c_tier_rule";
  DROP TYPE "public"."enum_editorial_standards_d_tier_rule";`)
}
