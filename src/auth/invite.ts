import crypto from 'crypto'
import type { Endpoint, PayloadRequest } from 'payload'
import { APIError, NotFound, ValidationError } from 'payload'
import { totpAccess } from 'payload-totp'

import { activeUser, relationId } from '@/access/roles'
import { recordAudit } from '@/audit/AuditLog'
import { ar } from '@/i18n/ar'
import type { User } from '@/payload-types'

/*
 * Invitations (P1-15). Staff never choose a password for someone else: an invited account
 * gets a random password nobody knows, and its owner sets their own through a link in the
 * invite email. The link is Payload's reset-password page with a token valid for a week.
 *
 * - An editor invites reviewers; the account is always a reviewer under that editor
 *   (Users' `enforceAccountRules`). Super Admin may also invite editors.
 * - The invite can be sent again (new token, old link dead) by Super Admin for any other
 *   active account, and by an editor for their own active reviewers.
 *
 * Endpoints here sit outside payload-totp's access wrapper, so both check the 2FA-verified
 * session explicitly, like `reset-totp`.
 */

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** Set while an invite creates its account: the only way an editor may create one. */
export const INVITING = 'mk:users:inviting'

const SITE_NAME = ar.admin.shortName

/** The site's own address. Never taken from the request: a forged Host must not end up in a link. */
export const siteURL = (): string =>
  (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')

/** A link to the admin's set-password page for `token`. */
export const setPasswordURL = (token: string) => `${siteURL()}/admin/reset/${token}`

const escapeHTML = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )

/** A short Arabic, right-to-left email with one link. */
export function emailHTML({
  greeting,
  body,
  action,
  url,
  footer,
}: {
  greeting: string
  body: string
  action: string
  url: string
  footer: string
}): string {
  const link = escapeHTML(url)
  return `<!doctype html>
<html lang="ar" dir="rtl"><body style="margin:0;padding:24px;background:#f8f9fa;font-family:'Noto Sans Arabic',Tahoma,Arial,sans-serif;color:#1d2125;line-height:1.8;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e9eaec;border-radius:8px;padding:28px;text-align:right;">
<p style="margin:0 0 12px;font-weight:bold;color:#5c1d3a;">${escapeHTML(SITE_NAME)}</p>
<p style="margin:0 0 12px;">${escapeHTML(greeting)}</p>
<p style="margin:0 0 20px;white-space:pre-line;">${escapeHTML(body)}</p>
<p style="margin:0 0 20px;"><a href="${link}" style="display:inline-block;background:#5c1d3a;color:#fbf5f7;text-decoration:none;padding:10px 20px;border-radius:6px;">${escapeHTML(action)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#5f6670;">${escapeHTML(ar.email.linkFallback)}</p>
<p style="margin:0 0 20px;font-size:13px;direction:ltr;text-align:left;word-break:break-all;"><a href="${link}" style="color:#5c1d3a;">${link}</a></p>
<p style="margin:0;font-size:13px;color:#5f6670;">${escapeHTML(footer)}</p>
</div></body></html>`
}

const greetingFor = (user: Pick<User, 'name'>) =>
  user.name ? `${ar.email.hello} ${user.name}،` : `${ar.email.hello}،`

/** Issues a fresh set-password token for `user` and emails the invite. The old link stops working. */
export async function sendInvite(req: PayloadRequest, user: User): Promise<void> {
  const token = crypto.randomBytes(32).toString('hex')
  await req.payload.update({
    collection: 'users',
    id: user.id,
    data: {
      resetPasswordToken: token,
      resetPasswordExpiration: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
    },
    overrideAccess: true,
    req,
  })
  await req.payload.sendEmail({
    to: user.email,
    subject: ar.email.invite.subject,
    html: emailHTML({
      greeting: greetingFor(user),
      body: ar.email.invite.body,
      action: ar.email.invite.action,
      url: setPasswordURL(token),
      footer: ar.email.invite.footer,
    }),
  })
  // The token update above names no field worth logging; the invite logs itself.
  await recordAudit(req, {
    action: 'invite',
    entity: 'users',
    docId: user.id,
    docTitle: user.email,
  })
}

/** Payload's own forgot-password email, in Arabic and linked to the site's own address. */
export const forgotPasswordEmail = {
  generateEmailSubject: () => ar.email.reset.subject,
  generateEmailHTML: ({ token, user }: { token?: string; user?: unknown } = {}) =>
    emailHTML({
      greeting: greetingFor((user ?? {}) as Pick<User, 'name'>),
      body: ar.email.reset.body,
      action: ar.email.reset.action,
      url: setPasswordURL(token ?? ''),
      footer: ar.email.reset.footer,
    }),
}

