import { sql } from '@payloadcms/db-postgres'
import type { PayloadRequest, TaskConfig } from 'payload'

import { relationId } from '@/access/roles'
import { type ReferenceInput, toCsl } from '@/lib/csl'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { revalidateSite } from '@/lib/revalidate'
import { every } from '@/lib/schedule'
import type { LinkCheck } from '@/payload-types'

import { probe } from './probe'
import { checkableUrl, doiOf, doiUrl, nextState } from './rules'
import { findArchivedCopy } from './wayback'

/*
 * The periodic check of external links (P5-07a; Doc 2 §5.2.5): the addresses and DOIs of the
 * reference library, and the links in the text of published articles. Each night the list of
 * links (`link-checks`, one row per address) is brought up to date, then those due are
 * checked, within a time limit: what doesn't fit waits for the next night, longest due first.
 *
 * A reference whose address is confirmed dead is marked (`urlDead`), and its entry in the
 * bibliography tells readers so beside the archived copy. For one with no archived copy, the
 * Wayback Machine is asked; what it finds is offered to an editor to look at and approve,
 * never published on its own (Doc 2 §5.2.3: sources are consulted, not assumed).
 */

export const LINK_CHECKS_SLUG = 'link-checks' as const

/**
 * Most links looked at in one night, and how long the run may take (Vercel stops it at 300 s):
 * listing and checking, then marking the references. What is left waits for the next night.
 */
const BATCH = 300
const BUDGET_MS = 150_000
const MARKING_MS = 60_000
const HOSTS_AT_ONCE = 8
/** Between two requests to the same host. */
const PAUSE_MS = 500

type Uses = { references: Set<number>; articles: Set<number> }

/** Every external link in use, and where. */
export async function collectLinks(req: PayloadRequest): Promise<Map<string, Uses>> {
  const links = new Map<string, Uses>()
  const add = (value: unknown, where: keyof Uses, id: number) => {
    const url = checkableUrl(value)
    if (!url) return
    const uses = links.get(url) ?? { references: new Set(), articles: new Set() }
    uses[where].add(id)
    links.set(url, uses)
  }

  const [references, articles] = await Promise.all([
    req.payload.find({
      collection: 'references',
      where: { or: [{ url: { exists: true } }, { doi: { exists: true } }] },
      pagination: false,
      depth: 0,
      select: { url: true, doi: true },
      overrideAccess: true,
      req,
    }),
    req.payload.find({
      collection: 'articles',
      where: PUBLIC_ARTICLES,
      pagination: false,
      depth: 0,
      select: { code: true },
      overrideAccess: true,
      req,
    }),
  ])
  for (const r of references.docs) {
    add(r.url, 'references', r.id)
    if (r.doi) add(doiUrl(r.doi), 'references', r.id)
  }
  if (articles.docs.length) {
    // Picked out by the database: the bodies would be most of what Neon's plan lets out.
    const ids = sql.join(
      articles.docs.map((a) => sql`${a.id}`),
      sql`, `,
    )
    const { rows } = (await req.payload.db.drizzle.execute(sql`
      SELECT DISTINCT a.id, link #>> '{}' AS url
      FROM articles a, jsonb_path_query(
        a.body, '$.** ? (@.type == "link" || @.type == "autolink").fields.url'
      ) AS link
      WHERE a.id IN (${ids})`)) as unknown as { rows: { id: number; url: string | null }[] }
    for (const row of rows) add(row.url, 'articles', Number(row.id))
  }
  return links
}

const idsOf = (values: unknown[] | null | undefined) =>
  (values ?? []).map((v) => relationId(v as never)).filter((id): id is number => id != null)

const same = (stored: unknown[] | null | undefined, now: Set<number>) => {
  const ids = idsOf(stored)
  return ids.length === now.size && ids.every((id) => now.has(id))
}

