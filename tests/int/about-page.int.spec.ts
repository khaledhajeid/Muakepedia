import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { contactHref, loadAboutPage, loadTeam } from '@/lib/aboutPage'
import { publicPaths } from '@/lib/publicPaths'
import config from '@/payload.config'
import type { Article, Author, ClassificationNode, TeamMember, User } from '@/payload-types'

import { publishable, type Publishable } from '../helpers/checklist'
import { cleanupTree, codeMaker } from '../helpers/tree'

/*
 * The about page and its team (P3-16): visitors see only members who agreed to be listed,
 * by section and order; no member's email reaches the page; a member's name links to their
 * author page only once they have one; a member who agreed to messages gets a link to the
 * contact form only while it can be sent (Turnstile configured, P4-03).
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `team-${Date.now()}`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let editor: User
let field: ClassificationNode

const member = (name: string, data: Partial<TeamMember>) =>
  payload.create({
    collection: 'team-members',
    data: {
      name: `${name} ${tag}`,
      email: `${name}-${tag}@example.test`,
      contactable: true,
      ...data,
    } as RequiredDataFromCollectionSlug<'team-members'>,
    overrideAccess: true,
  })

const author = (nameAr: string) =>
  payload.create({
    collection: 'authors',
    data: { nameAr: `${nameAr} ${tag}` } as RequiredDataFromCollectionSlug<'authors'>,
    overrideAccess: true,
  })

const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameEn: `Node ${tag}`,
      status: 'approved',
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

describe('about page and team', () => {
  let published: Author
  let unpublished: Author
  let chief: TeamMember
  let deputy: TeamMember
  let engineer: TeamMember
  let hidden: TeamMember

  const env = { ...process.env }

  beforeAll(async () => {
    // The contact form closed, unless a test opens it.
    delete process.env.TURNSTILE_SITE_KEY
    delete process.env.TURNSTILE_SECRET_KEY
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    const domain = await node({ nameAr: `مجال ${tag}`, level: 'L1' })
    field = await node({
      nameAr: `حقل ${tag}`,
      level: 'L2',
      parent: domain.id,
      parentRelationType: 'genusSpecies',
    } as Partial<ClassificationNode>)
    editor = await payload.create({
      collection: 'users',
      data: {
        email: `${tag}-editor@example.test`,
        password: PASSWORD,
        role: 'editor',
        scopeNodes: [domain.id],
      },
      overrideAccess: true,
    })
    published = await author('سلمى')
    unpublished = await author('نادر')
    await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag}`,
        primaryNode: field.id,
        ...ready,
        authors: [published.id],
        _status: 'published',
      } as Article,
      user: { ...editor, _strategy: 'totp' } as User,
      overrideAccess: false,
    })

    // Out of order on purpose: the page sorts by section, then `order`, then name.
    engineer = await member('ب-مهندس', { group: 'knowledgeEngineering', listed: true })
    deputy = await member('نائب', {
      group: 'leadership',
      order: 2,
      listed: true,
      role: 'نائب رئيس التحرير',
      author: unpublished.id,
    })
    chief = await member('رئيس', {
      group: 'leadership',
      order: 1,
      listed: true,
      role: 'رئيس التحرير',
      bio: 'أستاذ الفيزياء.\nيكتب في البصريات.',
      author: published.id,
    })
    hidden = await member('مستتر', { group: 'leadership', order: 0, listed: false })
  })

  afterAll(async () => {
    process.env = env
    await payload.delete({
      collection: 'team-members',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'authors',
      where: { nameAr: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
  })

  const mine = async () =>
    (await loadTeam(payload))
      .map((s) => ({ ...s, members: s.members.filter((m) => m.name.includes(tag)) }))
      .filter((s) => s.members.length > 0)

  it('lists only members who agreed, by section, order and name', async () => {
    const team = await mine()
    expect(team.map((s) => [s.group, s.members.map((m) => m.id)])).toEqual([
      ['leadership', [chief.id, deputy.id]],
      ['knowledgeEngineering', [engineer.id]],
    ])
    expect(team.flatMap((s) => s.members).some((m) => m.id === hidden.id)).toBe(false)
    expect(team[0]).toMatchObject({ title: 'القيادة العلمية' })
  })

  it("never carries a member's email or contact consent", async () => {
    const team = await mine()
    expect(JSON.stringify(team)).not.toContain('@example.test')
    for (const m of team.flatMap((s) => s.members)) {
      expect(Object.keys(m).sort()).toEqual([
        'authorHref',
        'bio',
        'contactHref',
        'id',
        'name',
        'photo',
        'role',
      ])
      // No link to the contact form while it cannot be sent (P4-03).
      expect(m.contactHref).toBeNull()
    }
    // The page as a whole, too.
    expect(JSON.stringify(await loadAboutPage(payload))).not.toContain(`-${tag}@example.test`)
  })

  it('links a member to their author page only once they have one', async () => {
    const [leadership] = await mine()
    expect(leadership.members[0]).toEqual({
      id: chief.id,
      name: `رئيس ${tag}`,
      role: 'رئيس التحرير',
      bio: 'أستاذ الفيزياء.\nيكتب في البصريات.',
      photo: null,
      authorHref: publicPaths.author(published.slug as string),
      contactHref: null,
    })
    expect(leadership.members[1].authorHref).toBeNull()
  })

  it('links a member who agreed to messages to the form once it can be sent', async () => {
    process.env.TURNSTILE_SITE_KEY = '1x00000000000000000000AA'
    process.env.TURNSTILE_SECRET_KEY = '1x0000000000000000000000000000000AA'
    await payload.update({
      collection: 'team-members',
      id: deputy.id,
      data: { contactable: false },
      overrideAccess: true,
    })
    try {
      const members = (await mine()).flatMap((s) => s.members)
      expect(members.find((m) => m.id === chief.id)?.contactHref).toBe(contactHref(chief.id))
      expect(members.find((m) => m.id === deputy.id)?.contactHref).toBeNull()
    } finally {
      delete process.env.TURNSTILE_SITE_KEY
      delete process.env.TURNSTILE_SECRET_KEY
    }
  })

  it('reads the about text with fallbacks for empty headings', async () => {
    const page = await loadAboutPage(payload)
    expect(page.title.length).toBeGreaterThan(0)
    expect(page.teamHeading.length).toBeGreaterThan(0)
  })
})
