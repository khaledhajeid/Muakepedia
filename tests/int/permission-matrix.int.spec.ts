import {
  createLocalReq,
  getPayload,
  type Access,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { relationId } from '@/access/roles'
import { inviteAccount } from '@/auth/invite'
import config from '@/payload.config'
import type { Article, ClassificationNode, Media, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable, SIGNED_CHECKLIST } from '../helpers/checklist'
import { REVIEWED_C } from '../helpers/reviews'

/*
 * The permission matrix of docs/PLAN.md §8, end to end (P1-18).
 *
 * Part one sweeps every collection and global the app registers: each must be on the
 * lists below, so a new one fails here until someone decides who reads and writes it.
 * Visitors, sessions that have not passed 2FA and deactivated accounts write nothing and
 * read only what is public.
 *
 * Part two runs each row of the §8 table against the real database, for eight actors:
 * Super Admin; an editor whose subtree holds the article, and one whose subtree doesn't;
 * their reviewers; a knowledge engineer; a deactivated editor; and a visitor. Each cell
 * records what actually happened, not whether the call threw, because some refusals are
 * silent (a field the actor may not set is dropped). The feature specs test each rule in
 * depth; this one is the table.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `matrix-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
const started = new Date().toISOString()

// ---------------------------------------------------------------------------------------
// Part one: every collection and global
// ---------------------------------------------------------------------------------------

/** Collections visitors may read: all rows, or only the public ones (a filter). */
const PUBLIC_COLLECTIONS: Record<string, 'all' | 'filtered'> = {
  articles: 'filtered', // published, unarchived, not withdrawn
  authors: 'all',
  media: 'filtered', // approved
  references: 'all',
  'classification-nodes': 'filtered', // approved and archived
  'node-relations': 'filtered', // between approved nodes
  'tree-releases': 'filtered', // published
  'team-members': 'filtered', // listed (consent)
  documents: 'all',
  'article-withdrawals': 'all', // the notices; names and notes are staff's (field access)
  concepts: 'filtered', // published (not draft)
  terms: 'filtered', // of published concepts; who checked them is staff's (field access)
  'concept-history': 'filtered', // of published concepts; who made a change is staff's
  dossiers: 'filtered', // past the production gate; working sections are staff's (field access)
}

/** Staff-only collections: nothing for visitors. */
const STAFF_COLLECTIONS = [
  'users',
  'redirects',
  'node-changes',
  'audit-log',
  'infobox-templates',
  'revision-requests',
  'node-proposals',
  'article-checklists',
  'review-reports', // confidential: editors in scope, never the article's authors
  'editorial-decisions', // editors and the Super Admin; append-only (no update or delete)
  'dossier-assessments', // each assessor their own, the Super Admin all; never deleted
  'dossier-decisions', // the Super Admin decides; editors read; append-only
  'feedback', // the endpoint writes; Super Admin all, editors their scope minus complaints, and theirs
  'contact-messages', // the endpoint writes; the Super Admin alone reads and works them
  'link-checks', // the nightly check writes; editors and the Super Admin read, approve copies
  'quality-samples', // the Super Admin opens and closes; editors fill in; never deleted
  'newsletter-subscribers', // the endpoints write; the Super Admin alone reads, and erases
]

/** Written only by hooks, never through the API, Super Admin included. */
const APPEND_ONLY = ['node-changes', 'audit-log', 'article-checklists', 'concept-history']

/**
 * Payload's and plugins' own collections. Not ours to grant, but checked: visitors get
 * nothing, and the one any signed-in account may write has no API at all.
 */
const INTERNAL_COLLECTIONS = [
  'payload-kv',
  'payload-jobs',
  'payload-locked-documents',
  'payload-preferences',
  'payload-migrations',
  'totp-attempts',
]

/** Payload's own globals: the scheduler's run dates, the Super Admin's only. */
const INTERNAL_GLOBALS = ['payload-jobs-stats']

const PUBLIC_GLOBALS: Record<string, 'all' | 'filtered'> = {
  'site-settings': 'all',
  home: 'all',
  about: 'all',
  'editorial-policy': 'filtered', // the published version only
  'theoretical-framework': 'filtered', // the published version only
  'editorial-standards': 'all',
}

type Grant = 'all' | 'filtered' | 'none'

const grant = async (fn: Access | undefined, user: User | null): Promise<Grant> => {
  if (!fn) return 'none'
  const req = await createLocalReq({ user: (user ?? undefined) as never }, payload)
  const result = await fn({ req })
  return result === true ? 'all' : result ? 'filtered' : 'none'
}

/** Kept with versions; `readVersions` only means something for these. */
const VERSIONED = ['articles', 'editorial-policy', 'theoretical-framework']

const isGlobal = (slug: string) => slug in PUBLIC_GLOBALS
const opsOf = (slug: string) => [
  ...(isGlobal(slug) ? [] : ['create', 'delete']),
  'read',
  'update',
  ...(VERSIONED.includes(slug) ? ['readVersions'] : []),
]

/** What each collection and global grants `user`, as `{ 'slug.op': grant }`. */
async function grants(user: User | null, slugs?: string[]) {
  const out: Record<string, Grant> = {}
  for (const c of [...payload.config.collections, ...payload.config.globals]) {
    if (slugs && !slugs.includes(c.slug)) continue
    const access = c.access as Record<string, Access | undefined>
    for (const op of opsOf(c.slug)) out[`${c.slug}.${op}`] = await grant(access[op], user)
  }
  return out
}

/** What a visitor gets: public reads, nothing else. */
function visitorGrants(slugs: string[]) {
  const out: Record<string, Grant> = {}
  for (const slug of slugs) {
    for (const op of opsOf(slug)) {
      const pub = isGlobal(slug) ? PUBLIC_GLOBALS[slug] : PUBLIC_COLLECTIONS[slug]
      out[`${slug}.${op}`] = op === 'read' && pub ? pub : 'none'
    }
  }
  return out
}

const OUR_COLLECTIONS = [...Object.keys(PUBLIC_COLLECTIONS), ...STAFF_COLLECTIONS]
const OURS = [...OUR_COLLECTIONS, ...Object.keys(PUBLIC_GLOBALS)]

// ---------------------------------------------------------------------------------------
// Part two: the §8 table
// ---------------------------------------------------------------------------------------

const ACTORS = [
  'superAdmin',
  'editor',
  'outsider',
  'reviewer',
  'outsideReviewer',
  'engineer',
  'deactivated',
  'visitor',
] as const
type Actor = (typeof ACTORS)[number]
type Outcome = boolean | string

let users: Record<Exclude<Actor, 'visitor'>, User>
let domainA: ClassificationNode
let domainB: ClassificationNode
let fieldA: ClassificationNode
let disciplineA: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (actor: Actor) =>
  actor === 'visitor'
    ? { overrideAccess: false as const }
    : { user: verified(users[actor]), overrideAccess: false as const }

/** Runs `attempt` for every actor; a refusal (thrown) counts as `false`. */
async function row(attempt: (actor: Actor) => Promise<Outcome>) {
  const out = {} as Record<Actor, Outcome>
  for (const actor of ACTORS) {
    try {
      out[actor] = await attempt(actor)
    } catch {
      out[actor] = false
    }
  }
  return out
}

/** Expected outcomes: listed actors get their value, all others `false`. */
const only = (allowed: Partial<Record<Actor, Outcome>>) =>
  Object.fromEntries(ACTORS.map((a) => [a, allowed[a] ?? false])) as Record<Actor, Outcome>

let nameSeq = 0
const node = (data: Partial<ClassificationNode>) =>
  payload.create({
    collection: 'classification-nodes',
    data: {
      code: nextCode(),
      nameAr: `مدخل ${tag} ${++nameSeq}`,
      nameEn: `Node ${tag} ${nameSeq}`,
      status: 'approved',
      ...(data.level !== 'L1' && { parentRelationType: 'genusSpecies' as const }),
      ...data,
    } as RequiredDataFromCollectionSlug<'classification-nodes'>,
    overrideAccess: true,
  })

let titleSeq = 0
const articleData = (status: 'draft' | 'published') =>
  ({
    titleAr: `مقالة ${tag} ${++titleSeq}`,
    primaryNode: fieldA.id,
    ...ready,
    _status: status,
  }) as Article

/** An article in the editor's subtree, made by Super Admin (or by `by`). */
const fixture = (status: 'draft' | 'published', by: Actor = 'superAdmin') =>
  payload.create({
    collection: 'articles',
    data: articleData(status),
    draft: status === 'draft',
    ...as(by),
  })

const stored = (id: number, draft = false) =>
  payload.findByID({ collection: 'articles', id, depth: 0, draft, overrideAccess: true })

const image = async () => {
  const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#555' } })
    .png()
    .toBuffer()
  return { data, mimetype: 'image/png', name: `${tag}-${++nameSeq}.png`, size: data.length }
}

describe('Permission matrix (PLAN §8)', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    domainA = await node({ level: 'L1' })
    domainB = await node({ level: 'L1' })
    fieldA = await node({ level: 'L2', parent: domainA.id })
    disciplineA = await node({ level: 'L3', parent: fieldA.id })

    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    const superAdmin = await seed('admin', { role: 'superAdmin' })
    const editor = await seed('editor', { role: 'editor', scopeNodes: [domainA.id] })
    const outsider = await seed('outsider', { role: 'editor', scopeNodes: [domainB.id] })
    users = {
      superAdmin,
      editor,
      outsider,
      reviewer: await seed('reviewer', { supervisor: editor.id }),
      outsideReviewer: await seed('outside-reviewer', { supervisor: outsider.id }),
      engineer: await seed('engineer', {
        supervisor: outsider.id,
        capabilities: ['knowledgeEngineer'],
      }),
      deactivated: await seed('deactivated', {
        role: 'editor',
        scopeNodes: [domainA.id],
        active: false,
      }),
    }
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'media',
      where: { filename: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'team-members',
      where: { name: { like: tag } },
      overrideAccess: true,
    })
    // The policy row below saves drafts only; drop the versions this run made.
    await payload.db.deleteVersions({
      globalSlug: 'editorial-policy',
      where: { createdAt: { greater_than_equal: started } },
    })
    await cleanupTree(payload, { tag, codes: issued })
  })

  describe('every collection and global', () => {
    it('has a deliberate access rule (add new ones to the lists above)', () => {
      const known = [...OUR_COLLECTIONS, ...INTERNAL_COLLECTIONS].sort()
      expect(payload.config.collections.map((c) => c.slug).sort()).toEqual(known)
      expect(payload.config.globals.map((g) => g.slug).sort()).toEqual(
        [...Object.keys(PUBLIC_GLOBALS), ...INTERNAL_GLOBALS].sort(),
      )
      const versioned = [...payload.config.collections, ...payload.config.globals]
        .filter((c) => c.versions)
        .map((c) => c.slug)
      expect(versioned.sort()).toEqual([...VERSIONED].sort())
    })

    it('gives visitors public reads only', async () => {
      expect(await grants(null, OURS)).toEqual(visitorGrants(OURS))
      const internal = await grants(null, INTERNAL_COLLECTIONS)
      expect(Object.entries(internal).filter(([, g]) => g !== 'none')).toEqual([])
    })

    it('keeps the scheduler’s run dates to the Super Admin', async () => {
      const access = payload.config.globals.find((g) => g.slug === 'payload-jobs-stats')!.access
      for (const actor of ['editor', 'reviewer'] as const) {
        const user = { ...users[actor], _strategy: 'totp' } as User
        expect(await grant(access.read as Access, user), actor).toBe('none')
        expect(await grant(access.update as Access, user), actor).toBe('none')
      }
      const admin = { ...users.superAdmin, _strategy: 'totp' } as User
      expect(await grant(access.update as Access, admin)).toBe('all')
      expect(await grant(access.update as Access, null)).toBe('none')
    })

    it('treats a session without 2FA as a visitor, except for reading its own account', async () => {
      for (const actor of ['superAdmin', 'editor', 'reviewer'] as const) {
        const session = { ...users[actor], _strategy: 'local-jwt' } as User
        expect(await grants(session, OURS), actor).toEqual({
          ...visitorGrants(OURS),
          'users.read': 'filtered',
        })
      }
      // Any signed-in account may write this one, but it has no REST or GraphQL API.
      const migrations = payload.config.collections.find((c) => c.slug === 'payload-migrations')
      expect(migrations?.endpoints).toBe(false)
      expect(migrations?.graphQL).toBe(false)
    })

    it('treats a deactivated account as a visitor, even with 2FA', async () => {
      const superAdmin = verified({ ...users.superAdmin, active: false })
      expect(await grants(superAdmin, OURS)).toEqual(visitorGrants(OURS))
      // The session itself ends too: a deactivated account is signed out on every request.
      await expect(
        payload.login({
          collection: 'users',
          data: { email: email('deactivated'), password: PASSWORD },
        }),
      ).rejects.toThrow()
    })

    it('keeps the change logs append-only, for Super Admin too', async () => {
      const all = await grants(verified(users.superAdmin), APPEND_ONLY)
      for (const slug of APPEND_ONLY) {
        expect(all[`${slug}.read`]).toBe('all')
        for (const op of ['create', 'update', 'delete'])
          expect(all[`${slug}.${op}`], op).toBe('none')
      }
    })
  })

  describe('articles', () => {
    it('create a draft: Super Admin; editors and reviewers in scope', async () => {
      const result = await row(async (actor) => {
        const doc = await payload.create({
          collection: 'articles',
          data: articleData('draft'),
          draft: true,
          ...as(actor),
        })
        return (await stored(doc.id, true))._status === 'draft'
      })
      expect(result).toEqual(only({ superAdmin: true, editor: true, reviewer: true }))
    })

    it('publish: Super Admin; editors in scope, directly', async () => {
      const result = await row(async (actor) => {
        const doc = await payload.create({
          collection: 'articles',
          data: articleData('published'),
          ...as(actor),
        })
        return (await stored(doc.id))._status === 'published'
      })
      expect(result).toEqual(only({ superAdmin: true, editor: true }))
    })

    it('edit a published article: Super Admin; editors in scope', async () => {
      const result = await row(async (actor) => {
        const live = await fixture('published')
        await payload.update({
          collection: 'articles',
          id: live.id,
          data: { summary: `تعديل ${actor}`, checklist: SIGNED_CHECKLIST },
          ...as(actor),
        })
        return (await stored(live.id)).summary === `تعديل ${actor}`
      })
      expect(result).toEqual(only({ superAdmin: true, editor: true }))
    })

    it('propose changes as a draft over a published article: reviewers in scope too', async () => {
      const result = await row(async (actor) => {
        const live = await fixture('published')
        await payload.update({
          collection: 'articles',
          id: live.id,
          data: { summary: `اقتراح ${actor}` },
          draft: true,
          ...as(actor),
        })
        const [draft, published] = [await stored(live.id, true), await stored(live.id)]
        return draft.summary === `اقتراح ${actor}` && published.summary !== draft.summary
      })
      expect(result).toEqual(only({ superAdmin: true, editor: true, reviewer: true }))
    })
  })

  it("approve a reviewer's revision: Super Admin; the reviewer's editor", async () => {
    const result = await row(async (actor) => {
      const draft = await fixture('draft', 'reviewer')
      // As the admin form sends it: the editor opened the reviewer's latest draft and
      // recorded the reviews (reviewers can't record them).
      const latest = await stored(draft.id, true)
      await payload.update({
        collection: 'articles',
        id: draft.id,
        data: {
          ...latest,
          reviews: REVIEWED_C,
          checklist: SIGNED_CHECKLIST,
          _status: 'published',
        } as Article,
        ...as(actor),
      })
      return (await stored(draft.id))._status === 'published'
    })
    expect(result).toEqual(only({ superAdmin: true, editor: true }))
  })

  it('archive: Super Admin and editors in scope; hard delete: Super Admin only', async () => {
    const archive = await row(async (actor) => {
      const live = await fixture('published')
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { archived: true },
        ...as(actor),
      })
      return (await stored(live.id)).archived === true
    })
    expect(archive).toEqual(only({ superAdmin: true, editor: true }))

    const hardDelete = await row(async (actor) => {
      const live = await fixture('published')
      await payload.delete({ collection: 'articles', id: live.id, ...as(actor) })
      const left = await payload.find({
        collection: 'articles',
        where: { id: { equals: live.id } },
        overrideAccess: true,
      })
      return left.totalDocs === 0
    })
    expect(hardDelete).toEqual(only({ superAdmin: true }))
  })

  it('feature: Super Admin and editors in scope', async () => {
    const result = await row(async (actor) => {
      const live = await fixture('published')
      // Reviewers may only save drafts, so they try it that way; the field stays theirs to see.
      await payload.update({
        collection: 'articles',
        id: live.id,
        data: { featured: true, featuredOrder: 1, checklist: SIGNED_CHECKLIST },
        draft: actor === 'reviewer',
        ...as(actor),
      })
      const after = await stored(live.id, actor === 'reviewer')
      return after.featured === true
    })
    expect(result).toEqual(only({ superAdmin: true, editor: true }))
  })

  it('upload media: every active account; reviewers’ uploads wait for review', async () => {
    const result = await row(async (actor) => {
      const doc = await payload.create({
        collection: 'media',
        data: { alt: `صورة ${tag}`, credit: 'موسوعة مُواكب', license: 'own' } as Media,
        file: await image(),
        ...as(actor),
      })
      return doc.status ?? 'approved'
    })
    expect(result).toEqual(
      only({
        superAdmin: 'approved',
        editor: 'approved',
        outsider: 'approved',
        reviewer: 'pending',
        outsideReviewer: 'pending',
        engineer: 'pending',
      }),
    )
  })

  describe('users', () => {
    it('invite: Super Admin anyone; an editor only their own reviewers', async () => {
      const send = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
      try {
        const result = await row(async (actor) => {
          const user = actor === 'visitor' ? undefined : verified(users[actor])
          const req = await createLocalReq({ user: user as never }, payload)
          const { user: invited } = await inviteAccount(req, {
            email: email(`invited-${actor}`),
            role: 'reviewer',
            supervisor: users.editor.id,
          })
          return (
            relationId(invited.supervisor) ===
            (user?.role === 'superAdmin' ? users.editor.id : user?.id)
          )
        })
        expect(result).toEqual(only({ superAdmin: true, editor: true, outsider: true }))
      } finally {
        send.mockRestore()
      }
    })

    it("deactivate a reviewer: Super Admin; the reviewer's own editor", async () => {
      const result = await row(async (actor) => {
        const target = await payload.create({
          collection: 'users',
          data: {
            email: email(`leaving-${actor}`),
            password: PASSWORD,
            role: 'reviewer',
            supervisor: users.editor.id,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'users',
          id: target.id,
          data: { active: false },
          ...as(actor),
        })
        const after = await payload.findByID({
          collection: 'users',
          id: target.id,
          overrideAccess: true,
        })
        return after.active === false
      })
      expect(result).toEqual(only({ superAdmin: true, editor: true }))
    })

    it('change an editor: Super Admin only', async () => {
      const result = await row(async (actor) => {
        await payload.update({
          collection: 'users',
          id: users.outsider.id,
          data: { name: `محرر ${actor}` },
          ...as(actor),
        })
        const after = await payload.findByID({
          collection: 'users',
          id: users.outsider.id,
          overrideAccess: true,
        })
        return after.name === `محرر ${actor}`
      })
      // Every account may edit its own profile: that is the outsider here.
      expect(result).toEqual(only({ superAdmin: true, outsider: true }))
    })
  })

  describe('classification tree', () => {
    it('major change (a new field): Super Admin only', async () => {
      const result = await row(async (actor) => {
        const created = await payload.create({
          collection: 'classification-nodes',
          data: {
            code: nextCode(),
            nameAr: `حقل ${tag} ${++nameSeq}`,
            nameEn: `Field ${tag} ${nameSeq}`,
            level: 'L2',
            parent: domainA.id,
            parentRelationType: 'genusSpecies',
            status: 'proposed',
          } as RequiredDataFromCollectionSlug<'classification-nodes'>,
          ...as(actor),
        })
        return Boolean(created.id)
      })
      expect(result).toEqual(only({ superAdmin: true }))
    })

    it('minor change (a new L4 branch): Super Admin and the knowledge engineer', async () => {
      const result = await row(async (actor) => {
        const created = await payload.create({
          collection: 'classification-nodes',
          data: {
            code: nextCode(),
            nameAr: `فرع ${tag} ${++nameSeq}`,
            nameEn: `Branch ${tag} ${nameSeq}`,
            level: 'L4',
            parent: disciplineA.id,
            parentRelationType: 'genusSpecies',
            status: 'proposed',
          } as RequiredDataFromCollectionSlug<'classification-nodes'>,
          ...as(actor),
        })
        return Boolean(created.id)
      })
      expect(result).toEqual(only({ superAdmin: true, engineer: true }))
    })

    it('submit a proposal: every active account', async () => {
      const result = await row(async (actor) => {
        const created = await payload.create({
          collection: 'node-proposals',
          data: {
            kind: 'other',
            justification: `مقترح ${tag}`,
          } as RequiredDataFromCollectionSlug<'node-proposals'>,
          depth: 0,
          ...as(actor),
        })
        return created.status === 'submitted'
      })
      expect(result).toEqual(
        only({
          superAdmin: true,
          editor: true,
          outsider: true,
          reviewer: true,
          outsideReviewer: true,
          engineer: true,
        }),
      )
    })

    /** A screened proposal from the editor, then `actor` tries to approve it. */
    const decide = (level: 'L3' | 'L4') =>
      row(async (actor) => {
        const proposal = await payload.create({
          collection: 'node-proposals',
          data: {
            kind: 'create',
            nameAr: `مقترح ${tag} ${++nameSeq}`,
            nameEn: `Proposal ${tag} ${nameSeq}`,
            level,
            definition: 'تعريف',
            scope: 'نطاق',
            proposedCode: nextCode(),
            parent: level === 'L3' ? fieldA.id : disciplineA.id,
            parentRelationType: 'genusSpecies',
            sources: [{ citation: 'مصدر' }],
            justification: 'مسوّغ',
            expectedMaterial: 'مقالات',
          } as RequiredDataFromCollectionSlug<'node-proposals'>,
          depth: 0,
          ...as('editor'),
        })
        await payload.update({
          collection: 'node-proposals',
          id: proposal.id,
          data: { status: 'screened' },
          depth: 0,
          ...as('superAdmin'),
        })
        const decided = await payload.update({
          collection: 'node-proposals',
          id: proposal.id,
          data: { status: 'approved', rationale: 'مسوّغ القرار' },
          depth: 0,
          ...as(actor),
        })
        return decided.status === 'approved'
      })

    it('decide a minor proposal: Super Admin and the knowledge engineer', async () => {
      expect(await decide('L4')).toEqual(only({ superAdmin: true, engineer: true }))
    })

    it('decide a major proposal: Super Admin only', async () => {
      expect(await decide('L3')).toEqual(only({ superAdmin: true }))
    })
  })

  // The feedback inbox (Super Admin all; editors their scope, complaints aside, and what is
  // assigned to them) is covered in feedback.int.spec.ts and feedback-inbox.int.spec.ts.

  it('site pages, team and policy: Super Admin only', async () => {
    const before = await payload.findGlobal({ slug: 'home', depth: 0, overrideAccess: true })
    try {
      const pages = await row(async (actor) => {
        await payload.updateGlobal({
          slug: 'home',
          data: { heroText: `${tag} ${actor}` },
          ...as(actor),
        })
        const after = await payload.findGlobal({ slug: 'home', overrideAccess: true })
        return after.heroText === `${tag} ${actor}`
      })
      expect(pages).toEqual(only({ superAdmin: true }))
    } finally {
      await payload.updateGlobal({
        slug: 'home',
        data: { heroText: before.heroText ?? null },
        overrideAccess: true,
      })
    }

    const team = await row(async (actor) => {
      const member = await payload.create({
        collection: 'team-members',
        data: { name: `عضو ${tag} ${actor}`, group: 'editorial' },
        ...as(actor),
      })
      return Boolean(member.id)
    })
    expect(team).toEqual(only({ superAdmin: true }))

    const policy = await row(async (actor) => {
      await payload.updateGlobal({
        slug: 'editorial-policy',
        data: { changeSummary: `${tag} ${actor}` },
        draft: true,
        ...as(actor),
      })
      return true
    })
    expect(policy).toEqual(only({ superAdmin: true }))
  })
})
