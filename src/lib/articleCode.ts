import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

/**
 * Stable record identifiers (docs/PLAN.md §2): `MAA-000001` for articles, `MAC-…` for concepts
 * and `MAT-…` for terms (P2-26), `MAD-0001` for research dossiers (P2-27), independent of title, slug or placement, never reused.
 * Numbers come from a Postgres sequence per kind, so a number handed out is gone even if the
 * record is later deleted or its creating transaction rolls back (a gap is fine; a reused
 * code is not). The migrations create the sequences. On first use each process also makes
 * sure the sequence exists and stands past every code in its table: development databases
 * are built by schema push, which drops sequences it does not know about.
 */

type CodeKind = { prefix: string; table: string; sequence: string; digits?: number }

export const CODE_KINDS = {
  article: { prefix: 'MAA', table: 'articles', sequence: 'articles_code_seq' },
  concept: { prefix: 'MAC', table: 'concepts', sequence: 'concepts_code_seq' },
  term: { prefix: 'MAT', table: 'terms', sequence: 'terms_code_seq' },
  dossier: { prefix: 'MAD', table: 'dossiers', sequence: 'dossiers_code_seq', digits: 4 },
} as const satisfies Record<string, CodeKind>
export type CodeKindName = keyof typeof CODE_KINDS

export const ARTICLE_CODE = /^MAA-\d{6,}$/
export const CONCEPT_CODE = /^MAC-\d{6,}$/
export const TERM_CODE = /^MAT-\d{6,}$/
export const DOSSIER_CODE = /^MAD-\d{4,}$/
export const ARTICLE_SEQUENCE = CODE_KINDS.article.sequence

/** `123` → `MAA-000123` (more digits once past 999999); dossiers have four (`MAD-0123`). */
export function formatCode(prefix: string, n: number, digits = 6): string {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`Invalid ${prefix} number: ${n}`)
  return `${prefix}-${String(n).padStart(digits, '0')}`
}

export const formatArticleCode = (n: number): string => formatCode('MAA', n)

type Drizzle = { execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }

const ensured = new Map<CodeKindName, Promise<unknown>>()

/**
 * The next unused code of a kind. Runs outside the request's transaction on purpose. Retries
 * once with the sequence re-ensured, for a development server whose schema push dropped it
 * after this process first ensured it.
 */
export async function nextCode(
  payload: Payload,
  kind: CodeKindName,
  retry = true,
): Promise<string> {
  const { prefix, table, sequence } = CODE_KINDS[kind]
  const digits = (CODE_KINDS[kind] as CodeKind).digits ?? 6
  const db = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  let ready = ensured.get(kind)
  if (!ready) {
    ready = db
      .execute(sql.raw(`CREATE SEQUENCE IF NOT EXISTS "${sequence}" START 1`))
      .then(() =>
        db.execute(
          sql.raw(`SELECT setval('"${sequence}"', t.m) FROM (
            SELECT max(substring(code FROM ${prefix.length + 2})::bigint) AS m FROM "${table}"
            WHERE code ~ '^${prefix}-[0-9]+$'
          ) t WHERE t.m IS NOT NULL AND t.m >= (SELECT last_value FROM "${sequence}")`),
        ),
      )
      .catch((error) => {
        ensured.delete(kind)
        throw error
      })
    ensured.set(kind, ready)
  }
  await ready
  try {
    const { rows } = await db.execute(sql.raw(`SELECT nextval('"${sequence}"') AS n`))
    return formatCode(prefix, Number((rows[0] as { n: string | number }).n), digits)
  } catch (error) {
    if (!retry) throw error
    ensured.delete(kind)
    return nextCode(payload, kind, false)
  }
}

export const nextArticleCode = (payload: Payload): Promise<string> => nextCode(payload, 'article')
