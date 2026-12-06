import type { Endpoint } from 'payload'
import { totpAccess } from 'payload-totp'

import { activeUser } from '@/access/roles'
import { ar } from '@/i18n/ar'
import { importReference } from '@/lib/cite/importReference'

const t = ar.references.import

/**
 * POST /api/references/import {input}: a pasted DOI, BibTeX entry or RIS record as the
 * References form's fields, for the editor to check before saving. Nothing is written. For
 * whoever may add references (any active staff member), in a 2FA-verified session; custom
 * endpoints are outside payload-totp's access wrapper, so the check is explicit. When the DOI
 * is already in the library, the existing reference is named so it isn't entered twice.
 */
export const referenceImportEndpoint: Endpoint = {
  path: '/import',
  method: 'post',
  handler: async (req) => {
    const allowed = await totpAccess(({ req: { user } }) => Boolean(activeUser(user)))({ req })
    if (allowed !== true) {
      return Response.json({ message: req.t('error:unauthorized') }, { status: 403 })
    }
    const body = (await req.json?.().catch(() => null)) as { input?: unknown } | null
    const input = typeof body?.input === 'string' ? body.input : ''
    const result = await importReference(input)
    if (!result.ok) {
      return Response.json({ message: t.errors[result.error] }, { status: 400 })
    }
    const existing = result.data.doi
      ? (
          await req.payload.find({
            collection: 'references',
            where: { doi: { equals: result.data.doi } },
            limit: 1,
            depth: 0,
            overrideAccess: true,
            req,
            select: { label: true },
          })
        ).docs[0]
      : undefined
    return Response.json({
      data: result.data,
      warnings: result.warnings.map((w) => t.warnings[w]),
      existing: existing ? { id: existing.id, label: existing.label } : null,
    })
  },
}
