import type { Access, PayloadRequest, Where } from 'payload'

import { activeUser, isSuperAdmin } from '@/access/roles'
import { scopeForRequest, scopeWhere } from '@/access/scope'
import { verifiedStaff } from '@/access/tree'
import { AUDIT_SLUG } from '@/audit/AuditLog'
import { hasText } from '@/components/body/render'
import { PUBLIC_DOSSIER_STATUSES } from '@/dossiers/rules'
import { authorUsers, independentReviews } from '@/editorial/authorship'
import { loadStandards } from '@/editorial/load'
import { meetsReviewGate, POST_PUBLICATION, type Stage } from '@/editorial/review'
import { onSiteIds, PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { loadPoliciesHub } from '@/lib/policyPages'
import { QUALITY_SAMPLES_SLUG } from '@/editorial/drawSample'
import { isChecked } from '@/editorial/sampleChecks'
import { isArticleLevel, REVIEW_LOOKAHEAD_DAYS } from '@/editorial/standards'
import { LINK_CHECKS_SLUG } from '@/links/check'
import type { SourceTier } from '@/lib/csl'
import type { Article, AuditLog, Feedback, RevisionRequest, User } from '@/payload-types'
import { arabicEquivalents } from '@/terminology/load'
import { PUBLIC_CONCEPT_STATUSES, termSourcesOf } from '@/terminology/rules'

import { type LiveRow, productionOf, qualityOf, signedKey } from './indicators'
import { dossiersOf, type LaunchResult, launchResults } from './launch'
import { type Today, todayOf } from './today'

/*
 * What the admin dashboard's widgets show (P2-13). Every query runs with the viewer's own
 * access (`overrideAccess: false`), so a widget never shows more than the collection would:
 * before 2FA a session sees published articles only, and only a Super Admin reads the audit
 * log. Editors' and reviewers' lists keep to their scope in the tree.
 */

export const LIST_LIMIT = 8

const DAY = 24 * 60 * 60 * 1000

const LIVE: Where = PUBLIC_ARTICLES

type ArticleRow = Pick<Article, 'id' | 'code' | 'titleAr' | 'updatedAt'>
const ARTICLE_ROW = { code: true, titleAr: true, updatedAt: true } as const

export type Person = { id: number; name: string }

const personOf = (value: number | User | null | undefined): Person | null =>
  value && typeof value === 'object'
    ? { id: value.id, name: value.name || value.email || '' }
    : null

/**
 * The tree filter for the viewer's lists: none for a Super Admin or an editor with the whole
 * tree, their subtrees otherwise, and `false` (nothing to list) for an empty scope.
 */
async function scopeFilter(req: PayloadRequest, field: string): Promise<Where | null | false> {
  if (isSuperAdmin(req.user)) return null
  const scope = await scopeForRequest(req)
  return scope.all ? null : scopeWhere(scope.roots, field)
}

/**
 * The viewer, once their session has passed 2FA. The staff lists filter on staff-only
 * fields, which a session before 2FA may not query; before it they show nothing.
 */
async function verifiedViewer(req: PayloadRequest) {
  const user = activeUser(req.user)
  return user && (await verifiedStaff({ req } as Parameters<Access>[0])) ? user : null
}

const and = (...parts: (Where | null)[]): Where => ({
  and: parts.filter((p): p is Where => p != null),
})

/* ---------------------------------------------------------------- my queue */

export type Queue = {
  drafts: ArticleRow[]
  totalDrafts: number
  /** Reviewers: their requests sent back for changes. */
  sentBack: { id: number; article: ArticleRow | null; decidedAt: string | null }[]
  totalSentBack: number
}

/** The viewer's unpublished work: drafts they saved last, and (reviewers) requests sent back. */
export async function myQueue(req: PayloadRequest): Promise<Queue | null> {
  const user = await verifiedViewer(req)
  if (!user) return null
  const drafts = await req.payload.find({
    collection: 'articles',
    draft: true,
    where: and(
      { _status: { equals: 'draft' } },
      { lastEditedBy: { equals: user.id } },
      { archived: { not_equals: true } },
    ),
    sort: '-updatedAt',
    limit: LIST_LIMIT,
    depth: 0,
    select: ARTICLE_ROW,
    overrideAccess: false,
    req,
  })

  let sentBack: Queue['sentBack'] = []
  let totalSentBack = 0
  if (user.role === 'reviewer') {
    const requests = await req.payload.find({
      collection: 'revision-requests',
      where: and({ status: { equals: 'changesRequested' } }, { submitter: { equals: user.id } }),
      sort: '-decidedAt',
      limit: LIST_LIMIT,
      depth: 1,
      populate: { articles: ARTICLE_ROW },
      select: { article: true, decidedAt: true },
      overrideAccess: false,
      req,
    })
    totalSentBack = requests.totalDocs
    sentBack = requests.docs.map((r) => ({
      id: r.id,
      article: typeof r.article === 'object' ? (r.article as ArticleRow) : null,
      decidedAt: r.decidedAt ?? null,
    }))
  }
  return {
    drafts: drafts.docs as ArticleRow[],
    totalDrafts: drafts.totalDocs,
    sentBack,
    totalSentBack,
  }
}

/* ------------------------------------------------------- pending revisions */

export type PendingRevisions = {
  /** Whose requests these are: awaiting the viewer, everyone's, or the viewer's own. */
  view: 'assigned' | 'all' | 'mine'
  total: number
  items: {
    id: number
    article: ArticleRow | null
    submitter: Person | null
    editor: Person | null
    submittedAt: string | null
  }[]
}

/**
 * Revision requests awaiting a decision, oldest first: those assigned to an editor, all of
 * them for a Super Admin, and a reviewer's own.
 */
export async function pendingRevisions(req: PayloadRequest): Promise<PendingRevisions | null> {
  const user = await verifiedViewer(req)
  if (!user) return null
  const view: PendingRevisions['view'] =
    user.role === 'superAdmin' ? 'all' : user.role === 'editor' ? 'assigned' : 'mine'
  const whose: Where | null =
    view === 'assigned'
      ? { assignedEditor: { equals: user.id } }
      : view === 'mine'
        ? { submitter: { equals: user.id } }
        : null
  const { docs, totalDocs } = await req.payload.find({
    collection: 'revision-requests',
    where: and({ status: { equals: 'pending' } }, whose),
    sort: 'submittedAt',
    limit: LIST_LIMIT,
    depth: 1,
    populate: { articles: ARTICLE_ROW, users: { name: true, email: true } },
    select: { article: true, submitter: true, assignedEditor: true, submittedAt: true },
    overrideAccess: false,
    req,
  })
  return {
    view,
    total: totalDocs,
    items: (docs as RevisionRequest[]).map((r) => ({
      id: r.id,
      article: typeof r.article === 'object' ? (r.article as ArticleRow) : null,
      submitter: personOf(r.submitter),
      editor: personOf(r.assignedEditor),
      submittedAt: r.submittedAt ?? null,
    })),
  }
}

/* ---------------------------------------------------------- open feedback */

export type OpenFeedback = {
  total: number
  items: {
    id: number
    kind: Feedback['kind']
    status: Feedback['status']
    article: string | null
    assignee: Person | null
    receivedAt: string
  }[]
}

/**
 * Readers' messages not yet closed (P4-02), oldest first, as the viewer may read them: the
 * Super Admin all, an editor their scope's suggestions and error reports and what is assigned
 * to them. Reviewers have no inbox. `waiting`: without what an editor's colleague already has.
 */
export async function openFeedback(
  req: PayloadRequest,
  { waiting = false } = {},
): Promise<OpenFeedback | null> {
  const user = await verifiedViewer(req)
  if (!user || user.role === 'reviewer') return null
  const { docs, totalDocs } = await req.payload.find({
    collection: 'feedback',
    where: and(
      { status: { not_equals: 'closed' } },
      waiting && user.role === 'editor'
        ? { or: [{ assignee: { equals: user.id } }, { assignee: { exists: false } }] }
        : null,
    ),
    sort: 'receivedAt',
    limit: LIST_LIMIT,
    depth: 1,
    populate: { articles: { titleAr: true }, users: { name: true, email: true } },
    select: {
      kind: true,
      status: true,
      article: true,
      articleCode: true,
      assignee: true,
      receivedAt: true,
    },
    overrideAccess: false,
    req,
  })
  return {
    total: totalDocs,
    items: (docs as Feedback[]).map((f) => ({
      id: f.id,
      kind: f.kind,
      status: f.status,
      article: (typeof f.article === 'object' && f.article?.titleAr) || f.articleCode,
      assignee: personOf(f.assignee),
      receivedAt: f.receivedAt,
    })),
  }
}

/* ------------------------------------------------------------ review due */

export type ReviewDue = {
  overdue: number
  dueSoon: number
  /** Published articles with no review date at all. */
  undated: number
  items: (ArticleRow & { reviewDueAt: string; late: boolean })[]
}

/**
 * Published articles whose periodic review is past due or falls within the coming
 * REVIEW_LOOKAHEAD_DAYS, soonest first, within the viewer's scope.
 */
export async function reviewDue(req: PayloadRequest, now = new Date()): Promise<ReviewDue | null> {
  if (!activeUser(req.user)) return null
  const scope = await scopeFilter(req, 'primaryNode.path')
  if (scope === false) return { overdue: 0, dueSoon: 0, undated: 0, items: [] }

  const today = now.toISOString()
  const horizon = new Date(now.getTime() + REVIEW_LOOKAHEAD_DAYS * DAY).toISOString()
  const count = (where: Where) =>
    req.payload
      .count({ collection: 'articles', where: and(LIVE, scope, where), overrideAccess: false, req })
      .then((r) => r.totalDocs)

  const [overdue, dueSoon, undated, list] = await Promise.all([
    count({ reviewDueAt: { less_than: today } }),
    count(
      and({ reviewDueAt: { greater_than_equal: today } }, { reviewDueAt: { less_than: horizon } }),
    ),
    count({ reviewDueAt: { exists: false } }),
    req.payload.find({
      collection: 'articles',
      where: and(LIVE, scope, { reviewDueAt: { less_than: horizon } }),
      sort: 'reviewDueAt',
      limit: LIST_LIMIT,
      depth: 0,
      select: { ...ARTICLE_ROW, reviewDueAt: true },
      overrideAccess: false,
      req,
    }),
  ])
  return {
    overdue,
    dueSoon,
    undated,
    items: (list.docs as (ArticleRow & { reviewDueAt: string })[]).map((a) => ({
      ...a,
      late: a.reviewDueAt < today,
    })),
  }
}

/* --------------------------------------------- links and the quarterly sample */

export type AuditState = {
  links: { broken: number; unverified: number; ok: number }
  /** The broken links, longest broken first. */
  items: { id: number; url: string; copyFound: boolean }[]
  /** The quarterly report still open, and how far it has got. */
  sample: { id: number; period: string; done: number; of: number } | null
}

/** What the periodic checks found (P5-07a), for editors and the Super Admin. */
export async function auditState(req: PayloadRequest): Promise<AuditState | null> {
  const user = await verifiedViewer(req)
  if (!user || user.role === 'reviewer') return null
  const count = (status: string) =>
    req.payload
      .count({
        collection: LINK_CHECKS_SLUG,
        where: { status: { equals: status } },
        overrideAccess: false,
        req,
      })
      .then((r) => r.totalDocs)
  const [broken, unverified, ok, list, samples] = await Promise.all([
    count('broken'),
    count('unverified'),
    count('ok'),
    req.payload.find({
      collection: LINK_CHECKS_SLUG,
      where: { status: { equals: 'broken' } },
      sort: 'failingSince',
      limit: LIST_LIMIT,
      depth: 0,
      select: { url: true, archiveUrl: true, useArchive: true },
      overrideAccess: false,
      req,
    }),
    req.payload.find({
      collection: QUALITY_SAMPLES_SLUG,
      where: { status: { equals: 'open' } },
      sort: 'period',
      limit: 1,
      depth: 0,
      overrideAccess: false,
      req,
    }),
  ])
  const sample = samples.docs[0]
  const rows = sample ? [...(sample.articles ?? []), ...(sample.terms ?? [])] : []
  return {
    links: { broken, unverified, ok },
    items: list.docs.map((d) => ({
      id: d.id,
      url: d.url,
      copyFound: Boolean(d.archiveUrl && !d.useArchive),
    })),
    sample: sample
      ? {
          id: sample.id,
          period: sample.period ?? '',
          done: rows.filter(isChecked).length,
          of: rows.length,
        }
      : null,
  }
}

/* --------------------------------------------- what waits today, and the latest articles */

/** What waits on the viewer, from every queue of theirs (./today.ts). */
export async function today(req: PayloadRequest): Promise<Today | null> {
  const user = await verifiedViewer(req)
  if (!user) return null
  const [queue, pending, feedback, review] = await Promise.all([
    myQueue(req),
    pendingRevisions(req),
    openFeedback(req, { waiting: true }),
    reviewDue(req),
  ])
  return todayOf({ viewer: user.id, queue, pending, feedback, review })
}

export type LatestArticle = ArticleRow & { stage: Stage; edited: boolean; offSite: boolean }

/** The articles saved last in the viewer's scope, each with its stage. */
export async function latestArticles(req: PayloadRequest): Promise<LatestArticle[] | null> {
  if (!(await verifiedViewer(req))) return null
  const scope = await scopeFilter(req, 'latestNode.path')
  if (scope === false) return []
  const { docs } = await req.payload.find({
    collection: 'articles',
    draft: true,
    where: and({ archived: { not_equals: true } }, scope),
    sort: '-updatedAt',
    limit: LIST_LIMIT,
    depth: 0,
    select: { ...ARTICLE_ROW, _status: true, stage: true },
    overrideAccess: false,
    req,
  })
  // Unpublishing leaves the stage as it was: whether readers still see an article with a draft
  // over it is its live row's to say.
  const drafted = (a: (typeof docs)[number]) =>
    POST_PUBLICATION.includes(a.stage ?? 'draft') && a._status === 'draft'
  const onSite = await onSiteIds(
    req.payload,
    docs.filter(drafted).map((a) => a.id),
  )
  return docs.map((a) => {
    const stage = a.stage ?? 'draft'
    return {
      id: a.id,
      code: a.code,
      titleAr: a.titleAr,
      updatedAt: a.updatedAt,
      stage,
      edited: drafted(a) && onSite.has(a.id),
      offSite: drafted(a) && !onSite.has(a.id),
    }
  })
}

/* --------------------------------------------------------- recent activity */

export type Activity =
  | {
      kind: 'audit'
      items: Pick<AuditLog, 'id' | 'action' | 'summary' | 'actorEmail' | 'createdAt'>[]
    }
  | {
      kind: 'articles'
      items: (ArticleRow & { status: 'draft' | 'published'; editor: Person | null })[]
    }

/** Audit actions the activity list leaves out: sign-ins and sign-outs would drown the rest. */
const QUIET = ['login', 'logout']

/**
 * A Super Admin sees the latest audit entries (sign-ins aside). Everyone else, who cannot
 * read the audit log, sees the latest saved articles in their scope.
 */
export async function recentActivity(req: PayloadRequest): Promise<Activity | null> {
  if (!(await verifiedViewer(req))) return null
  if (isSuperAdmin(req.user)) {
    const { docs } = await req.payload.find({
      collection: AUDIT_SLUG,
      where: { action: { not_in: QUIET } },
      sort: '-createdAt',
      limit: LIST_LIMIT,
      depth: 0,
      select: { action: true, summary: true, actorEmail: true, createdAt: true },
      overrideAccess: false,
      req,
    })
    return { kind: 'audit', items: docs as Extract<Activity, { kind: 'audit' }>['items'] }
  }

  const scope = await scopeFilter(req, 'latestNode.path')
  if (scope === false) return { kind: 'articles', items: [] }
  const { docs } = await req.payload.find({
    collection: 'articles',
    draft: true,
    where: and({ archived: { not_equals: true } }, scope),
    sort: '-updatedAt',
    limit: LIST_LIMIT,
    depth: 1,
    populate: { users: { name: true, email: true } },
    select: { ...ARTICLE_ROW, _status: true, lastEditedBy: true },
    overrideAccess: false,
    req,
  })
  return {
    kind: 'articles',
    items: docs.map((a) => ({
      id: a.id,
      code: a.code,
      titleAr: a.titleAr,
      updatedAt: a.updatedAt,
      status: a._status === 'published' ? 'published' : 'draft',
      editor: personOf(a.lastEditedBy as User | number | null | undefined),
    })),
  }
}

/* ------------------------------------------------- production and quality */

/** Every live article's level, reference list and publication date: the whole encyclopedia. */
async function liveArticles(req: PayloadRequest): Promise<LiveRow[]> {
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: LIVE,
    pagination: false,
    depth: 0,
    select: {
      level: true,
      references: true,
      publishedAt: true,
      versionNumber: true,
      relations: true,
    },
    overrideAccess: false,
    req,
  })
  return docs as LiveRow[]
}

