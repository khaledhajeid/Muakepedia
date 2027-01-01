import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderEmail } from '@/email/template'
import { INVITE_TTL_MS, inviteAccount, inviteEndpoint, resendInviteEndpoint } from '@/auth/invite'
import config from '@/payload.config'
import type { User } from '@/payload-types'

/*
 * Reviewer invitations (P1-15): who may invite whom, what an invite creates, the email and
 * its set-password link, and sending it again.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `invite-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`

let payload: Payload
let superAdmin: User
let editorA: User
let editorB: User
let reviewerA: User

type Sent = { to: string; subject: string; html: string }
let sent: Sent[] = []
let sendEmail: ReturnType<typeof vi.spyOn>
// Payload's own auth emails call the adapter directly, not `payload.sendEmail`.
let adapterSend: ReturnType<typeof vi.spyOn>

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User

async function seed(name: string, data: Partial<User>): Promise<User> {
  return payload.create({
    collection: 'users',
    data: { email: email(name), password: PASSWORD, role: 'reviewer', ...data },
    overrideAccess: true,
  })
}

async function reqAs(user: User, body?: unknown, id?: number): Promise<PayloadRequest> {
  const req = await createLocalReq({ user }, payload)
  if (body !== undefined) req.json = async () => body
  if (id !== undefined) req.routeParams = { id: String(id) }
  return req
}

const tokenIn = (html: string) => html.match(/\/admin\/reset\/([0-9a-f]+)/)?.[1]

const load = (id: number) =>
  payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    overrideAccess: true,
    showHiddenFields: true,
  })

describe('Invites', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    superAdmin = await seed('super', { role: 'superAdmin' })
    editorA = await seed('editor-a', { role: 'editor' })
    editorB = await seed('editor-b', { role: 'editor' })
    reviewerA = await seed('reviewer-a', { supervisor: editorA.id })
    sendEmail = vi.spyOn(payload, 'sendEmail').mockImplementation(async (message) => {
      sent.push(message as Sent)
      return undefined
    })
    adapterSend = vi.spyOn(payload.email, 'sendEmail').mockImplementation(async (message) => {
      sent.push(message as Sent)
      return undefined
    })
  })

  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 're_test')
    sent = []
  })

  afterAll(async () => {
    vi.unstubAllEnvs()
    sendEmail.mockRestore()
    adapterSend.mockRestore()
    await payload.delete({
      collection: 'users',
      where: { email: { like: `${tag}-` } },
      overrideAccess: true,
    })
  })

  it('an editor’s invite is always their reviewer, and emails a week-long set-password link', async () => {
    const res = await inviteEndpoint.handler(
      await reqAs(verified(editorA), {
        email: `  ${email('New-One').toUpperCase()} `,
        name: 'سارة',
        role: 'editor',
        supervisor: editorB.id,
      }),
    )
    expect(res.status).toBe(201)
    const { id, sent: delivered } = (await res.json()) as { id: number; sent: boolean }
    expect(delivered).toBe(true)

    const user = await load(id)
    expect(user.email).toBe(email('new-one'))
    expect(user.role).toBe('reviewer')
    expect(user.supervisor).toBe(editorA.id)

    expect(sent).toHaveLength(1)
    expect(sent[0].to).toBe(email('new-one'))
    expect(sent[0].html).toContain('سارة')
    const token = tokenIn(sent[0].html)
    expect(token).toBe(user.resetPasswordToken)
    const ttl = new Date(user.resetPasswordExpiration as string).getTime() - Date.now()
    expect(ttl).toBeGreaterThan(INVITE_TTL_MS - 60_000)
    expect(ttl).toBeLessThanOrEqual(INVITE_TTL_MS)

    // The link sets the owner's own password, and they can then sign in.
    const ownPassword = 'a-Password-Only-Sara-Knows-42'
    await payload.resetPassword({
      collection: 'users',
      data: { token: token as string, password: ownPassword },
      overrideAccess: true,
    })
    const login = await payload.login({
      collection: 'users',
      data: { email: email('new-one'), password: ownPassword },
    })
    expect(login.user?.id).toBe(id)
  })

  it('editors cannot create accounts directly, with a password they would know', async () => {
    await expect(
      payload.create({
        collection: 'users',
        data: { email: email('direct'), password: PASSWORD, role: 'reviewer' },
        user: verified(editorA),
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    // Super Admin still can.
    const created = await payload.create({
      collection: 'users',
      data: { email: email('direct-sa'), password: PASSWORD, role: 'editor' },
      user: verified(superAdmin),
      overrideAccess: false,
    })
    expect(created.role).toBe('editor')
  })

  it('reviewers and sessions without 2FA cannot invite', async () => {
    const body = { email: email('nope') }
    expect((await inviteEndpoint.handler(await reqAs(verified(reviewerA), body))).status).toBe(403)
    const password = { ...editorA, _strategy: 'local-jwt' } as User
    expect((await inviteEndpoint.handler(await reqAs(password, body))).status).toBe(403)
    expect(sent).toHaveLength(0)
  })

  it('Super Admin invites editors, and reviewers only with a supervisor', async () => {
    const editor = await inviteEndpoint.handler(
      await reqAs(verified(superAdmin), { email: email('sa-editor'), role: 'editor' }),
    )
    expect(editor.status).toBe(201)
    expect((await load(((await editor.json()) as { id: number }).id)).role).toBe('editor')

    const orphan = await inviteEndpoint.handler(
      await reqAs(verified(superAdmin), { email: email('sa-orphan'), role: 'reviewer' }),
    )
    expect(orphan.status).toBe(400)

    const reviewer = await inviteEndpoint.handler(
      await reqAs(verified(superAdmin), {
        email: email('sa-reviewer'),
        role: 'reviewer',
        supervisor: editorB.id,
      }),
    )
    expect(reviewer.status).toBe(201)
    expect((await load(((await reviewer.json()) as { id: number }).id)).supervisor).toBe(editorB.id)
  })

  it('refuses a missing or taken email', async () => {
    const empty = await inviteEndpoint.handler(await reqAs(verified(editorA), { email: ' ' }))
    expect(empty.status).toBe(400)
    const taken = await inviteEndpoint.handler(
      await reqAs(verified(editorA), { email: email('reviewer-a') }),
    )
    expect(taken.status).toBe(400)
    expect(((await taken.json()) as { message: string }).message).toBeTruthy()
    expect(sent).toHaveLength(0)
  })

  it('keeps the account when the email fails, so the invite can be sent again', async () => {
    sendEmail.mockRejectedValueOnce(new Error('provider down'))
    const req = await reqAs(verified(editorA))
    const { user, sent: delivered, link } = await inviteAccount(req, { email: email('bounce') })
    expect(delivered).toBe(false)
    expect(link).toBeUndefined()
    expect((await load(user.id)).supervisor).toBe(editorA.id)
  })

  it('without email, only the Super Admin gets the link, and it works once', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    const res = await inviteEndpoint.handler(
      await reqAs(verified(superAdmin), { email: email('by-hand'), role: 'editor' }),
    )
    expect(res.status).toBe(201)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = (await res.json()) as { id: number; sent: boolean; link: string }
    expect(body.sent).toBe(false)
    expect(tokenIn(body.link)).toBe((await load(body.id)).resetPasswordToken)

    // Asked for again, the first link dies.
    const again = await resendInviteEndpoint.handler(
      await reqAs(verified(superAdmin), undefined, body.id),
    )
    const { link } = (await again.json()) as { link: string }
    const use = (url: string) =>
      payload.resetPassword({
        collection: 'users',
        data: { token: tokenIn(url) as string, password: 'Handed-Over-Pass-77' },
        overrideAccess: true,
      })
    await expect(use(body.link)).rejects.toThrow()
    await use(link)
    await expect(use(link)).rejects.toThrow()
    expect(sent).toHaveLength(0)
  })

  it('without email, an editor is told so, never given a link, and ends no earlier one', async () => {
    vi.stubEnv('RESEND_API_KEY', '')
    const res = await inviteEndpoint.handler(
      await reqAs(verified(editorA), { email: email('editor-by-hand') }),
    )
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ id: expect.any(Number), sent: false })
    const { id } = JSON.parse(text) as { id: number }

    const before = (await load(id)).resetPasswordToken
    const again = await resendInviteEndpoint.handler(await reqAs(verified(editorA), undefined, id))
    expect(again.status).toBe(503)
    expect(await again.text()).not.toContain('/admin/reset/')
    expect((await load(id)).resetPasswordToken).toBe(before)
  })

  it('a failed email gives the Super Admin the link, and an editor an error', async () => {
    const resend = async (actor: User) =>
      resendInviteEndpoint.handler(await reqAs(verified(actor), undefined, reviewerA.id))
    sendEmail.mockRejectedValueOnce(new Error('provider down'))
    const given = (await (await resend(superAdmin)).json()) as { sent: boolean; link: string }
    expect(given.sent).toBe(false)
    expect(tokenIn(given.link)).toBe((await load(reviewerA.id)).resetPasswordToken)

    sendEmail.mockRejectedValueOnce(new Error('provider down'))
    const refused = await resend(editorA)
    expect(refused.status).toBe(502)
    expect(await refused.text()).not.toContain('/admin/reset/')

    // Once the email goes out, nobody is shown the link.
    expect(await (await resend(superAdmin)).json()).toEqual({ ok: true, sent: true })
  })

  it('sends again with a new link, only to accounts the actor manages', async () => {
    const resend = async (actor: User, id: number) =>
      (await resendInviteEndpoint.handler(await reqAs(verified(actor), undefined, id))).status

    const before = (await load(reviewerA.id)).resetPasswordToken
    expect(await resend(editorA, reviewerA.id)).toBe(200)
    const first = tokenIn(sent[0].html)
    expect(first).toBe((await load(reviewerA.id)).resetPasswordToken)
    expect(first).not.toBe(before)

    expect(await resend(superAdmin, reviewerA.id)).toBe(200)
    expect(tokenIn(sent[1].html)).not.toBe(first)

    sent = []
    expect(await resend(editorB, reviewerA.id)).toBe(404)
    expect(await resend(editorA, editorB.id)).toBe(404)
    expect(await resend(editorA, editorA.id)).toBe(404)
    expect(await resend(reviewerA, reviewerA.id)).toBe(403)
    expect(await resend(superAdmin, 999_999_999)).toBe(404)
    expect(sent).toHaveLength(0)
  })

  it('deactivating an account cancels its link, and it cannot be invited again', async () => {
    const req = await reqAs(verified(editorA))
    const { user } = await inviteAccount(req, { email: email('leaver') })
    expect((await load(user.id)).resetPasswordToken).toBeTruthy()

    await payload.update({
      collection: 'users',
      id: user.id,
      data: { active: false },
      user: verified(editorA),
      overrideAccess: false,
    })
    const after = await load(user.id)
    expect(after.resetPasswordToken ?? null).toBeNull()
    expect(after.resetPasswordExpiration ?? null).toBeNull()

    const status = (
      await resendInviteEndpoint.handler(await reqAs(verified(editorA), undefined, user.id))
    ).status
    expect(status).toBe(404)
  })

  it('a deactivated account gets no reset email and cannot use a reset link', async () => {
    const leaver = await seed('reset-leaver', { supervisor: editorA.id, active: false })
    await payload.forgotPassword({
      collection: 'users',
      data: { email: email('reset-leaver') },
      overrideAccess: true,
    })
    expect(sent).toHaveLength(0)

    // Even a token written behind the hooks' back is refused while the account is inactive.
    await payload.db.updateOne({
      collection: 'users',
      id: leaver.id,
      data: {
        resetPasswordToken: 'f'.repeat(64),
        resetPasswordExpiration: new Date(Date.now() + 60_000).toISOString(),
      },
    })
    await expect(
      payload.resetPassword({
        collection: 'users',
        data: { token: 'f'.repeat(64), password: 'Leaver-Own-Pass-99' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    // An active account still gets its Arabic reset email, linked to the site.
    await payload.forgotPassword({
      collection: 'users',
      data: { email: email('reviewer-a') },
      overrideAccess: true,
    })
    expect(sent).toHaveLength(1)
    expect(sent[0].html).toContain('dir="rtl"')
    expect(tokenIn(sent[0].html)).toBeTruthy()
  })

  it('escapes names and builds links from the configured site address only', async () => {
    const { html } = renderEmail({
      greeting: '<script>alert(1)</script>',
      body: ['b'],
      action: { label: 'a', url: 'https://site.example/admin/reset/abc"onmouseover="x' },
      footer: 'f',
    })
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('"onmouseover')

    const req = await reqAs(verified(editorA))
    req.headers.set('host', 'evil.example')
    await inviteAccount(req, { email: email('host') })
    expect(sent[0].html).not.toContain('evil.example')
  })
})
