import type { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest } from 'payload'

type Db = { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }

/**
 * Runs one SQL statement inside the request's transaction (or outside any, when it has
 * none): for the few columns hooks set directly on a row, such as the live row of a
 * versioned article that a draft save never writes.
 */
export async function execute(req: PayloadRequest, query: ReturnType<typeof sql>) {
  const adapter = req.payload.db as unknown as {
    drizzle: Db
    sessions?: Record<string, { db: Db }>
  }
  const tx = req.transactionID ? adapter.sessions?.[String(await req.transactionID)]?.db : undefined
  await (tx ?? adapter.drizzle).execute(query)
}
