import type { Payload, Where } from 'payload'

import { TEAM_GROUPS } from '@/collections/TeamMembers'
import { ar } from '@/i18n/ar'
import type { TeamMember } from '@/payload-types'

import { isRecipientValue, OFFICE } from './contact'
import type { TeamGroup } from './aboutPage'

/*
 * Who a reader can write to (P3-18): the editorial office, and the members who agreed both
 * to be listed and to receive messages. The page gets each member's id, name and role, never
 * an address; `resolveRecipient` finds the address on the server when a message is sent
 * (P4-03), checking the consent again at that moment.
 */

export type Recipient = { id: number; name: string; role: string | null }
export type RecipientGroup = { group: TeamGroup; title: string; members: Recipient[] }

const byName = new Intl.Collator('ar')
const text = (v: string | null | undefined) => v?.trim() || null

const CONSENTED: Where[] = [{ listed: { equals: true } }, { contactable: { equals: true } }]

/** The members a reader can write to, by section in TEAM_GROUPS' order, then `order` and name. */
export async function loadRecipients(payload: Payload): Promise<RecipientGroup[]> {
  const { docs } = await payload.find({
    collection: 'team-members',
    where: { and: CONSENTED },
    pagination: false,
    depth: 0,
    select: { name: true, role: true, group: true, order: true },
    overrideAccess: false,
  })
  const rows = (docs as Pick<TeamMember, 'id' | 'name' | 'role' | 'group' | 'order'>[]).filter(
    (m) => m.name?.trim(),
  )
  return TEAM_GROUPS.map((group) => ({
    group,
    title: ar.sitePages.team.groups[group],
    members: rows
      .filter((m) => m.group === group)
      .sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0) || byName.compare(a.name.trim(), b.name.trim()),
      )
      .map((m) => ({ id: m.id, name: m.name.trim(), role: text(m.role) })),
  })).filter((g) => g.members.length > 0)
}

export type ResolvedRecipient =
  { kind: 'office' } | { kind: 'member'; id: number; name: string; email: string }

/**
 * Where a message goes, decided on the server from the form's `to` (P4-03 delivers it): the
 * office, or a member who is still listed, still agrees to messages and has an address.
 * Anything else, including a member who withdrew consent after the page was loaded, is null.
 * The address is read past field access here only, and never returned to the browser.
 */
export async function resolveRecipient(
  payload: Payload,
  to: string,
): Promise<ResolvedRecipient | null> {
  const value = to.trim()
  if (!isRecipientValue(value)) return null
  if (value === OFFICE) return { kind: 'office' }
  const { docs } = await payload.find({
    collection: 'team-members',
    where: { and: [{ id: { equals: Number(value) } }, ...CONSENTED] },
    limit: 1,
    depth: 0,
    select: { name: true, email: true },
    overrideAccess: true,
  })
  const m = docs[0] as Pick<TeamMember, 'id' | 'name' | 'email'> | undefined
  const email = text(m?.email)
  return m && email ? { kind: 'member', id: m.id, name: m.name.trim(), email } : null
}