export type InviteInput = {
  email: string
  name?: string | null
  /** Super Admin only; an editor's invites are always reviewers. */
  role?: 'editor' | 'reviewer'
  /** Super Admin only, for a reviewer: the supervising editor. */
  supervisor?: number | null
}

/**
 * Creates an account for `input` as the signed-in user and emails the invite. Runs with
 * access enforced, so who may invite whom, and what an editor's invite becomes, are the
 * Users collection's own rules.
 */
export async function inviteAccount(
  req: PayloadRequest,
  input: InviteInput,
): Promise<{ user: User; sent: boolean }> {
  const actor = activeUser(req.user)
  const data: Partial<User> & { password: string } = {
    email: input.email,
    name: input.name?.trim() || null,
    // Random, long, never shown: the account can't be used until its owner sets a password.
    password: crypto.randomBytes(32).toString('base64url'),
    role: 'reviewer',
  }
  if (actor?.role === 'superAdmin') {
    data.role = input.role === 'editor' ? 'editor' : 'reviewer'
    if (data.role === 'reviewer') data.supervisor = input.supervisor ?? null
  }

  const previous = req.context[INVITING]
  req.context[INVITING] = true
  let user: User
  try {
    user = await req.payload.create({
      collection: 'users',
      data: data as User,
      overrideAccess: false,
      req,
    })
  } finally {
    req.context[INVITING] = previous
  }
  // The account stays even if the email fails; the invite can be sent again from its page.
  try {
    await sendInvite(req, user)
    return { user, sent: true }
  } catch (err) {
    req.payload.logger.error({ err, msg: 'Invite email failed', userId: user.id })
    return { user, sent: false }
  }
}

/** Whether `actor` may (re)send an invite to `target`. */
export function canInvite(actor: User | null, target: Pick<User, 'id' | 'active' | 'supervisor'>) {
  if (!actor || target.id === actor.id || target.active === false) return false
  if (actor.role === 'superAdmin') return true
  return actor.role === 'editor' && relationId(target.supervisor) === actor.id
}

const verifiedSession = async (req: PayloadRequest, roles: User['role'][]) =>
  (await totpAccess(({ req: { user } }) => {
    const u = activeUser(user)
    return Boolean(u && roles.includes(u.role))
  })({ req })) === true

const fail = (message: string, status: number) => Response.json({ message }, { status })

/** POST /api/users/invite {email, name, role?, supervisor?}: create an account and invite it. */
export const inviteEndpoint: Endpoint = {
  path: '/invite',
  method: 'post',
  handler: async (req) => {
    if (!(await verifiedSession(req, ['superAdmin', 'editor']))) {
      return fail(req.t('error:unauthorized'), 403)
    }
    const body = (await req.json?.().catch(() => null)) as Partial<InviteInput> | null
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!email) return fail(ar.users.invite.errors.email, 400)
    const supervisor = Number(body?.supervisor)
    try {
      const { user, sent } = await inviteAccount(req, {
        email,
        name: typeof body?.name === 'string' ? body.name : null,
        role: body?.role === 'editor' ? 'editor' : 'reviewer',
        supervisor: Number.isInteger(supervisor) && supervisor > 0 ? supervisor : null,
      })
      return Response.json({ id: user.id, sent }, { status: 201 })
    } catch (err) {
      if (err instanceof ValidationError) {
        const first = err.data?.errors?.[0]
        const taken = first?.path === 'email'
        return fail(taken ? ar.users.invite.errors.taken : (first?.message ?? err.message), 400)
      }
      if (err instanceof APIError && err.status < 500) return fail(err.message, err.status)
      throw err
    }
  },
}

/** POST /api/users/:id/invite: send the invite again with a fresh link. */
export const resendInviteEndpoint: Endpoint = {
  path: '/:id/invite',
  method: 'post',
  handler: async (req) => {
    if (!(await verifiedSession(req, ['superAdmin', 'editor']))) {
      return fail(req.t('error:unauthorized'), 403)
    }
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id)) return fail(req.t('error:notFound'), 404)
    let target: User
    try {
      target = await req.payload.findByID({
        collection: 'users',
        id,
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (err) {
      if (err instanceof NotFound) return fail(req.t('error:notFound'), 404)
      throw err
    }
    // Accounts the actor may not manage look the same as missing ones.
    if (!canInvite(activeUser(req.user), target)) return fail(req.t('error:notFound'), 404)
    try {
      await sendInvite(req, target)
    } catch (err) {
      req.payload.logger.error({ err, msg: 'Invite email failed', userId: target.id })
      return fail(ar.users.invite.errors.send, 502)
    }
    return Response.json({ ok: true })
  },
}
