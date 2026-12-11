import type { Endpoint } from 'payload'
import { totpAccess } from 'payload-totp'

import { activeUser } from '@/access/roles'
import { checkArticle } from '@/editorial/loadChecklist'
import type { Article } from '@/payload-types'

/**
 * GET /api/articles/:id/checklist — the quality checklist's automatic items (P2-21) for the
 * article's latest draft, as a publication would find them now. For staff who can open the
 * article, in a 2FA-verified session; custom endpoints are outside payload-totp's access
 * wrapper, so the check is explicit. The checks then read with the server's access: they
 * judge the article (its review records included), and return only whether each item is
 * met, with counts.
 */
export const checklistEndpoint: Endpoint = {
  path: '/:id/checklist',
  method: 'get',
  handler: async (req) => {
    const allowed = await totpAccess(({ req: { user } }) => Boolean(activeUser(user)))({ req })
    if (allowed !== true) {
      return Response.json({ message: req.t('error:unauthorized') }, { status: 403 })
    }
    const id = Number(req.routeParams?.id)
    const notFound = () => Response.json({ message: req.t('error:notFound') }, { status: 404 })
    if (!Number.isInteger(id)) return notFound()

    // Whether the caller may open it at all.
    const visible = await req.payload
      .findByID({
        collection: 'articles',
        id,
        draft: true,
        depth: 0,
        overrideAccess: false,
        req,
        select: { code: true },
      })
      .catch(() => null)
    if (!visible) return notFound()

    const doc = (await req.payload.findByID({
      collection: 'articles',
      id,
      draft: true,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Article
    return Response.json({ items: await checkArticle(req, doc) })
  },
}
