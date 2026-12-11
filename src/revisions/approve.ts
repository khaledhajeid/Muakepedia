import type { Endpoint } from 'payload'
import { NotFound, ValidationError } from 'payload'
import { totpAccess } from 'payload-totp'

import { activeUser, hasRole, isSuperAdmin, relationId } from '@/access/roles'
import { ar } from '@/i18n/ar'
import type { RevisionRequest } from '@/payload-types'

import { draftUnchanged, REVIEWED_VERSION } from './shared'

const errors = ar.revisions.errors

/**
 * POST /api/revision-requests/:id/approve — the assigned editor (or a Super Admin), in a
 * 2FA-verified session, publishes exactly the draft version the request submitted, which
 * is what the review screen compared. If anyone saved the draft since, nothing is published:
 * the editor reviews the current draft and publishes it from the article page.
 *
 * Publishing goes through the Articles collection with the caller's own access, so scope,
 * the own-reviewers rule and the request's approval all happen there (Articles'
 * `enforceArticle` and `approveRequests`). Approving signs the quality checklist as the
 * approving editor (the review screen says so before the editor confirms): signing it from
 * the article page would save the draft, which this endpoint then refuses to publish. The
 * attestations and the server's checks must already hold (Articles' `signChecklist`). Custom endpoints are outside payload-totp's
 * access wrapper, so the 2FA check is explicit.
 */
export const approveEndpoint: Endpoint = {
  path: '/:id/approve',
  method: 'post',
  handler: async (req) => {
    const allowed = await totpAccess(({ req: { user } }) => hasRole(user, 'superAdmin', 'editor'))({
      req,
    })
    const user = activeUser(req.user)
    if (allowed !== true || !user) {
      return Response.json({ message: req.t('error:unauthorized') }, { status: 403 })
    }

    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id)) {
      return Response.json({ message: req.t('error:notFound') }, { status: 404 })
    }
    let request: RevisionRequest
    try {
      request = await req.payload.findByID({
        collection: 'revision-requests',
        id,
        depth: 0,
        overrideAccess: false,
        req,
      })
    } catch (err) {
      if (err instanceof NotFound) {
        return Response.json({ message: req.t('error:notFound') }, { status: 404 })
      }
      throw err
    }

    if (!isSuperAdmin(user) && relationId(request.assignedEditor ?? null) !== user.id) {
      return Response.json({ message: errors.notAssigned }, { status: 403 })
    }
    if (request.status !== 'pending') {
      return Response.json({ message: errors.notPending }, { status: 409 })
    }
    const articleId = relationId(request.article)!
    const submitted = { version: request.version, submittedAt: request.submittedAt }
    if (!(await draftUnchanged(req, articleId, submitted))) {
      return Response.json({ message: errors.draftChanged }, { status: 409 })
    }

    req.context[REVIEWED_VERSION] = submitted
    try {
      await req.payload.update({
        collection: 'articles',
        id: articleId,
        data: { _status: 'published', checklist: { signed: true } },
        depth: 0,
        overrideAccess: false,
        req,
      })
    } catch (err) {
      if (err instanceof ValidationError) {
        const message = err.data?.errors?.[0]?.message ?? err.message
        return Response.json({ message }, { status: 400 })
      }
      throw err
    } finally {
      delete req.context[REVIEWED_VERSION]
    }
    return Response.json({ ok: true })
  },
}
