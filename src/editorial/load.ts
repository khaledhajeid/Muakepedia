import type { Payload, PayloadRequest } from 'payload'

import { STANDARDS_SLUG, type Standards, type StoredStandards, standardsFrom } from './standards'

/** The editorial standards in force (src/globals/EditorialStandards.ts), for server code. */
export async function loadStandards(payload: Payload, req?: PayloadRequest): Promise<Standards> {
  const stored = await payload.findGlobal({
    slug: STANDARDS_SLUG,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  return standardsFrom(stored as unknown as StoredStandards)
}
