import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

/**
 * Stable article identifiers (docs/PLAN.md §2): `MAA-000001`, independent of title, slug or
 * placement, never reused. Numbers come from a Postgres sequence, so a number handed out is
 * gone even if the article is later deleted or its creating transaction rolls back (a gap
 * is fine; a reused code is not). The migration creates the sequence. On first use each
 * process also makes sure it exists and stands past every code in the table: development
 * databases are built by schema push, which drops sequences it does not know about.
 */

export const ARTICLE_CODE = /^MAA-\d{6,}$/
export const ARTICLE_SEQUENCE = 'articles_code_seq'

/** `123` → `MAA-000123` (more digits once past 999999). */
export function formatArticleCode(n: number): string {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`Invalid article number: ${n}`)
  return `MAA-${String(n).padStart(6, '0')}`
}

type Drizzle = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }

let ensured: Promise<unknown> | undefined

/**
 * The next unused code. Runs outside the request's transaction on purpose. Retries once
 * with the sequence re-ensured, for a development server whose schema push dropped it
 * after this process first ensured it.
 */
export async function nextArticleCode(payload: Payload, retry = true): Promise<string> {
  const db = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  ensured ??= db
    .execute(sql.raw(`CREATE SEQUENCE IF NOT EXISTS "${ARTICLE_SEQUENCE}" START 1`))
    .then(() =>
      db.execute(
        sql.raw(`SELECT setval('"${ARTICLE_SEQUENCE}"', t.m) FROM (
          SELECT max(substring(code FROM 5)::bigint) AS m FROM "articles" WHERE code ~ '^MAA-[0-9]+$'
        ) t WHERE t.m IS NOT NULL AND t.m >= (SELECT last_value FROM "${ARTICLE_SEQUENCE}")`),
      ),
    )
    .catch((error) => {
      ensured = undefined
      throw error
    })
  await ensured
  try {
    const { rows } = await db.execute(sql.raw(`SELECT nextval('"${ARTICLE_SEQUENCE}"') AS n`))
    return formatArticleCode(Number((rows[0] as { n: string | number }).n))
  } catch (error) {
    if (!retry) throw error
    ensured = undefined
    return nextArticleCode(payload, false)
  }
}