/** Whether an approved copy of a dead address has yet to reach one of these references. */
async function lacksCopy(req: PayloadRequest, references: number[]): Promise<boolean> {
  if (!references.length) return false
  const { totalDocs } = await req.payload.count({
    collection: 'references',
    where: { and: [{ id: { in: references } }, { archiveUrl: { exists: false } }] },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0
}

/** Adds the links that are new, drops those no longer used, and notes where each is used. */
export async function syncLinks(
  req: PayloadRequest,
  now = new Date(),
  stopAt = Infinity,
): Promise<void> {
  const links = await collectLinks(req)
  const { docs } = await req.payload.find({
    collection: LINK_CHECKS_SLUG,
    pagination: false,
    depth: 0,
    select: { url: true, references: true, articles: true, useArchive: true },
    overrideAccess: true,
    req,
  })
  const unused = docs.filter((d) => !links.has(d.url)).map((d) => d.id)
  if (unused.length) {
    await req.payload.db.deleteMany({
      collection: LINK_CHECKS_SLUG,
      where: { id: { in: unused } },
      req,
    })
  }
  const known = new Map(docs.map((d) => [d.url, d]))
  for (const [url, uses] of links) {
    if (Date.now() >= stopAt) return
    const row = known.get(url)
    const where = { references: [...uses.references], articles: [...uses.articles] }
    if (!row) {
      await req.payload.create({
        collection: LINK_CHECKS_SLUG,
        data: { url, status: 'pending', nextCheckAt: now.toISOString(), ...where },
        overrideAccess: true,
        req,
      })
    } else if (!same(row.references, uses.references) || !same(row.articles, uses.articles)) {
      // A copy was approved for the references there were: a new one asks the editor again.
      const had = new Set(idsOf(row.references))
      const added = where.references.filter((id) => !had.has(id))
      const again = row.useArchive && (await lacksCopy(req, added))
      await req.payload.update({
        collection: LINK_CHECKS_SLUG,
        id: row.id,
        data: { ...where, ...(again && { useArchive: false }) },
        overrideAccess: true,
        req,
      })
    }
  }
}

/**
 * Marks the references whose address is confirmed dead, and unmarks those that work again.
 * Written below the hooks: only a flag and the CSL item that carries it change, and a
 * reference saved before a rule it now breaks must be marked too.
 */
export async function markReferences(req: PayloadRequest, stopAt = Infinity): Promise<number> {
  const { docs: broken } = await req.payload.find({
    collection: LINK_CHECKS_SLUG,
    where: { status: { equals: 'broken' } },
    pagination: false,
    depth: 0,
    select: { url: true },
    overrideAccess: true,
    req,
  })
  const dead = new Set(broken.map((d) => d.url))
  const { docs } = await req.payload.find({
    collection: 'references',
    where: { url: { exists: true } },
    pagination: false,
    depth: 0,
    select: { url: true, urlDead: true },
    overrideAccess: true,
    req,
  })
  const changed = docs.filter((r) => Boolean(r.urlDead) !== dead.has(checkableUrl(r.url) ?? ''))
  let marked = 0
  for (const { id, urlDead: was } of changed) {
    if (Date.now() >= stopAt) break
    const urlDead = !was
    const r = await req.payload.findByID({
      collection: 'references',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    await req.payload.db.updateOne({
      collection: 'references',
      id: r.id,
      data: { urlDead, csl: toCsl({ ...r, urlDead } as ReferenceInput) },
      req,
    })
    marked++
  }
  if (marked) await revalidateSite()
  return marked
}

type Tools = {
  probe: (url: string) => ReturnType<typeof probe>
  findCopy: typeof findArchivedCopy
  pauseMs: number
  budgetMs: number
}
const TOOLS: Tools = {
  probe,
  findCopy: findArchivedCopy,
  pauseMs: PAUSE_MS,
  budgetMs: BUDGET_MS,
}

/** When the page was read, for the archived copy nearest to it; null if it needs none. */
async function readOn(req: PayloadRequest, row: LinkCheck) {
  const ids = idsOf(row.references)
  if (!ids.length) return undefined
  const { docs } = await req.payload.find({
    collection: 'references',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    select: { accessed: true },
    overrideAccess: true,
    req,
  })
  return docs.find((d) => d.accessed)?.accessed
}

async function checkOne(req: PayloadRequest, row: LinkCheck, tools: Tools, now: Date) {
  const state = nextState(row as Parameters<typeof nextState>[0], await tools.probe(row.url), now)
  let archiveUrl = row.archiveUrl ?? null
  let useArchive = row.useArchive
  if (state.status === 'ok') {
    archiveUrl = null
    useArchive = false
  }
  // A DOI that isn't registered is a typing mistake, not a page that went away.
  else if (state.status === 'broken' && !archiveUrl && !doiOf(row.url)) {
    archiveUrl = (await tools.findCopy(row.url, await readOn(req, row))) ?? null
  }
  await req.payload.update({
    collection: LINK_CHECKS_SLUG,
    id: row.id,
    data: { ...state, archiveUrl, useArchive },
    overrideAccess: true,
    req,
  })
  return state.status
}

export type LinkRun = { checked: number; broken: number; waiting: number }

/** The nightly run. */
export async function checkLinks(
  req: PayloadRequest,
  { now = new Date(), tools = {} }: { now?: Date; tools?: Partial<Tools> } = {},
): Promise<LinkRun> {
  const t = { ...TOOLS, ...tools }
  const stopAt = Date.now() + t.budgetMs
  await syncLinks(req, now, stopAt)
  const due = await req.payload.find({
    collection: LINK_CHECKS_SLUG,
    where: { nextCheckAt: { less_than_equal: now.toISOString() } },
    sort: 'nextCheckAt',
    limit: BATCH,
    depth: 0,
    overrideAccess: true,
    req,
  })
  // One request at a time to a host, several hosts at once.
  const hosts = new Map<string, LinkCheck[]>()
  for (const row of due.docs) {
    const { host } = new URL(row.url)
    hosts.set(host, [...(hosts.get(host) ?? []), row])
  }
  const queues = [...hosts.values()]
  let checked = 0
  let broken = 0
  const worker = async () => {
    for (let rows = queues.shift(); rows; rows = queues.shift()) {
      for (const [i, row] of rows.entries()) {
        if (Date.now() >= stopAt) return
        if (i) await new Promise((resolve) => setTimeout(resolve, t.pauseMs))
        if ((await checkOne(req, row, t, now)) === 'broken') broken++
        checked++
      }
    }
  }
  await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, worker))
  await markReferences(req, Date.now() + MARKING_MS)
  return { checked, broken, waiting: due.totalDocs - checked }
}

export const checkLinksTask: TaskConfig<{ input: object; output: LinkRun }> = {
  slug: 'checkLinks',
  schedule: every('0 3 * * *'),
  retries: 1,
  handler: async ({ req }) => ({ output: await checkLinks(req) }),
}
