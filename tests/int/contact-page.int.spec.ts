import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { OFFICE } from '@/lib/contact'
import { loadRecipients, resolveRecipient } from '@/lib/contactPage'
import config from '@/payload.config'
import type { TeamMember } from '@/payload-types'

/*
 * Who a reader can write to (P3-18): only members both listed and agreeing to messages, by
 * id, name and role, never an address; the server finds the address from the id alone and
 * checks the consent again.
 */

const tag = `contact-${Date.now()}`
let payload: Payload

const member = (name: string, data: Partial<TeamMember>) =>
  payload.create({
    collection: 'team-members',
    data: {
      name: `${name} ${tag}`,
      email: `${name}-${tag}@example.test`,
      group: 'editorial',
      listed: true,
      contactable: true,
      ...data,
    } as RequiredDataFromCollectionSlug<'team-members'>,
    overrideAccess: true,
  })

describe('contact recipients', () => {
  let open: TeamMember
  let second: TeamMember
  let unlisted: TeamMember
  let declined: TeamMember
  let noEmail: TeamMember

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    open = await member('ب', { role: 'محرر', order: 1 })
    second = await member('أ', { group: 'leadership', order: 1 })
    unlisted = await member('ج', { listed: false })
    declined = await member('د', { contactable: false })
    noEmail = await member('ه', { email: null } as Partial<TeamMember>)
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'team-members',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
  })

  const mine = async () =>
    (await loadRecipients(payload))
      .map((g) => ({ ...g, members: g.members.filter((m) => m.name.endsWith(tag)) }))
      .filter((g) => g.members.length > 0)

  it('lists only listed members who agreed to messages, by group, with no address', async () => {
    const groups = await mine()
    expect(groups.map((g) => g.group)).toEqual(['leadership', 'editorial'])
    const ids = groups.flatMap((g) => g.members.map((m) => m.id))
    expect(ids).toContain(open.id)
    expect(ids).toContain(second.id)
    expect(ids).toContain(noEmail.id)
    expect(ids).not.toContain(unlisted.id)
    expect(ids).not.toContain(declined.id)
    for (const m of groups.flatMap((g) => g.members)) {
      expect(Object.keys(m).sort()).toEqual(['id', 'name', 'role'])
    }
    expect(JSON.stringify(groups)).not.toContain('@example.test')
    expect(groups[1].members.find((m) => m.id === open.id)?.role).toBe('محرر')
  })

  it('resolves the office and consenting members on the server only', async () => {
    expect(await resolveRecipient(payload, OFFICE)).toEqual({ kind: 'office' })
    expect(await resolveRecipient(payload, String(open.id))).toEqual({
      kind: 'member',
      id: open.id,
      name: `ب ${tag}`,
      email: `ب-${tag}@example.test`,
    })
    for (const m of [unlisted, declined, noEmail]) {
      expect(await resolveRecipient(payload, String(m.id))).toBeNull()
    }
    for (const bad of [
      '',
      '0',
      '-1',
      '1.5',
      '1 OR 1=1',
      'Office',
      `${open.id}x`,
      '99999999999',
      '9999999999',
    ]) {
      expect(await resolveRecipient(payload, bad)).toBeNull()
    }
  })

  it('stops delivering to a member who withdraws consent', async () => {
    await payload.update({
      collection: 'team-members',
      id: second.id,
      data: { contactable: false },
      overrideAccess: true,
    })
    expect(await resolveRecipient(payload, String(second.id))).toBeNull()
    expect((await mine()).flatMap((g) => g.members.map((m) => m.id))).not.toContain(second.id)
  })
})
