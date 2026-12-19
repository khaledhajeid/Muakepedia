import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import type { MediaView } from '@/components/body/render'
import type { Article, Author } from '@/payload-types'

import { compareTitles } from './alphabet'
import { domainsOf } from './azIndex'
import { type ArticleTeaser, TEASER_SELECT, teaserOf, type TeaserRow } from './home'
import { normalizeOrcid } from './orcid'
import { PUBLIC_ARTICLES } from './publicArticles'
import { publicPaths } from './publicPaths'

/*
 * Author pages (P3-15; docs/PLAN.md §3.8, §7): an author's public profile and the articles
 * they wrote, read as a visitor. An author has a page once an article that credits them is
 * public: a name entered for a draft stays off the site until its article is published. The
 * email and the staff account are never read here.
 */

export type AuthorProfile = {
  id: number
  slug: string
  nameAr: string
  nameEn: string | null
  title: string | null
  affiliation: string | null
  bio: string | null
  orcid: string | null
  photo: MediaView | null
}

export type AuthorPage = { author: AuthorProfile; articles: ArticleTeaser[] }

export type AuthorEntry = {
  id: number
  nameAr: string
  nameEn: string | null
  /** «الصفة، جهة الانتماء», as the byline's card writes it. */
  role: string | null
  count: number
  href: string
}

const visitor = { overrideAccess: false as const }

const text = (v: string | null | undefined) => v?.trim() || null

const PROFILE_SELECT = {
  nameAr: true,
  nameEn: true,
  title: true,
  affiliation: true,
  bio: true,
  orcid: true,
  photo: true,
  slug: true,
} as const

type ProfileRow = Pick<Author, 'id' | keyof typeof PROFILE_SELECT>

/** «الصفة، جهة الانتماء», each when given. */
export const roleOf = (a: { title: string | null; affiliation: string | null }) =>
  [a.title, a.affiliation].filter(Boolean).join('، ') || null

/** How many public articles credit each author. */
async function publicCounts(payload: Payload, ids?: number[]): Promise<Map<number, number>> {
  if (ids && ids.length === 0) return new Map()
  const { docs } = await payload.find({
    collection: 'articles',
    where: ids ? { and: [PUBLIC_ARTICLES, { authors: { in: ids } }] } : PUBLIC_ARTICLES,
    pagination: false,
    depth: 0,
    select: { authors: true, code: true, slug: true },
    ...visitor,
  })
  const wanted = ids ? new Set(ids) : null
  const counts = new Map<number, number>()
  for (const row of docs as Pick<Article, 'authors' | 'code' | 'slug'>[]) {
    if (!row.code || !row.slug) continue
    for (const id of new Set((row.authors ?? []).map((a) => relationId(a)))) {
      // Only the authors asked about: their articles also credit co-authors.
      if (id != null && (!wanted || wanted.has(id))) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
  }
  return counts
}

/** The authors among `ids` who have a page: those a public article credits (the byline's links). */
export async function authorsWithPages(payload: Payload, ids: number[]): Promise<Set<number>> {
  return new Set((await publicCounts(payload, ids)).keys())
}

async function photoOf(payload: Payload, photo: ProfileRow['photo']): Promise<MediaView | null> {
  const id = relationId(photo ?? null)
  if (id == null) return null
  // Read as a visitor: only an approved image is shown.
  const { docs } = await payload.find({
    collection: 'media',
    where: { and: [{ id: { equals: id } }, { mimeType: { contains: 'image' } }] },
    limit: 1,
    depth: 0,
    ...visitor,
  })
  const m = docs[0]
  if (!m?.url || !m.width || !m.height) return null
  return {
    id: m.id,
    url: m.url,
    width: m.width,
    height: m.height,
    alt: m.alt,
    caption: m.caption,
    credit: m.credit,
    license: m.license,
    sourceUrl: m.sourceUrl,
  }
}

/** An author's page by slug, or null when there is no such author or no public article credits them. */
export async function loadAuthorPage(payload: Payload, slug: string): Promise<AuthorPage | null> {
  const { docs } = await payload.find({
    collection: 'authors',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    select: PROFILE_SELECT,
    ...visitor,
  })
  const row = docs[0] as ProfileRow | undefined
  if (!row?.slug || !row.nameAr?.trim()) return null

  const { docs: rows } = await payload.find({
    collection: 'articles',
    where: { and: [PUBLIC_ARTICLES, { authors: { in: [row.id] } }] },
    sort: '-publishedAt',
    pagination: false,
    depth: 0,
    select: TEASER_SELECT,
    ...visitor,
  })
  const teaserRows = rows as TeaserRow[]
  if (!teaserRows.some((r) => r.code && r.slug)) return null

  const [domains, photo] = await Promise.all([
    domainsOf(payload, teaserRows),
    photoOf(payload, row.photo),
  ])
  const articles = teaserRows.flatMap((r) => {
    const node = relationId(r.primaryNode ?? null)
    return teaserOf(r, node != null ? (domains.get(node) ?? null) : null) ?? []
  })

  return {
    author: {
      id: row.id,
      slug: row.slug,
      nameAr: row.nameAr.trim(),
      nameEn: text(row.nameEn),
      title: text(row.title),
      affiliation: text(row.affiliation),
      bio: text(row.bio),
      // Re-checked on read: the page links it to orcid.org.
      orcid: row.orcid ? normalizeOrcid(row.orcid) : null,
      photo,
    },
    articles,
  }
}

/** Every author with a page, by name in the A–Z index's order (src/lib/alphabet.ts). */
export async function loadAuthorIndex(payload: Payload): Promise<AuthorEntry[]> {
  const counts = await publicCounts(payload)
  if (counts.size === 0) return []
  const { docs } = await payload.find({
    collection: 'authors',
    where: { id: { in: [...counts.keys()] } },
    pagination: false,
    depth: 0,
    select: { nameAr: true, nameEn: true, title: true, affiliation: true, slug: true },
    ...visitor,
  })
  return (docs as Pick<Author, 'id' | 'nameAr' | 'nameEn' | 'title' | 'affiliation' | 'slug'>[])
    .filter((a) => a.slug && a.nameAr?.trim())
    .map((a) => ({
      id: a.id,
      nameAr: a.nameAr.trim(),
      nameEn: text(a.nameEn),
      role: roleOf({ title: text(a.title), affiliation: text(a.affiliation) }),
      count: counts.get(a.id) ?? 0,
      href: publicPaths.author(a.slug as string),
    }))
    .sort((a, b) => compareTitles(a.nameAr, b.nameAr))
}
