import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_editorial_decisions_kind" AS ENUM('policyException', 'complaint', 'followUp', 'reviewException', 'reviewExceptionRevoked', 'withdrawal');
  CREATE TYPE "public"."enum_editorial_decisions_complaint_complainant" AS ENUM('reader', 'author', 'reviewer', 'other');
  CREATE TYPE "public"."enum_editorial_decisions_complaint_outcome" AS ENUM('upheld', 'partlyUpheld', 'rejected');
  CREATE TABLE "editorial_decisions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum_editorial_decisions_kind" NOT NULL,
  	"summary" varchar NOT NULL,
  	"article_id" integer,
  	"decision" varchar NOT NULL,
  	"rationale" varchar NOT NULL,
  	"policy_clause" varchar,
  	"policy_approval" varchar,
  	"complaint_complainant" "enum_editorial_decisions_complaint_complainant",
  	"complaint_received_at" timestamp(3) with time zone,
  	"complaint_outcome" "enum_editorial_decisions_complaint_outcome",
  	"complaint_independent" boolean DEFAULT true,
  	"complaint_independence_note" varchar,
  	"complaint_notified_at" timestamp(3) with time zone,
  	"follows_id" integer,
  	"note" varchar,
  	"decided_by_id" integer,
  	"decided_by_name" varchar,
  	"decided_at" timestamp(3) with time zone,
  	"withdrawal_id" integer,
  	"recorded_by_id" integer,
  	"recorded_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "editorial_decisions_id" integer;
  ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_follows_id_editorial_decisions_id_fk" FOREIGN KEY ("follows_id") REFERENCES "public"."editorial_decisions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_withdrawal_id_article_withdrawals_id_fk" FOREIGN KEY ("withdrawal_id") REFERENCES "public"."article_withdrawals"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "editorial_decisions" ADD CONSTRAINT "editorial_decisions_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "editorial_decisions_kind_idx" ON "editorial_decisions" USING btree ("kind");
  CREATE INDEX "editorial_decisions_article_idx" ON "editorial_decisions" USING btree ("article_id");
  CREATE INDEX "editorial_decisions_follows_idx" ON "editorial_decisions" USING btree ("follows_id");
  CREATE INDEX "editorial_decisions_decided_by_idx" ON "editorial_decisions" USING btree ("decided_by_id");
  CREATE INDEX "editorial_decisions_decided_at_idx" ON "editorial_decisions" USING btree ("decided_at");
  CREATE INDEX "editorial_decisions_withdrawal_idx" ON "editorial_decisions" USING btree ("withdrawal_id");
  CREATE INDEX "editorial_decisions_recorded_by_idx" ON "editorial_decisions" USING btree ("recorded_by_id");
  CREATE INDEX "editorial_decisions_recorded_at_idx" ON "editorial_decisions" USING btree ("recorded_at");
  CREATE INDEX "editorial_decisions_updated_at_idx" ON "editorial_decisions" USING btree ("updated_at");
  CREATE INDEX "editorial_decisions_created_at_idx" ON "editorial_decisions" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_editorial_decisions_fk" FOREIGN KEY ("editorial_decisions_id") REFERENCES "public"."editorial_decisions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_editorial_decisions_id_idx" ON "payload_locked_documents_rels" USING btree ("editorial_decisions_id");`)

  // Decisions taken before the log existed: withdrawals (P2-20) and the review exceptions
  // articles hold now (P2-18), as the server would have entered them.
  await db.execute(sql`
  INSERT INTO "editorial_decisions"
    ("kind", "summary", "article_id", "decision", "rationale", "note", "decided_by_id",
     "decided_by_name", "decided_at", "withdrawal_id", "recorded_by_id", "recorded_at")
  SELECT 'withdrawal', 'سحب مقالة — ' || COALESCE(a."code", a."title_ar"), w."article_id",
    'سُحبت المقالة، وبقي رابطها بإشعار السحب وسببه.', w."reason", w."internal_note",
    w."scientific_editor_id", COALESCE(NULLIF(TRIM(u."name"), ''), u."email"),
    COALESCE(w."withdrawn_at", w."created_at"), w."id", w."decided_by_id", now()
  FROM "article_withdrawals" w
  JOIN "articles" a ON a."id" = w."article_id"
  JOIN "users" u ON u."id" = w."scientific_editor_id";

  INSERT INTO "editorial_decisions"
    ("kind", "summary", "article_id", "decision", "rationale", "decided_by_id",
     "decided_by_name", "decided_at", "recorded_at")
  SELECT 'reviewException', 'استثناء من الحد الأدنى للمراجعة — ' || COALESCE(a."code", a."title_ar"),
    a."id", 'أُذن بنشر المقالة دون الحد الأدنى للمراجعة المقرر لمستواها.',
    TRIM(a."review_exception_reason"), a."review_exception_granted_by_id",
    COALESCE(NULLIF(TRIM(u."name"), ''), u."email"),
    COALESCE(a."review_exception_granted_at", a."updated_at"), now()
  FROM "articles" a
  LEFT JOIN "users" u ON u."id" = a."review_exception_granted_by_id"
  WHERE a."review_exception_granted" = true
    AND NULLIF(TRIM(a."review_exception_reason"), '') IS NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "editorial_decisions" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "editorial_decisions" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_editorial_decisions_fk";
  
  DROP INDEX "payload_locked_documents_rels_editorial_decisions_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "editorial_decisions_id";
  DROP TYPE "public"."enum_editorial_decisions_kind";
  DROP TYPE "public"."enum_editorial_decisions_complaint_complainant";
  DROP TYPE "public"."enum_editorial_decisions_complaint_outcome";`)
}
