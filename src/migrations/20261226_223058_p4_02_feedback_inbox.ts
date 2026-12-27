import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_feedback_outcome" AS ENUM('accepted', 'partly', 'declined');
  CREATE TYPE "public"."enum_feedback_complainant" AS ENUM('reader', 'author', 'reviewer', 'other');
  CREATE TYPE "public"."enum_feedback_status" AS ENUM('new', 'inProgress', 'closed');
  CREATE TABLE "feedback_notes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar NOT NULL,
  	"by_id" integer,
  	"at" timestamp(3) with time zone
  );
  
  ALTER TABLE "feedback" ADD COLUMN "outcome" "enum_feedback_outcome";
  ALTER TABLE "feedback" ADD COLUMN "reply" varchar;
  ALTER TABLE "feedback" ADD COLUMN "complainant" "enum_feedback_complainant";
  ALTER TABLE "feedback" ADD COLUMN "rationale" varchar;
  ALTER TABLE "feedback" ADD COLUMN "independent" boolean DEFAULT true;
  ALTER TABLE "feedback" ADD COLUMN "independence_note" varchar;
  ALTER TABLE "feedback" ADD COLUMN "status" "enum_feedback_status" DEFAULT 'new' NOT NULL;
  ALTER TABLE "feedback" ADD COLUMN "assignee_id" integer;
  ALTER TABLE "feedback" ADD COLUMN "told_at" timestamp(3) with time zone;
  ALTER TABLE "feedback" ADD COLUMN "closed_at" timestamp(3) with time zone;
  ALTER TABLE "feedback" ADD COLUMN "closed_by_id" integer;
  ALTER TABLE "feedback" ADD COLUMN "decision_id" integer;
  ALTER TABLE "feedback_notes" ADD CONSTRAINT "feedback_notes_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "feedback_notes" ADD CONSTRAINT "feedback_notes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."feedback"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "feedback_notes_order_idx" ON "feedback_notes" USING btree ("_order");
  CREATE INDEX "feedback_notes_parent_id_idx" ON "feedback_notes" USING btree ("_parent_id");
  CREATE INDEX "feedback_notes_by_idx" ON "feedback_notes" USING btree ("by_id");
  ALTER TABLE "feedback" ADD CONSTRAINT "feedback_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "feedback" ADD CONSTRAINT "feedback_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "feedback" ADD CONSTRAINT "feedback_decision_id_editorial_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."editorial_decisions"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "feedback_status_idx" ON "feedback" USING btree ("status");
  CREATE INDEX "feedback_assignee_idx" ON "feedback" USING btree ("assignee_id");
  CREATE INDEX "feedback_closed_by_idx" ON "feedback" USING btree ("closed_by_id");
  CREATE INDEX "feedback_decision_idx" ON "feedback" USING btree ("decision_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "feedback_notes" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "feedback_notes" CASCADE;
  ALTER TABLE "feedback" DROP CONSTRAINT "feedback_assignee_id_users_id_fk";
  
  ALTER TABLE "feedback" DROP CONSTRAINT "feedback_closed_by_id_users_id_fk";
  
  ALTER TABLE "feedback" DROP CONSTRAINT "feedback_decision_id_editorial_decisions_id_fk";
  
  DROP INDEX "feedback_status_idx";
  DROP INDEX "feedback_assignee_idx";
  DROP INDEX "feedback_closed_by_idx";
  DROP INDEX "feedback_decision_idx";
  ALTER TABLE "feedback" DROP COLUMN "outcome";
  ALTER TABLE "feedback" DROP COLUMN "reply";
  ALTER TABLE "feedback" DROP COLUMN "complainant";
  ALTER TABLE "feedback" DROP COLUMN "rationale";
  ALTER TABLE "feedback" DROP COLUMN "independent";
  ALTER TABLE "feedback" DROP COLUMN "independence_note";
  ALTER TABLE "feedback" DROP COLUMN "status";
  ALTER TABLE "feedback" DROP COLUMN "assignee_id";
  ALTER TABLE "feedback" DROP COLUMN "told_at";
  ALTER TABLE "feedback" DROP COLUMN "closed_at";
  ALTER TABLE "feedback" DROP COLUMN "closed_by_id";
  ALTER TABLE "feedback" DROP COLUMN "decision_id";
  DROP TYPE "public"."enum_feedback_outcome";
  DROP TYPE "public"."enum_feedback_complainant";
  DROP TYPE "public"."enum_feedback_status";`)
}
