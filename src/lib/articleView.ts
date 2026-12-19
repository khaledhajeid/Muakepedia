import type { Payload, PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'
import type { BodyData, MediaView } from '@/components/body/render'
import { loadBodyData, loadNodeNames } from '@/lib/body/load'
import { type ArticleLinks, loadArticleLinks } from '@/lib/articleApparatus'
import { authorsWithPages } from '@/lib/authorPage'
import { normalizeOrcid } from '@/lib/orcid'
import { publicPaths } from '@/lib/publicPaths'
import { resolveInfobox, type InfoboxEntry, type InfoboxFieldSpec } from '@/lib/infobox'
import type { Article } from '@/payload-types'

/** An author as the byline and its card show them: the public profile, never the email. */
export type BylineAuthor = {
  id: number
  nameAr: string
  nameEn: string | null
  title: string | null
  affiliation: string | null
  bio: string | null
  orcid: string | null
  /** Their page (P3-15), once a public article credits them; null before that. */
  href: string | null
}

export type ArticleView = {
  authors: BylineAuthor[]
  infobox: { title: string; entries: InfoboxEntry[]; nodes: Map<string, string> } | null
  /** The lead figure's image (P3-07), when the reader may see it (approved). */
  lead: MediaView | null
  data: BodyData
  /** Its place among the other entries (P3-10), as readers see them. */
  links: ArticleLinks
}

/**
 * What an article's page shows beside its own fields: the byline, the infobox, the lead image and
 * everything the body points to, all read with `req`'s access (P2-15 preview, P2-19 fixed
 * versions), so a reader never sees what they could not read on their own.
 */
export async function loadArticleView(
  payload: Payload,
  article: Article,
  req: PayloadRequest,
): Promise<ArticleView> {
  const authorIds = (article.authors ?? []).map((a) => relationId(a)).filter((a) => a != null)
  const templateId = relationId(article.infoboxTemplate ?? null)
  const common = { overrideAccess: false, depth: 0, pagination: false, req } as const

  const [authorDocs, withPages, template, data] = await Promise.all([
    authorIds.length
      ? payload.find({
          ...common,
          collection: 'authors',
          where: { id: { in: authorIds } },
          select: {
            nameAr: true,
            nameEn: true,
            title: true,
            affiliation: true,
            bio: true,
            orcid: true,
            slug: true,
          },
        })
      : null,
    // Who has a page is the public's view, whoever reads (a staff preview links as readers see).
    authorIds.length ? authorsWithPages(payload, authorIds) : new Set<number>(),
    // Templates are staff-only records, but the card is part of an article the reader may
    // already see: its name and row labels are read as the server, and nothing else.
    templateId != null
      ? payload
          .findByID({
            collection: 'infobox-templates',
            id: templateId,
            depth: 0,
            select: { name: true, fields: true },
            overrideAccess: true,
          })
          .catch(() => null)
      : null,
    loadBodyData(payload, article, req),
  ])

  const byId = new Map((authorDocs?.docs ?? []).map((a) => [a.id, a]))
  const authors = authorIds.flatMap((id): BylineAuthor[] => {
    const a = byId.get(id)
    if (!a?.nameAr) return []
    const text = (v: string | null | undefined) => v?.trim() || null
    return [
      {
        id: a.id,
        nameAr: a.nameAr,
        nameEn: text(a.nameEn),
        title: text(a.title),
        affiliation: text(a.affiliation),
        bio: text(a.bio),
        // Re-checked on read: the card links it to orcid.org.
        orcid: a.orcid ? normalizeOrcid(a.orcid) : null,
        href: a.slug && withPages.has(a.id) ? publicPaths.author(a.slug) : null,
      },
    ]
  })

  let infobox: ArticleView['infobox'] = null
  if (template) {
    const entries = resolveInfobox(
      (template.fields ?? []) as InfoboxFieldSpec[],
      article.infobox ?? [],
    )
    const codes = entries.flatMap((e) => (e.kind === 'node' ? [e.code] : []))
    infobox = { title: template.name, entries, nodes: await loadNodeNames(payload, codes, req) }
  }
  const leadId = relationId(article.leadMedia ?? null)
  const lead = leadId == null ? null : (data.media.get(String(leadId)) ?? null)
  const conceptIds = [...(data.concepts?.keys() ?? [])].map(Number)
  const links = await loadArticleLinks(payload, article, req, conceptIds)
  return { authors, infobox, lead, data, links }
}
