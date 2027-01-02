import {
  createLocalReq,
  getPayload,
  type Payload,
  type RequiredDataFromCollectionSlug,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  latestArticles,
  launchState,
  myQueue,
  pendingRevisions,
  production,
  recentActivity,
  reviewDue,
  today,
} from '@/dashboard/data'
import config from '@/payload.config'
import type { Article, ClassificationNode, User } from '@/payload-types'

import { cleanupTree, codeMaker } from '../helpers/tree'
import { publishable, type Publishable } from '../helpers/checklist'
import { REVIEWED_ALL, REVIEWED_D } from '../helpers/reviews'

/*
 * The admin dashboard's widgets (P2-13): each list holds what the viewer may see, in their
 * scope. Against the real database, which other suites share, so the checks look for this
 * suite's own records rather than exact totals.
 */

const PASSWORD = 'int-Local-Only-Pass-1!'
const tag = `dashboard-${Date.now()}`
const email = (name: string) => `${tag}-${name}@example.test`
const { next: nextCode, issued } = codeMaker()

let payload: Payload
let ready: Publishable
let superAdmin: User
let editor: User
let outsider: User
let reviewer: User
let field: ClassificationNode

const verified = (user: User) => ({ ...user, _strategy: 'totp' }) as User
const as = (user: User) => ({ user: verified(user), overrideAccess: false as const })
const reqAs = (user: User, twoFactor = true) =>
  createLocalReq({ user: twoFactor ? verified(user) : user }, payload)

const ids = (rows: { id: number }[]) => rows.map((r) => r.id)
const DAY = 24 * 60 * 60 * 1000

let seq = 0
const liveArticle = (data: Partial<Article> = {}) =>
  payload.create({
    collection: 'articles',
    data: {
      titleAr: `مقالة ${tag} ${++seq}`,
      primaryNode: field.id,
      ...ready,
      summary: 'الأصل',
      _status: 'published',
      ...data,
    } as Article,
    ...as(editor),
  })

