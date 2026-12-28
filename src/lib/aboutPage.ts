import type { Payload } from 'payload'

import { relationId } from '@/access/roles'
import type { BodyData, MediaView } from '@/components/body/render'
import { TEAM_GROUPS } from '@/collections/TeamMembers'
import { CONTACT_PATH } from '@/components/site/nav'
import { contactSiteKey } from '@/feedback/config'
import { ar } from '@/i18n/ar'
import type { About, Author, TeamMember } from '@/payload-types'

import { authorsWithPages } from './authorPage'
import { loadBodyData } from './body/load'
import { publicImages } from './publicImages'
import { publicPaths } from './publicPaths'

/*
 * The "about" page (P3-16; docs/PLAN.md §3.6): the text the Super Admin keeps in the `about`
 * global, then the team. Everything is read as a visitor: only members who agreed to be
 * listed are returned, and a member's email and contact consent are never selected (the
 * email is staff-only by field access too). Writing to a member goes through the contact
 * page (P3-18), which delivers the message on the server: once its form is open
 * (Turnstile configured, P4-03), a member who agreed to messages gets a link to it, addressed by id.
 */

export type TeamGroup = (typeof TEAM_GROUPS)[number]

export type TeamCard = {
  id: number
  name: string
  role: string | null
  bio: string | null
  photo: MediaView | null
  /** The member's author page, when they have one (a public article credits them). */
  authorHref: string | null
  /** The contact form addressed to the member, when they agreed to messages and it is open. */
  contactHref: string | null
}

export type TeamSection = { group: TeamGroup; title: string; members: TeamCard[] }

export type AboutPage = {
  title: string
  intro: string | null
  body: About['body']
  bodyData: BodyData
  teamHeading: string
  teamIntro: string | null
  team: TeamSection[]
}

const visitor = { overrideAccess: false as const }

const text = (v: string | null | undefined) => v?.trim() || null

/**
 * What a visitor may see of a member; never the email. Contact consent is read only once
 * the contact form is open, to link to it.
 */
const MEMBER_SELECT = {
  name: true,
  role: true,
  group: true,
  order: true,
  bio: true,
  photo: true,
  author: true,
} as const

type MemberRow = Pick<TeamMember, 'id' | keyof typeof MEMBER_SELECT> &
  Partial<Pick<TeamMember, 'contactable'>>

/** The contact form addressed to a member (the form takes `to` only from its own list). */
export const contactHref = (id: number) => `${CONTACT_PATH}?to=${id}#write`

const byName = new Intl.Collator('ar')

/** The listed team, by section in TEAM_GROUPS' order, then by `order` and name. */
export async function loadTeam(payload: Payload): Promise<TeamSection[]> {
  const contactOpen = Boolean(contactSiteKey())
  const { docs } = await payload.find({
    collection: 'team-members',
    // The read access already limits visitors to listed members; asked again here.
    where: { listed: { equals: true } },
    pagination: false,
    depth: 0,
    select: contactOpen ? { ...MEMBER_SELECT, contactable: true } : MEMBER_SELECT,
    ...visitor,
  })
  const rows = (docs as MemberRow[]).filter((m) => m.name?.trim())
  if (rows.length === 0) return []

  const authorIds = rows.map((m) => relationId(m.author ?? null)).filter((id) => id != null)
  const [images, withPages] = await Promise.all([
    publicImages(
      payload,
      rows.map((m) => relationId(m.photo ?? null)),
    ),
    authorsWithPages(payload, authorIds),
  ])
  const slugs = new Map<number, string>()
  if (withPages.size > 0) {
    const { docs: authors } = await payload.find({
      collection: 'authors',
      where: { id: { in: [...withPages] } },
      pagination: false,
      depth: 0,
      select: { slug: true },
      ...visitor,
    })
    for (const a of authors as Pick<Author, 'id' | 'slug'>[]) if (a.slug) slugs.set(a.id, a.slug)
  }

  return TEAM_GROUPS.map((group) => ({
    group,
    title: ar.sitePages.team.groups[group],
    members: rows
      .filter((m) => m.group === group)
      .sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0) || byName.compare(a.name.trim(), b.name.trim()),
      )
      .map((m) => {
        const photo = relationId(m.photo ?? null)
        const author = relationId(m.author ?? null)
        const slug = author != null ? slugs.get(author) : undefined
        return {
          id: m.id,
          name: m.name.trim(),
          role: text(m.role),
          bio: text(m.bio),
          photo: photo != null ? (images.get(photo) ?? null) : null,
          authorHref: slug ? publicPaths.author(slug) : null,
          contactHref: contactOpen && m.contactable === true ? contactHref(m.id) : null,
        }
      }),
  })).filter((s) => s.members.length > 0)
}

/** The about page: its text, what the text points to, and the team. */
export async function loadAboutPage(payload: Payload): Promise<AboutPage> {
  const [about, team] = await Promise.all([
    payload.findGlobal({ slug: 'about', depth: 0, ...visitor }),
    loadTeam(payload),
  ])
  const body = about.body ?? null
  return {
    title: text(about.title) ?? ar.sitePages.about.label,
    intro: text(about.intro),
    body,
    bodyData: await loadBodyData(payload, { body, references: [] }),
    teamHeading: text(about.teamHeading) ?? ar.sitePages.team.plural,
    teamIntro: text(about.teamIntro),
    team,
  }
}
