import { createLocalReq, type Payload, type PayloadRequest } from 'payload'

import { activeUser, relationId } from '@/access/roles'
import { verifiedStaff } from '@/access/tree'
import type { BodyData } from '@/components/body/render'
import { loadBodyData, loadNodeNames } from '@/lib/body/load'
import { resolveInfobox, type InfoboxEntry, type InfoboxFieldSpec } from '@/lib/infobox'
import type { Article } from '@/payload-types'

export type ArticlePreview = {
  article: Article
  /** The live row's state, for the strip: never published, published with a newer draft, … */
  state: 'draft' | 'draftOverLive' | 'published' | 'archived'
  authors: string[]
  infobox: { title: string; entries: InfoboxEntry[]; nodes: Map<string, string> } | null
  data: BodyData
}

type Outcome = { ok: true; preview: ArticlePreview } | { ok: false; reason: 'signIn' | 'notFound' }

/**
 * The latest draft of an article as its page will show it, read with the viewer's own
 * access (P2-15): only active staff whose session passed 2FA, and only articles they may
 * read. Everything the body points to is loaded as that viewer too, so the preview shows
 * the figures and references they are working with. Nothing here bypasses access control.
 */
export async function loadArticlePreview(
  payload: Payload,
  id: string,
  user: PayloadRequest['user'],
): Promise<Outcome> {
  if (!activeUser(user)) return { ok: false, reason: 'signIn' }
  const req = await createLocalReq({ user: user ?? undefined }, payload)
  // Signed in but not past 2FA: the admin asks for the code.
  if (!(await verifiedStaff({ req }))) return { ok: false, reason: 'signIn' }
  if (!/^\d{1,12}$/.test(id)) return { ok: false, reason: 'notFound' }

  const read = {
    collection: 'articles' as const,
    id: Number(id),
    depth: 0,
    overrideAccess: false,
    req,
  }
  const article = await payload.findByID({ ...read, draft: true }).catch(() => null)
  if (!article) return { ok: false, reason: 'notFound' }
  const live = await payload.findByID({ ...read, draft: false }).catch(() => null)

  const state: ArticlePreview['state'] = article.archived
    ? 'archived'
    : live?._status === 'published'
      ? article._status === 'draft'
        ? 'draftOverLive'
        : 'published'
      : 'draft'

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

  let infobox: ArticlePreview['infobox'] = null
  if (template) {
    const entries = resolveInfobox(
      (template.fields ?? []) as InfoboxFieldSpec[],
      article.infobox ?? [],
    )
    const codes = entries.flatMap((e) => (e.kind === 'node' ? [e.code] : []))
    infobox = {
      title: template.name,
      entries,
      nodes: await loadNodeNames(payload, codes, req),
    }
  }

  return { ok: true, preview: { article, state, authors, infobox, data } }
}