export async function production(req: PayloadRequest, now = new Date()) {
  if (!activeUser(req.user)) return null
  const [rows, standards] = await Promise.all([liveArticles(req), loadStandards(req.payload, req)])
  return productionOf(rows, standards, now)
}

/** The source tier of every reference the live articles cite. */
async function tiersOf(req: PayloadRequest, rows: LiveRow[]) {
  const ids = [
    ...new Set(
      rows.flatMap((r) =>
        (r.references ?? []).map((ref) => (typeof ref === 'object' ? ref.id : ref)),
      ),
    ),
  ]
  if (!ids.length) return new Map<number, SourceTier | null>()
  const { docs } = await req.payload.find({
    collection: 'references',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    select: { tier: true },
    overrideAccess: false,
    req,
  })
  return new Map(docs.map((d) => [d.id, (d.tier ?? null) as SourceTier | null]))
}

/**
 * The live article versions whose quality checklist was signed (P2-21). The records are
 * staff-only past 2FA: anyone else counts none rather than breaking the dashboard.
 */
async function signedOf(req: PayloadRequest, rows: LiveRow[]) {
  if (!rows.length || !(await verifiedStaff({ req }))) return new Set<string>()
  const { docs } = await req.payload.find({
    collection: 'article-checklists',
    where: { article: { in: rows.map((r) => r.id) } },
    pagination: false,
    depth: 0,
    select: { article: true, version: true },
    overrideAccess: false,
    req,
  })
  return new Set(
    docs.map((d) => signedKey(typeof d.article === 'object' ? d.article.id : d.article, d.version)),
  )
}

