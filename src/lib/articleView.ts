import type { Payload, PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'
import type { BodyData } from '@/components/body/render'
import { loadBodyData, loadNodeNames } from '@/lib/body/load'
import { normalizeOrcid } from '@/lib/orcid'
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
}

export type ArticleView = {
  authors: BylineAuthor[]
  infobox: { title: string; entries: InfoboxEntry[]; nodes: Map<string, string> } | null
  data: BodyData
}

/**
 * What an article's page shows beside its own fields: the byline, the infobox and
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

  const [authorDocs, template, data] = await Promise.all([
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
          },
        })
      : null,
    templateId != null
      ? payload
          .findByID({
            collection: 'infobox-templates',
            id: templateId,
            depth: 0,
            overrideAccess: false,
            req,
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
  return { authors, infobox, data }
}
