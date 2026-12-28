import type { PayloadRequest } from 'payload'

import { relationId } from '@/access/roles'
import { adminURL } from '@/email/site'
import { renderEmail } from '@/email/template'
import { ar } from '@/i18n/ar'
import type { RevisionRequest, User } from '@/payload-types'

const t = ar.email.revision

type Notice = 'submitted' | 'changesRequested' | 'rejected' | 'approved'

const loadUser = (req: PayloadRequest, id: number | null) =>
  id == null
    ? Promise.resolve(null)
    : (req.payload
        .findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })
        .catch(() => null) as Promise<User | null>)

const nameOf = (user: User | null) => user?.name || user?.email || ar.revisions.review.someone

/**
 * Emails the other side of a revision request when it needs them: the assigned editor when
 * it is submitted (or resubmitted, or reassigned to them), the reviewer when it is decided.
 * The last comment of the person acting goes with it. A failed email never undoes the
 * decision: it is logged, and the request is in the queue and the admin badge either way.
 */
export async function notify(req: PayloadRequest, request: RevisionRequest, notice: Notice) {
  try {
    const toEditor = notice === 'submitted'
    const recipientId = relationId((toEditor ? request.assignedEditor : request.submitter) ?? null)
    const actorId = toEditor
      ? relationId(request.submitter ?? null)
      : (relationId(request.decidedBy ?? null) ?? relationId(request.assignedEditor ?? null))
    const [recipient, actor] = await Promise.all([
      loadUser(req, recipientId),
      loadUser(req, actorId),
    ])
    if (!recipient?.email || recipient.active === false) return

    const articleId = relationId(request.article)
    const article =
      articleId == null
        ? null
        : await req.payload
            .findByID({
              collection: 'articles',
              id: articleId,
              draft: true,
              depth: 0,
              overrideAccess: true,
              req,
              select: { titleAr: true, code: true },
            })
            .catch(() => null)
    const title = article?.titleAr || article?.code || String(articleId)

    const comment = [...(request.comments ?? [])]
      .reverse()
      .find((c) => relationId(c.author ?? null) === actorId)?.body
    const text = toEditor ? request.note : comment
    const body = t[notice].body(nameOf(actor), title)

    await req.payload.sendEmail({
      to: recipient.email,
      subject: t[notice].subject(title),
      ...renderEmail({
        preview: body,
        greeting: recipient.name ? `${ar.email.hello} ${recipient.name}،` : `${ar.email.hello}،`,
        body: [body],
        quote: text ? { label: t.commentIntro, text } : undefined,
        action: { label: t.action, url: adminURL(`collections/revision-requests/${request.id}`) },
        footer: t.footer,
      }),
    })
  } catch (err) {
    req.payload.logger.error({ err, msg: `revision request ${request.id}: email not sent` })
  }
}
