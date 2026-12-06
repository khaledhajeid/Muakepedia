import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

import { formatReference } from '@/lib/cite/apa'
import type { CslItem } from '@/lib/csl'

/*
 * P2-09: source tier, archived copy and the rendered house-style entry on references.
 * Existing references get their `apa` text from their stored CSL item; their tier stays
 * empty until an editor picks one (the form asks on the next save).
 */

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_references_tier" AS ENUM('1', '2', '3');
  ALTER TABLE "references" ADD COLUMN "tier" "enum_references_tier";
  ALTER TABLE "references" ADD COLUMN "archive_url" varchar;
  ALTER TABLE "references" ADD COLUMN "apa" varchar;`)

  const { rows } = await db.execute(sql`SELECT "id", "csl" FROM "references"`)
  for (const row of rows as { id: number; csl: CslItem | null }[]) {
    if (!row.csl || typeof row.csl !== 'object') continue
    const { text } = formatReference({ ...row.csl, id: String(row.id) })
    await db.execute(sql`UPDATE "references" SET "apa" = ${text} WHERE "id" = ${row.id}`)
  }
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "references" DROP COLUMN "tier";
  ALTER TABLE "references" DROP COLUMN "archive_url";
  ALTER TABLE "references" DROP COLUMN "apa";
  DROP TYPE "public"."enum_references_tier";`)
}
