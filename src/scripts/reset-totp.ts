/**
 * Break-glass 2FA reset for an account locked out of its authenticator, e.g. the only
 * Super Admin. Needs direct database access, so it is run by whoever holds DATABASE_URL:
 *
 *   pnpm reset-totp someone@example.com
 *
 * Clears the authenticator and revokes the account's sessions; its next login goes to
 * 2FA setup. Day to day, a Super Admin uses the button on the user's admin page instead.
 */
import config from '@payload-config'
import { createLocalReq, getPayload } from 'payload'

import { recordAudit } from '@/audit/AuditLog'

async function resetTotp(): Promise<void> {
  // Payload stores emails lower-cased.
  const email = process.argv
    .slice(2)
    .find((arg) => arg.includes('@'))
    ?.trim()
    .toLowerCase()
  if (!email) throw new Error('Usage: pnpm reset-totp <email>')

  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    overrideAccess: true,
  })
  const user = docs[0]
  if (!user) throw new Error(`No account with email ${email}`)

  await payload.update({
    collection: 'users',
    id: user.id,
    data: { totpSecret: null, sessions: [] },
    overrideAccess: true,
  })
  // The fields cleared are not diffed by the audit hooks, so the reset is logged here, as the
  // button's endpoint does; no one is signed in, so the actor is the system.
  await recordAudit(await createLocalReq({}, payload), {
    action: 'totpReset',
    entity: 'users',
    docId: user.id,
    docTitle: user.email,
    actor: null,
  })
  payload.logger.info(`2FA reset for ${email}; it will set up a new authenticator at next login.`)
}

await resetTotp()
process.exit(0)