/** The terms of published concepts and their sources (P2-26). */
async function termsOf(req: PayloadRequest) {
  const { docs } = await req.payload.find({
    collection: 'terms',
    where: { 'concept.status': { in: [...PUBLIC_CONCEPT_STATUSES] } },
    pagination: false,
    depth: 0,
    select: { sources: true },
    overrideAccess: false,
    req,
  })
  return termSourcesOf(docs)
}

export async function quality(req: PayloadRequest) {
  if (!activeUser(req.user)) return null
  const [rows, standards] = await Promise.all([liveArticles(req), loadStandards(req.payload, req)])
  const levelD = rows.filter((r) => r.level === 'D').map((r) => r.id)
  const [tiers, signed, equivalents, terms] = await Promise.all([
    tiersOf(req, rows),
    signedOf(req, rows),
    arabicEquivalents(req, levelD),
    termsOf(req),
  ])
  return qualityOf(rows, standards, tiers, signed, equivalents, terms)
}

/* ------------------------------------------------------------ launch gate */

export type LaunchState = { results: LaunchResult[]; excepted: number }

/**
 * Whether the published content meets the launch conditions (P6-07; Doc 2 §15), for the
 * Super Admin. The articles' reviews are read past field access: they are hidden from an
 * account credited on the article, the Super Admin's included, and would count as missing.
 * Only totals leave this function.
 */
