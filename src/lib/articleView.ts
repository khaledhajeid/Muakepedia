import type { Payload, PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'
import type { BodyData } from '@/components/body/render'
import { loadBodyData, loadNodeNames } from '@/lib/body/load'
import { resolveInfobox, type InfoboxEntry, type InfoboxFieldSpec } from '@/lib/infobox'
import type { Article } from '@/payload-types'

export type ArticleView = {
  authors: string[]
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
          select: { nameAr: true },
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

  const names = new Map((authorDocs?.docs ?? []).map((a) => [a.id, a.nameAr]))
  const authors = authorIds.map((a) => names.get(a)).filter((n): n is string => Boolean(n))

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
