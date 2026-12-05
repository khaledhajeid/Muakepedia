import { NotFound, type Endpoint } from 'payload'
import { totpAccess } from 'payload-totp'

import { isSuperAdmin } from '@/access/roles'
import { recordAudit } from '@/audit/AuditLog'

/**
 * POST /api/users/:id/reset-totp — a Super Admin, in a 2FA-verified session, clears
 * another account's authenticator (lost phone). The account's sessions are revoked,
 * and with `forceSetup` its next login goes straight to 2FA setup.
 * Custom endpoints are outside payload-totp's access wrapper, so the check is explicit.
 */
export const resetTotpEndpoint: Endpoint = {
  path: '/:id/reset-totp',
  method: 'post',
  handler: async (req) => {
    const allowed = await totpAccess(({ req: { user } }) => isSuperAdmin(user))({ req })
    if (allowed !== true) {
      return Response.json({ message: req.t('error:unauthorized') }, { status: 403 })
    }

    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id) || id === req.user?.id) {
      return Response.json({ message: req.t('error:unspecific') }, { status: 400 })
    }

    try {
      const account = await req.payload.update({
        collection: 'users',
        id,
        data: { totpSecret: null, sessions: [] },
        overrideAccess: true,
        req,
      })
      await recordAudit(req, {
        action: 'totpReset',
        entity: 'users',
        docId: account.id,
        docTitle: account.email,
      })
    } catch (err) {
      if (err instanceof NotFound) {
        return Response.json({ message: req.t('error:notFound') }, { status: 404 })
      }
      throw err
    }
    return Response.json({ ok: true })
  },
}
