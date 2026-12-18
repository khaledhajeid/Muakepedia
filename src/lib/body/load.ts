import type { Payload, PayloadRequest } from 'payload'

import type { BodyData, MediaView } from '@/components/body/render'
import { citedReferenceIds } from '@/lexical/citations'
import { bodyMediaIds } from '@/lexical/bodyMedia'
import { linkedConceptIds } from '@/lexical/glossary'
import type { CslItem } from '@/lib/csl'
import { publicPaths } from '@/lib/publicPaths'
import type { Article } from '@/payload-types'

import { linkedArticleIds } from './outline'

type Id = number | string

const idOf = (value: unknown): Id | null => {
  const id = value && typeof value === 'object' ? (value as { id?: unknown }).id : value
  return typeof id === 'number' || (typeof id === 'string' && id !== '') ? id : null
}

const unique = (ids: (Id | null)[]): number[] => [
  ...new Set(ids.filter((id): id is Id => id != null).map(Number)),
]

/**
 * Loads what an article body points to, for `ArticleBody`, `Footnotes` and `Bibliography`
 * (P2-10): its references (those it lists and those it cites), the lead figure's image and the
 * images its figures and galleries show, the articles it links to and the concepts its terms link to (P2-26).
 * Reads go through the collections' access rules as the visitor of `req` (anonymous when
 * omitted), so a public page only gets approved images, published, unarchived articles and
 * published concepts; anything else is left out and the renderer shows it unlinked or not
 * at all.
 */
export async function loadBodyData(
  payload: Payload,
  article: Pick<Article, 'body' | 'references'> & Partial<Pick<Article, 'leadMedia'>>,
  req?: Partial<PayloadRequest>,
): Promise<BodyData> {
  const body = article.body
  const refIds = unique([...(article.references ?? []).map(idOf), ...citedReferenceIds(body)])
  // The lead figure (P3-07) is read with the body's images, under the same access.
  const mediaIds = unique([idOf(article.leadMedia), ...bodyMediaIds(body)])
  const articleIds = unique(linkedArticleIds(body))
  const conceptIds = unique(linkedConceptIds(body))
  const common = { overrideAccess: false, depth: 0, pagination: false, req } as const

  const [refs, media, articles, concepts] = await Promise.all([
    refIds.length
      ? payload.find({
          ...common,
          collection: 'references',
          where: { id: { in: refIds } },
          select: { csl: true },
        })
      : null,
    mediaIds.length
      ? payload.find({
          ...common,
          collection: 'media',
          where: { id: { in: mediaIds } },
          // `url` is computed from the filename, so the filename must be read too.
          select: {
            filename: true,
            url: true,
            width: true,
            height: true,
            alt: true,
            caption: true,
            credit: true,
            license: true,
            sourceUrl: true,
          },
        })
      : null,
    articleIds.length
      ? payload.find({
          ...common,
          collection: 'articles',
          where: { id: { in: articleIds } },
          select: { slug: true, titleAr: true },
        })
      : null,
    // Readers see concepts once published (draft ones are left out).
    conceptIds.length
      ? payload.find({
          ...common,
          collection: 'concepts',
          where: { id: { in: conceptIds } },
          select: { code: true, definition: true },
        })
      : null,
  ])

  // References keep the order the article lists them in (the bibliography sorts its own).
  const refRows = new Map((refs?.docs ?? []).map((r) => [String(r.id), r]))
  const references = new Map<string, CslItem>()
  for (const id of refIds) {
    const csl = refRows.get(String(id))?.csl
    if (csl && typeof csl === 'object' && !Array.isArray(csl)) {
      references.set(String(id), csl as CslItem)
    }
  }

  const mediaViews = new Map<string, MediaView>()
  for (const m of media?.docs ?? []) {
    if (!m.url || !m.width || !m.height) continue
    mediaViews.set(String(m.id), {
      id: m.id,
      url: m.url,
      width: m.width,
      height: m.height,
      alt: m.alt,
      caption: m.caption,
      credit: m.credit,
      license: m.license,
      sourceUrl: m.sourceUrl,
    })
  }

  const links = new Map(
    (articles?.docs ?? [])
      .filter((a) => a.slug)
      .map((a) => [String(a.id), { href: publicPaths.article(a.slug!), title: a.titleAr }]),
  )

  const conceptLinks = new Map(
    (concepts?.docs ?? [])
      .filter((c) => c.code)
      .map((c) => [
        String(c.id),
        { href: publicPaths.concept(c.code!), definition: c.definition ?? null },
      ]),
  )

  return { references, media: mediaViews, articles: links, concepts: conceptLinks }
}

/** Arabic names of tree nodes by code, for the infobox's node entries (approved nodes only). */
export async function loadNodeNames(
  payload: Payload,
  codes: string[],
  req?: Partial<PayloadRequest>,
): Promise<Map<string, string>> {
  if (!codes.length) return new Map()
  const { docs } = await payload.find({
    collection: 'classification-nodes',
    where: { code: { in: codes } },
    select: { code: true, nameAr: true },
    overrideAccess: false,
    depth: 0,
    pagination: false,
    req,
  })
  return new Map(docs.filter((n) => n.code && n.nameAr).map((n) => [n.code!, n.nameAr!]))
}
