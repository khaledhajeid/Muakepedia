import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'

import type { SheetKind } from './columns'
import { referenceKey, type Row } from './rows'

/*
 * The import's calls to the site's own API (P6-01), as the signed-in editor. Nothing here is
 * trusted: each document is created like one typed into its form, so the collections' access
 * rules, checks, audit log and draft state all apply (docs/PLAN.md §8).
 */

const t = ar.import.problems
const CHUNK = 50

export type Api = {
  /** `${serverURL}/api` */
  base: string
  fetcher?: typeof fetch
}

type Doc = { id: number } & Record<string, unknown>
export type Existing = { id: number }

/** Documents whose `field` is one of `values`; a POST, as a long list doesn't fit an address. */
async function findIn(
  { base, fetcher = fetch }: Api,
  collection: string,
  field: string,
  values: readonly string[],
  select: readonly string[],
  extra: Record<string, string> = {},
): Promise<Doc[]> {
  const unique = [...new Set(values)].filter(Boolean)
  const docs: Doc[] = []
  for (let i = 0; i < unique.length; i += CHUNK) {
    const query = new URLSearchParams({ depth: '0', limit: '0', ...extra })
    unique.slice(i, i + CHUNK).forEach((v, n) => query.append(`where[${field}][in][${n}]`, v))
    for (const s of select) query.append(`select[${s}]`, 'true')
    const res = await fetcher(`${base}/${collection}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Payload-HTTP-Method-Override': 'GET',
      },
      body: query.toString(),
    })
    if (!res.ok) throw new Error(`${collection}: ${res.status}`)
    docs.push(...((await res.json()) as { docs: Doc[] }).docs)
  }
  return docs
}

/** Articles, drafts too, already under these titles. */
export async function articlesTitled(api: Api, titles: readonly string[]) {
  const found = await findIn(
    api,
    'articles',
    'titleKey',
    titles.map(normalizeArabic),
    ['titleAr'],
    {
      draft: 'true',
    },
  )
  return new Map(found.map((d) => [normalizeArabic(String(d.titleAr ?? '')), { id: d.id }]))
}

export type Checked = Row & { existing?: Existing }

/**
 * Finds what the rows name (tree entries, authors, references) and which are in the database
 * already: those are left out, so a file can be sent again after an interruption.
 */
export async function checkRows(
  api: Api,
  kind: SheetKind,
  rows: readonly Row[],
): Promise<Checked[]> {
  const known = new Map<string, Existing>()
  if (kind === 'authors') {
    const [byName, byOrcid] = await Promise.all([
      findIn(
        api,
        'authors',
        'nameKey',
        rows.map((r) => normalizeArabic(r.name)),
        ['nameAr'],
      ),
      findIn(
        api,
        'authors',
        'orcid',
        rows.map((r) => String(r.data.orcid ?? '')),
        ['orcid'],
      ),
    ])
    for (const d of byName) known.set(`name:${normalizeArabic(String(d.nameAr))}`, { id: d.id })
    for (const d of byOrcid) known.set(`orcid:${d.orcid}`, { id: d.id })
  } else if (kind === 'references') {
    const [byTitle, byDoi] = await Promise.all([
      findIn(
        api,
        'references',
        'title',
        rows.map((r) => r.name),
        ['title', 'year'],
      ),
      findIn(
        api,
        'references',
        'doi',
        rows.map((r) => String(r.data.doi ?? '')),
        ['doi'],
      ),
    ])
    for (const d of byTitle) known.set(referenceKey(String(d.title), d.year), { id: d.id })
    for (const d of byDoi) known.set(`doi:${d.doi}`, { id: d.id })
  } else {
    const found = await articlesTitled(
      api,
      rows.map((r) => r.name),
    )
    for (const [title, doc] of found) known.set(`title:${title}`, doc)
  }

  const all = <T>(get: (row: Row) => T[] | undefined) => rows.flatMap((r) => get(r) ?? [])
  const [nodes, authors, references] = await Promise.all([
    findIn(
      api,
      'classification-nodes',
      'code',
      all((r) => (r.lookups.node ? [r.lookups.node] : [])),
      ['code', 'status'],
    ),
    findIn(
      api,
      'authors',
      'nameKey',
      all((r) => r.lookups.authors?.map(normalizeArabic)),
      ['nameAr'],
    ),
    findIn(
      api,
      'references',
      'doi',
      all((r) => r.lookups.references),
      ['doi'],
    ),
  ])
  const nodeByCode = new Map(nodes.map((n) => [n.code, n]))
  // Two authors of one name can't be told apart here: the editor chooses in the article.
  const authorsByName = new Map<string, number[]>()
  for (const a of authors) {
    const key = normalizeArabic(String(a.nameAr))
    authorsByName.set(key, [...(authorsByName.get(key) ?? []), a.id])
  }
  const referenceByDoi = new Map(references.map((r) => [r.doi, r.id]))

  return rows.map((row) => {
    const existing = row.keys.map((k) => known.get(k)).find((d) => d != null)
    const problems = [...row.problems]
    const data = { ...row.data }
    const { lookups } = row
    if (lookups.node) {
      const node = nodeByCode.get(lookups.node)
      if (!node) problems.push(t.nodeMissing(lookups.node))
      else if (node.status !== 'approved') problems.push(t.nodeNotApproved(lookups.node))
      else data.primaryNode = node.id
    }
    if (lookups.authors?.length) {
      data.authors = lookups.authors.flatMap((name) => {
        const ids = authorsByName.get(normalizeArabic(name)) ?? []
        if (!ids.length) problems.push(t.authorMissing(name))
        else if (ids.length > 1) problems.push(t.authorAmbiguous(name))
        return ids.slice(0, 1)
      })
    }
    if (lookups.references?.length) {
      data.references = lookups.references.flatMap((doi) => {
        const id = referenceByDoi.get(doi)
        if (id == null) problems.push(t.referenceMissing(doi))
        return id == null ? [] : [id]
      })
    }
    return { ...row, data, problems, ...(existing && { existing }) }
  })
}

export type Created = { ok: true; id: number } | { ok: false; message: string; stop: boolean }

type ErrorBody = {
  errors?: { message?: string; data?: { errors?: { message?: string }[] } }[]
}

/** Creates one document; articles as drafts, whatever the caller may publish. */
export async function createOne(
  { base, fetcher = fetch }: Api,
  collection: SheetKind,
  data: Record<string, unknown>,
): Promise<Created> {
  const draft = collection === 'articles'
  try {
    const res = await fetcher(`${base}/${collection}?depth=0${draft ? '&draft=true' : ''}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft ? { ...data, _status: 'draft' } : data),
    })
    const body = (await res.json().catch(() => ({}))) as { doc?: { id: number } } & ErrorBody
    if (res.ok && body.doc) return { ok: true, id: body.doc.id }
    const error = body.errors?.[0]
    const reasons = (error?.data?.errors ?? []).flatMap((e) => (e.message ? [e.message] : []))
    return {
      ok: false,
      message: [...new Set(reasons)].join(' ') || error?.message || t.failed,
      // Signed out or not allowed: every other row would be refused too.
      stop: res.status === 401 || res.status === 403,
    }
  } catch {
    return { ok: false, message: t.connection, stop: true }
  }
}