describe('Dashboard widgets', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    ready = await publishable(payload)
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const node = (level: 'L1' | 'L2', name: string, parent?: number) =>
      payload.create({
        collection: 'classification-nodes',
        data: {
          code: nextCode(),
          nameAr: `${name} ${tag}`,
          nameEn: `${name} ${tag}`,
          level,
          status: 'approved',
          ...(parent ? { parent, parentRelationType: 'genusSpecies' } : {}),
        } as RequiredDataFromCollectionSlug<'classification-nodes'>,
        overrideAccess: true,
      })
    const domain = await node('L1', 'مجال')
    const elsewhere = await node('L1', 'مجال آخر')
    field = await node('L2', 'حقل', domain.id)

    const seed = (n: string, data: Partial<User>) =>
      payload.create({
        collection: 'users',
        data: { email: email(n), password: PASSWORD, role: 'reviewer', ...data },
        overrideAccess: true,
      })
    superAdmin = await seed('admin', { role: 'superAdmin', name: 'المدير' })
    editor = await seed('editor', { role: 'editor', scopeNodes: [domain.id], name: 'المحرر' })
    outsider = await seed('outsider', { role: 'editor', scopeNodes: [elsewhere.id] })
    reviewer = await seed('reviewer', { supervisor: editor.id, name: 'المراجع' })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'articles',
      where: { titleAr: { like: tag } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      where: { email: { like: tag } },
      overrideAccess: true,
    })
    await cleanupTree(payload, { tag, codes: issued })
    vi.restoreAllMocks()
  })

  it('queue and pending requests follow a reviewer’s draft to their editor and back', async () => {
    const article = await liveArticle()
    await payload.update({
      collection: 'articles',
      id: article.id,
      data: { summary: 'تعديل المراجع' },
      draft: true,
      ...as(reviewer),
    })

    const reviewerQueue = (await myQueue(await reqAs(reviewer)))!
    expect(ids(reviewerQueue.drafts)).toContain(article.id)
    expect(ids((await myQueue(await reqAs(editor)))!.drafts)).not.toContain(article.id)

    const request = await payload.create({
      collection: 'revision-requests',
      data: { article: article.id } as RequiredDataFromCollectionSlug<'revision-requests'>,
      ...as(reviewer),
    })
    const pendingFor = async (user: User) => (await pendingRevisions(await reqAs(user)))!

    const assigned = await pendingFor(editor)
    expect(assigned.view).toBe('assigned')
    const item = assigned.items.find((r) => r.id === request.id)
    expect(item).toMatchObject({
      article: { id: article.id, titleAr: article.titleAr },
      submitter: { id: reviewer.id, name: 'المراجع' },
    })
    expect(ids((await pendingFor(outsider)).items)).not.toContain(request.id)
    expect(await pendingFor(superAdmin)).toMatchObject({ view: 'all' })
    expect(ids((await pendingFor(superAdmin)).items)).toContain(request.id)
    // The top of the dashboard: it waits on the editor, not on whoever sent it.
    const waits = async (user: User) =>
      (await today(await reqAs(user)))!.items.filter((i) => i.kind !== 'overdue').map((i) => i.id)
    expect(await waits(editor)).toContain(request.id)
    expect(await waits(outsider)).not.toContain(request.id)
    expect(await waits(reviewer)).not.toContain(request.id)
    const mine = await pendingFor(reviewer)
    expect(mine.view).toBe('mine')
    // Reviewers cannot read other accounts: the widget names no one for them.
    expect(ids(mine.items)).toContain(request.id)

    await payload.update({
      collection: 'revision-requests',
      id: request.id,
      data: { status: 'changesRequested', comments: [{ body: 'أضف مرجعًا' }] },
      ...as(editor),
    })
    expect(ids((await pendingFor(editor)).items)).not.toContain(request.id)
    expect((await today(await reqAs(reviewer)))!.items[0]).toMatchObject({
      kind: 'sentBack',
      id: request.id,
    })
    const sentBack = (await myQueue(await reqAs(reviewer)))!.sentBack
    expect(sentBack.find((r) => r.id === request.id)?.article?.id).toBe(article.id)
  })

  it('review due lists live articles past or near their date, in the viewer’s scope', async () => {
    const now = new Date()
    const late = await liveArticle({ reviewDueAt: new Date(now.getTime() - DAY).toISOString() })
    const soon = await liveArticle({ reviewDueAt: new Date(now.getTime() + 5 * DAY).toISOString() })
    const later = await liveArticle({
      reviewDueAt: new Date(now.getTime() + 90 * DAY).toISOString(),
    })
    // Level D is reviewed on a trigger: published without a date.
    await liveArticle({ level: 'D', reviews: REVIEWED_D })

    const due = (await reviewDue(await reqAs(editor), now))!
    expect(due.items.find((a) => a.id === late.id)?.late).toBe(true)
    expect(due.items.find((a) => a.id === soon.id)?.late).toBe(false)
    expect(ids(due.items)).not.toContain(later.id)
    expect(due.overdue).toBeGreaterThanOrEqual(1)
    expect(due.dueSoon).toBeGreaterThanOrEqual(1)
    expect(due.undated).toBeGreaterThanOrEqual(1)

    const theirs = (await reviewDue(await reqAs(outsider), now))!
    expect(ids(theirs.items)).not.toContain(late.id)
    expect(ids((await reviewDue(await reqAs(superAdmin), now))!.items)).toContain(late.id)
  })

  it('recent activity: the audit log for a Super Admin, articles for the rest', async () => {
    const article = await liveArticle()
    expect((await recentActivity(await reqAs(superAdmin)))!.kind).toBe('audit')
    // Before 2FA the staff lists show nothing (they filter on staff-only fields).
    expect(await recentActivity(await reqAs(superAdmin, false))).toBeNull()
    expect(await myQueue(await reqAs(editor, false))).toBeNull()
    expect(await pendingRevisions(await reqAs(editor, false))).toBeNull()

    const activity = (await recentActivity(await reqAs(editor)))!
    expect(activity.kind).toBe('articles')
    const row = activity.items.find((a) => a.id === article.id)
    expect(row).toMatchObject({ status: 'published', editor: { id: editor.id } })
    const outside = (await recentActivity(await reqAs(outsider)))!
    expect(ids(outside.items)).not.toContain(article.id)
  })

  it('latest articles: each with its stage, in the viewer’s scope, nothing before 2FA', async () => {
    const article = await liveArticle()
    const row = async (user: User) =>
      (await latestArticles(await reqAs(user)))!.find((a) => a.id === article.id)
    expect(await row(editor)).toMatchObject({ stage: 'published', edited: false })
    await payload.update({
      collection: 'articles',
      id: article.id,
      data: { summary: 'تعديل لم يُنشر' },
      draft: true,
      ...as(editor),
    })
    expect(await row(editor)).toMatchObject({ stage: 'published', edited: true, offSite: false })
    await payload.update({
      collection: 'articles',
      id: article.id,
      data: { _status: 'draft' },
      ...as(editor),
    })
    expect(await row(editor)).toMatchObject({ edited: false, offSite: true })
    expect(await row(outsider)).toBeUndefined()
    expect(await latestArticles(await reqAs(editor, false))).toBeNull()
    expect(await today(await reqAs(editor, false))).toBeNull()
  })

  it('production counts live articles by level, archived ones left out', async () => {
    const before = (await production(await reqAs(editor)))!
    await liveArticle({ level: 'A', reviews: REVIEWED_ALL })
    const archived = await liveArticle({ level: 'B', reviews: REVIEWED_ALL })
    await payload.update({
      collection: 'articles',
      id: archived.id,
      data: { archived: true },
      ...as(editor),
    })
    const after = (await production(await reqAs(editor)))!
    expect(after.units - before.units).toBe(5)
    expect(after.items - before.items).toBe(1)
  })

  it('launch gate: the Super Admin alone, counting a published exception as labelled', async () => {
    expect(await launchState(await reqAs(editor))).toBeNull()
    expect(await launchState(await reqAs(reviewer))).toBeNull()
    expect(await launchState(await reqAs(superAdmin, false))).toBeNull()

    const read = async () => {
      const state = (await launchState(await reqAs(superAdmin)))!
      return { excepted: state.excepted, by: new Map(state.results.map((r) => [r.item, r])) }
    }
    const before = await read()
    await liveArticle()
    await payload.create({
      collection: 'articles',
      data: {
        titleAr: `مقالة ${tag} باستثناء`,
        primaryNode: field.id,
        ...ready,
        reviews: [],
        reviewException: { granted: true, reason: 'سبب للاختبار' },
        _status: 'published',
      } as unknown as Article,
      ...as(superAdmin),
    })
    const after = await read()
    expect(after.excepted - before.excepted).toBe(1)
    for (const item of ['reviews', 'checklists'] as const) {
      const [was, is] = [before.by.get(item)!.count!, after.by.get(item)!.count!]
      expect([is.met - was.met, is.of - was.of]).toEqual([2, 2])
    }
    expect(after.by.get('articles')!.ok).toBe(true)
    expect(after.by.get('dossier')!.ok).toBe(true)
  })

  it('shows nothing to a session without an account', async () => {
    const req = await createLocalReq({}, payload)
    expect(await myQueue(req)).toBeNull()
    expect(await pendingRevisions(req)).toBeNull()
    expect(await production(req)).toBeNull()
    expect(await launchState(req)).toBeNull()
    expect(await today(req)).toBeNull()
    expect(await latestArticles(req)).toBeNull()
  })
})