export async function launchState(req: PayloadRequest): Promise<LaunchState | null> {
  if (!isSuperAdmin((await verifiedViewer(req)) as PayloadRequest['user'])) return null
  const [live, hub, about, figures] = await Promise.all([
    req.payload.find({
      collection: 'articles',
      where: LIVE,
      pagination: false,
      depth: 0,
      select: {
        level: true,
        authors: true,
        reviews: true,
        reviewException: true,
        primaryDossier: true,
      },
      overrideAccess: true,
      req,
    }),
    loadPoliciesHub(req.payload),
    req.payload.findGlobal({ slug: 'about', depth: 0, overrideAccess: false }),
    quality(req),
  ])
  if (!figures) return null

  let reviewed = 0
  let excepted = 0
  for (const a of live.docs as Article[]) {
    const reviews = independentReviews(a.reviews ?? [], await authorUsers(req, a.authors))
    if (isArticleLevel(a.level) && meetsReviewGate(a.level, reviews)) reviewed++
    else if (a.reviewException?.granted) excepted++
  }

  const ids = dossiersOf(live.docs as Article[])
  const dossiers = ids.length
    ? (
        await req.payload.count({
          collection: 'dossiers',
          where: and({ id: { in: ids } }, { status: { in: [...PUBLIC_DOSSIER_STATUSES] } }),
          overrideAccess: false,
          req,
        })
      ).totalDocs
    : 0
  const published = new Set(hub.documents.map((d) => d.slug))

  return {
    excepted,
    results: launchResults({
      articles: live.docs.length,
      reviewed,
      excepted,
      checklist: figures.checklist,
      terms: figures.terms,
      dossiers,
      framework: published.has('theoretical-framework'),
      policy: published.has('editorial-policy'),
      about: Boolean(about.intro?.trim()) || hasText(about.body),
    }),
  }
}
