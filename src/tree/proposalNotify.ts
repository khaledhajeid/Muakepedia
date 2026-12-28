import type { PayloadRequest, Where } from 'payload'

import { activeUser, relationId } from '@/access/roles'
import { adminURL } from '@/email/site'
import { renderEmail } from '@/email/template'
import { ar } from '@/i18n/ar'
import type { NodeProposal, User } from '@/payload-types'

const t = ar.email.proposal

export type ProposalNotice =
  'submitted' | 'major' | 'returned' | 'approved' | 'rejected' | 'implemented' | 'minorDecided'

const ACTIVE: Where = { active: { not_equals: false } }

const findUsers = async (req: PayloadRequest, where: Where): Promise<User[]> =>
  (
    await req.payload.find({
      collection: 'users',
      where: { and: [ACTIVE, where] },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
  ).docs

const leadership = (req: PayloadRequest) => findUsers(req, { role: { equals: 'superAdmin' } })

/** Step 2's owners: knowledge engineers, or leadership while the team has none. */
async function screeners(req: PayloadRequest): Promise<User[]> {
  const engineers = await findUsers(req, {
    and: [{ capabilities: { in: ['knowledgeEngineer'] } }, { role: { not_equals: 'superAdmin' } }],
  })
  return engineers.length ? engineers : leadership(req)
}

async function recipientsOf(
  req: PayloadRequest,
  doc: NodeProposal,
  notice: ProposalNotice,
): Promise<User[]> {
  switch (notice) {
    case 'submitted':
      return screeners(req)
    case 'major':
    case 'minorDecided':
      return leadership(req)
    default: {
      const id = relationId(doc.submitter ?? null)
      return id == null ? [] : findUsers(req, { id: { equals: id } })
    }
  }
}

const nameOf = (user: User | null) => user?.name || user?.email || ar.proposals.panel.someone

/**
 * Emails the people a request now waits on or concerns (Table 18): the knowledge engineers
 * when it is submitted, leadership when a major one passes screening and when a minor one is
 * decided (Table 19's "leadership notified"), and the submitter when it is returned, decided
 * or carried out, with the reasons (step 6). Nobody is emailed about their own action. A
 * failed email never undoes the step: it is logged, and the request is in the list either way.
 */
export async function notifyProposal(
  req: PayloadRequest,
  doc: NodeProposal,
  notice: ProposalNotice,
): Promise<boolean> {
  try {
    const actor = activeUser(req.user)
    const recipients = (await recipientsOf(req, doc, notice)).filter(
      (u) => u.email && u.id !== actor?.id,
    )
    if (!recipients.length) return false

    const title = doc.title || ar.proposals.singular
    const lastComment = [...(doc.comments ?? [])]
      .reverse()
      .find((c) => relationId((c.author as number | User | null) ?? null) === actor?.id)?.body
    const decision =
      doc.status === 'rejected' ? ar.proposals.statuses.rejected : ar.proposals.statuses.approved
    const body =
      notice === 'minorDecided'
        ? t.minorDecided.body(nameOf(actor), title, decision)
        : t[notice].body(nameOf(actor), title)
    const quote =
      notice === 'returned' && lastComment
        ? { label: t.commentIntro, text: lastComment }
        : ['approved', 'rejected', 'minorDecided'].includes(notice) && doc.rationale
          ? { label: t.reasonsIntro, text: doc.rationale }
          : undefined

    for (const recipient of recipients) {
      await req.payload.sendEmail({
        to: recipient.email,
        subject: t[notice].subject(title),
        ...renderEmail({
          preview: body,
          greeting: recipient.name ? `${ar.email.hello} ${recipient.name}،` : `${ar.email.hello}،`,
          body: [body],
          quote,
          action: { label: t.action, url: adminURL(`collections/node-proposals/${doc.id}`) },
          footer: t.footer,
        }),
      })
    }
    return true
  } catch (err) {
    req.payload.logger.error({ err, msg: `node proposal ${doc.id}: email not sent` })
    return false
  }
}
