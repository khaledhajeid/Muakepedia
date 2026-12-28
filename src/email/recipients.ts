import type { Payload } from 'payload'

/** Someone a notice goes to. */
export type Recipient = { id: number; email: string; name?: string | null }

const select = { email: true, name: true } as const

/** The active Super Admins. */
export async function superAdmins(payload: Payload): Promise<Recipient[]> {
  const { docs } = await payload.find({
    collection: 'users',
    where: { and: [{ role: { equals: 'superAdmin' } }, { active: { not_equals: false } }] },
    depth: 0,
    limit: 50,
    pagination: false,
    overrideAccess: true,
    select,
  })
  return docs.filter((u) => u.email)
}

/** The accounts with these ids that are still active. */
export async function activeUsers(payload: Payload, ids: readonly number[]): Promise<Recipient[]> {
  if (!ids.length) return []
  const { docs } = await payload.find({
    collection: 'users',
    where: { and: [{ id: { in: [...ids] } }, { active: { not_equals: false } }] },
    depth: 0,
    limit: ids.length,
    pagination: false,
    overrideAccess: true,
    select,
  })
  return docs.filter((u) => u.email)
}
