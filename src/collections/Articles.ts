import { sql } from '@payloadcms/db-postgres'
import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionAfterOperationHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'
import { Forbidden, ValidationError } from 'payload'

import { can, type MatrixUser } from '@/access/matrix'
import { AUTO_REDIRECT } from '@/collections/Redirects'
import { APPROVING, OPEN_STATUSES } from '@/collections/RevisionRequests'
import { DRAFT_RESTORE, publishes, RESTORING, STATE_ONLY } from '@/hooks/publishing'
import { DISCARDING, draftUnchanged, REVIEWED_VERSION } from '@/revisions/shared'
import { activeUser, isSuperAdmin, relationId } from '@/access/roles'
import { scopeForRequest, scopeWhere } from '@/access/scope'
import { verifiedOrServer, verifiedStaff } from '@/access/tree'
import { checkInfobox } from '@/hooks/articleInfobox'
import { PRODUCTION_STATUSES, PUBLIC_DOSSIER_STATUSES } from '@/dossiers/rules'
import { ar } from '@/i18n/ar'
import { previewPath } from '@/lib/previewPath'
import { citedReferenceIds } from '@/lexical/citations'
import { bodyMediaIds } from '@/lexical/bodyMedia'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { nextArticleCode } from '@/lib/articleCode'
import { newLinksMeet } from '@/lib/newLinks'
import { publicPaths } from '@/lib/publicPaths'
import { loadStandards } from '@/editorial/load'
import {
  meetsReviewGate,
  POST_PUBLICATION,
  PRE_PUBLICATION,
  REVIEW_KINDS,
  REVIEW_LEVELS,
  reviewLevelOf,
  type Stage,
  STAGES,
} from '@/editorial/review'
import { ARTICLE_LEVELS, isArticleLevel, reviewDueFrom } from '@/editorial/standards'
import { CHANGE_KINDS, type ChangeKind, CORRECTION_KINDS, nextVersion } from '@/editorial/versions'
import { toSlug, uniqueSlug } from '@/lib/slug'
import { execute } from '@/lib/sql'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { isWithdrawn } from '@/collections/Withdrawals'
import { CHECKLISTS_SLUG } from '@/collections/ArticleChecklists'
import { DECISIONS_SLUG, logDecision } from '@/collections/EditorialDecisions'
import { exceptionEntry, exceptionState } from '@/editorial/decisions'
import {
  ATTESTED_ITEMS,
  CHECKLIST_ITEMS,
  type ChecklistItem,
  methodOf,
  missingItems,
  unattested,
} from '@/editorial/checklist'
import { checkArticle } from '@/editorial/loadChecklist'
import { articleStates, publishedRows } from '@/editorial/loadRelations'
import { closesCircle, conflicts, duplicates, ownRows, RELATION_TYPES } from '@/editorial/relations'
import { authoredArticles, authorUsers, independentReviews } from '@/editorial/authorship'
import { AI_USES, COI_ANSWERS, creditedReviewers } from '@/editorial/credits'
import { checklistEndpoint } from '@/endpoints/articleChecklist'
import { hasImportMarks } from '@/import/marks'
import type { Article, ClassificationNode, User } from '@/payload-types'
import { LINK_TYPES } from '@/tree/rules'
import { syncArticle, unsyncArticle } from '@/search/sync'

/*
 * Articles (docs/PLAN.md §2, §5, §7): the encyclopedia's entries. Each has a stable code
 * (`MAA-000123`, never reused), an Arabic slug for `/مقالة/[slug]`, exactly one primary
 * placement in the classification tree and any number of typed knowledge links to other
 * nodes. Drafts, autosave, version history and scheduled publishing come from Payload's
 * versions; readers only ever see published, unarchived articles.
 *
 * Access (docs/PLAN.md §8, `can` in src/access/matrix.ts):
 * - Super Admin: everything, including hard delete (codes stay reserved even then).
 * - Editors: create, edit and publish (or unpublish) articles placed in their subtrees;
 *   archive and feature them. Deleting is archiving: editors never hard delete.
 * - Reviewers: create and edit drafts of articles in their supervising editor's scope,
 *   never publish, unpublish, archive or feature. Their drafts sit over the live version
 *   until an editor publishes them; readers never see them. A draft holding a reviewer's
 *   unpublished changes (`pendingReviewers`) is published only by that reviewer's
 *   supervising editor or a Super Admin (PLAN §8 "approve reviewer revisions: own
 *   reviewers"); reviewers submit it to them as a revision request (RevisionRequests).
 * An article is "in scope" through its published placement or the placement of its latest
 * draft (`latestNode`, mirrored onto the main row on every save): drafts never write the
 * main row, so without the mirror nobody but the author could reach an unpublished
 * article, and a draft moved into an editor's scope would stay out of their reach.
 *
 * Addresses (src/lib/redirects.ts): a published slug that changes leaves a redirect behind;
 * an archived article is a tombstone, or redirects to the article it was merged into.
 */

const slug = 'articles' as const
const t = ar.articles
const errors = t.errors

const LEVELS = ARTICLE_LEVELS

const PUBLIC = PUBLIC_ARTICLES

const ALL = { scope: { all: true } } as const

/** Super Admin and editors publish (each article still checked against their scope). */
const mayPublish = (user: PayloadRequest['user']): boolean =>
  can(activeUser(user) as MatrixUser, 'article.publish', ALL)

const read: Access = async (args) => ((await verifiedStaff(args)) ? true : PUBLIC)

/**
 * Payload asks `update` (and `create`) with `data._status: 'published'` to decide whether
 * to offer Publish and Schedule, and passes the incoming status on real writes: refusing
 * it here hides those buttons from reviewers and blocks their publish requests.
 */
const publishing = (args: Parameters<Access>[0]) =>
  (args.data as { _status?: string } | undefined)?._status === 'published'

const create: Access = async (args) => {
  if (!(await verifiedOrServer(args))) return false
  const user = activeUser(args.req.user)!
  if (publishing(args) && !mayPublish(user)) return false
  if (user.role === 'superAdmin') return true
  const scope = await scopeForRequest(args.req)
  return scope.all || scope.roots.length > 0
}

/**
 * Editors and reviewers: articles whose published placement or latest draft placement is
 * in their scope, plus their own drafts not yet placed (autosave creates the article
 * before a placement is chosen).
 */
const update: Access = async (args) => {
  if (!(await verifiedOrServer(args))) return false
  const user = activeUser(args.req.user)!
  if (publishing(args) && !mayPublish(user)) return false
  if (user.role === 'superAdmin') return true
  const scope = await scopeForRequest(args.req)
  if (scope.all) return true
  const own: Where = {
    and: [{ createdBy: { equals: user.id } }, { latestNode: { exists: false } }],
  }
  const live = scopeWhere(scope.roots, 'primaryNode.path')
  const latest = scopeWhere(scope.roots, 'latestNode.path')
  return live && latest ? { or: [live, latest, own] } : own
}

const hardDelete: Access = async (args) =>
  (await verifiedOrServer(args)) && isSuperAdmin(args.req.user)

/** Staff ids on public rows: 2FA-verified staff (or trusted server code) only. */
const staffOnly: FieldAccess = ({ req }) => verifiedOrServer({ req })

/** Editors and the Super Admin, past 2FA: the review records (reviewers may be authors). */
const editorsOnly: FieldAccess = async ({ req }) =>
  mayPublish(req.user) && (await verifiedOrServer({ req }))

/**
 * Versions read through the API (history, diffs): field access sees only a version's
 * content, so the records are taken out here for the articles the caller wrote.
 */
const hideAuthorsReviews: CollectionAfterOperationHook = async ({
  args,
  operation,
  req,
  result,
}) => {
  if (operation !== 'findVersions' && operation !== 'findVersionByID') return result
  const user = activeUser(req.user)
  if (!user || (args as { overrideAccess?: boolean }).overrideAccess) return result
  const authored = await authoredArticles(req, user.id)
  if (!authored.length) return result
  type Version = { parent?: number | { id: number } | null; version?: { reviews?: unknown } }
  const versions = (
    operation === 'findVersions' ? (result as { docs: Version[] }).docs : [result]
  ) as Version[]
  for (const v of versions) {
    const parent = relationId(v?.parent ?? null)
    if (parent != null && authored.includes(parent) && v.version) delete v.version.reviews
  }
  return result
}

/**
 * The review records name the reviewers: editors and the Super Admin, past 2FA, but never
 * the article's authors (Doc 2 §6.3.2). Authorship is taken from the article itself, live
 * and latest draft (`authoredArticles`), not from the document being read: a narrowed
 * `select` leaves out its authors, and an older version may list others. A version names
 * its article only outside the document field access sees, so versions are left to
 * `hideAuthorsReviews`. Without an article (a `where` query) only the Super Admin sees them.
 */
const reviewRecords: FieldAccess = async ({ id, req, doc, data }) => {
  const user = activeUser(req.user)
  if (!user || !mayPublish(user) || !(await verifiedOrServer({ req }))) return false
  const article = (doc ?? data) as
    { id?: number; parent?: number | { id: number }; authors?: Article['authors'] } | undefined
  // The authors being saved count too (a new article, or a draft that changes them).
  if ((await authorUsers(req, data?.authors as Article['authors'])).has(user.id)) return false
  const articleId = article?.id ?? (id as number) ?? null
  // A version's content (no id): `hideAuthorsReviews` checks its parent. A new article: its
  // authors were checked above. A `where` query: the Super Admin only.
  if (articleId == null) return Boolean(doc || data) || isSuperAdmin(user)
  return !(await authoredArticles(req, user.id)).includes(Number(articleId))
}

/** The Super Admin, past 2FA: exceptions to the review minimum (Doc 2 §15.5). */
const superAdminField: FieldAccess = async ({ req }) =>
  isSuperAdmin(req.user) && (await verifiedOrServer({ req }))
const never: FieldAccess = () => false
/** A conflict-of-interest statement is public once a conflict is declared (Doc 2 §8.4). */
const coiPublic: FieldAccess = ({ req, siblingData }) =>
  (siblingData as { coi?: string } | undefined)?.coi === 'declared' || verifiedOrServer({ req })
/** An AI-use statement is public when the use is substantial (Doc 2 §8.2). */
const aiPublic: FieldAccess = ({ req, siblingData }) =>
  (siblingData as { aiUse?: string } | undefined)?.aiUse === 'substantial' ||
  verifiedOrServer({ req })
/** Archive and feature: Super Admin and editors (the document itself is scope-checked). */
const publishers: FieldAccess = ({ req }) => mayPublish(req.user)

/**
 * Reviewers save drafts only. A write without `draft` goes to the live row even when it
 * does not publish (it would unpublish the article, or restore an old version over it), so
 * it is refused before anything else runs. Trusted server code passing `overrideAccess`
 * is exempt.
 */
const draftsOnly: CollectionBeforeOperationHook = ({ args, operation, overrideAccess, req }) => {
  if (operation === 'update') {
    // Fields are merged into `data` before `beforeChange`, so a status-only publish is
    // recognised here, on the request as sent.
    const data = (args as { data?: Record<string, unknown> }).data ?? {}
    // The approve endpoint's publish is status-only too, but of the version the editor
    // reviewed (checked in `enforceArticle`).
    req.context[BLIND_PUBLISH] =
      data._status === 'published' &&
      Object.keys(data).every((k) => BLIND_KEYS.has(k)) &&
      req.context[REVIEWED_VERSION] == null
    // Only listing fields sent: no publication if nothing else is waiting (`listingOnly`).
    req.context[LISTING_KEYS_ONLY] =
      !(args as { draft?: boolean }).draft &&
      Object.keys(data).some((k) => LISTING_KEYS.has(k)) &&
      Object.keys(data).every((k) => BLIND_KEYS.has(k) || LISTING_KEYS.has(k))
  } else if (operation === 'create' || operation === 'restoreVersion') {
    req.context[LISTING_KEYS_ONLY] = false
  }
  // Writes only: the hooks of a write read articles too, which must not reset these.
  if (operation === 'create' || operation === 'update' || operation === 'restoreVersion') {
    req.context[RESTORING] = operation === 'restoreVersion'
    req.context[DRAFT_RESTORE] =
      operation === 'restoreVersion' && Boolean((args as { draft?: boolean }).draft)
    req.context[LIVE_WRITE] =
      (operation === 'update' || operation === 'restoreVersion') &&
      !(args as { draft?: boolean }).draft
    req.context[AUTOSAVING] = Boolean((args as { autosave?: boolean }).autosave)
  }
  if (overrideAccess || (operation !== 'update' && operation !== 'restoreVersion')) return
  const user = activeUser(req.user)
  if (user && !mayPublish(user) && !(args as { draft?: boolean }).draft) {
    throw new Forbidden(req.t)
  }
}

const BLIND_PUBLISH = 'mk:articles:blindPublish'
const PUBLISHED_REVIEWERS = 'mk:articles:publishedReviewers'
const LIVE_WRITE = 'mk:articles:liveWrite'
const AUTOSAVING = 'mk:articles:autosaving'
const BLIND_KEYS = new Set(['_status', 'id', 'updatedAt', 'createdAt'])
const LISTING_KEYS_ONLY = 'mk:articles:listingKeysOnly'
/** Fields that change how a published article is listed, not what it says. */
const LISTING_KEYS = new Set([
  'archived',
  'mergedInto',
  'featured',
  'featuredOrder',
  'featuredUntil',
])

/**
 * A save that archives, merges or features a published article, with no draft waiting
 * (its latest version is the published one), puts nothing new live: it is not a
 * publication, so it makes no version or changelog line and moves no review date. Payload
 * hands the hooks the stored `published` status, which would otherwise count it as one.
 */
const listingOnly: CollectionBeforeChangeHook<Article> = ({ data, originalDoc, req }) => {
  req.context[STATE_ONLY] =
    Boolean(req.context[LISTING_KEYS_ONLY]) && originalDoc?._status === 'published'
  return data
}
const saved = (data: Partial<Article>) => data?.id != null

const fail = (req: PayloadRequest, path: string, message: string): never => {
  throw new ValidationError({ collection: slug, errors: [{ path, message }], req })
}

/** A date's day (UTC), to tell an edited date from the stored one. */
const dayOf = (value: string | null | undefined) => (value ? value.slice(0, 10) : null)

const blank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === ''

/** True when `slug` is what the title would generate (possibly numbered for a namesake). */
const followsTitle = (slugValue: string, title: string | null | undefined): boolean => {
  const base = toSlug(title ?? '')
  return Boolean(base) && (slugValue === base || new RegExp(`^${base}-\\d+$`).test(slugValue))
}

type NodeCard = Pick<ClassificationNode, 'id' | 'path' | 'status'>

const loadNode = async (req: PayloadRequest, id: number): Promise<NodeCard | null> => {
  try {
    return (await req.payload.findByID({
      collection: 'classification-nodes',
      id,
      depth: 0,
      overrideAccess: true,
      req,
      select: { path: true, status: true },
    })) as NodeCard
  } catch {
    return null
  }
}

/** A published, unarchived article (its live row), or null. */
const loadLive = async (req: PayloadRequest, id: number): Promise<Article | null> => {
  const { docs } = await req.payload.find({
    collection: slug,
    where: {
      and: [
        { id: { equals: id } },
        { _status: { equals: 'published' } },
        { archived: { not_equals: true } },
      ],
    },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
    select: { slug: true },
  })
  return (docs[0] as Article | undefined) ?? null
}

/** The node path an article is published under now, or null when it is not public. */
const livePlacement = async (req: PayloadRequest, id: number): Promise<string | null> => {
  const { docs } = await req.payload.find({
    collection: slug,
    where: { and: [{ id: { equals: id } }, { _status: { equals: 'published' } }] },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
    select: { primaryNode: true },
  })
  const nodeId = relationId(docs[0]?.primaryNode ?? null)
  return nodeId == null ? null : ((await loadNode(req, nodeId))?.path ?? null)
}

const isPublisher = async (req: PayloadRequest, id: number): Promise<boolean> => {
  try {
    const user = await req.payload.findByID({
      collection: 'users',
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    return can(user as unknown as MatrixUser, 'article.publish', ALL)
  } catch {
    return false
  }
}

const loadUsers = async (req: PayloadRequest, ids: number[]): Promise<User[]> =>
  ids.length
    ? (
        await req.payload.find({
          collection: 'users',
          where: { id: { in: ids } },
          depth: 0,
          pagination: false,
          overrideAccess: true,
          req,
        })
      ).docs
    : []

const enforceArticle: CollectionBeforeChangeHook<Article> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const prev = operation === 'update' ? (originalDoc as Article | undefined) : undefined
  const out: Partial<Article> = { ...data }
  // A rejection restoring the live version as the draft is the server's doing (the request
  // was decided with its own checks): no caller checks, and the live version's last editor.
  const discarding = Boolean(req.context[DISCARDING])
  const user = discarding ? null : (activeUser(req.user) as MatrixUser | null)

  if (operation === 'create') {
    out.code = await nextArticleCode(req.payload)
    out.createdBy = user?.id ?? null
  }

  if (data.titleAr !== undefined) out.titleAr = (data.titleAr ?? '').trim()
  const title = out.titleAr ?? prev?.titleAr ?? ''
  out.titleKey = title ? normalizeArabic(title) : null

  // Slug: follows the title until the first publication unless set by hand; fixed after.
  const others = async (s: string) => {
    const where: Where = {
      and: [{ slug: { equals: s } }, ...(prev ? [{ id: { not_equals: prev.id } }] : [])],
    }
    const live = await req.payload.count({ collection: slug, where, overrideAccess: true, req })
    if (live.totalDocs > 0) return true
    const drafts = await req.payload.find({
      collection: slug,
      where,
      draft: true,
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
      select: { slug: true },
    })
    return drafts.docs.length > 0
  }
  const wanted = 'slug' in data && !blank(data.slug) ? toSlug(data.slug!) : null
  if ('slug' in data && !blank(data.slug) && !wanted) fail(req, 'slug', errors.slugInvalid)

  if (wanted && wanted !== prev?.slug) {
    if (await others(wanted)) fail(req, 'slug', errors.slugTaken)
    out.slug = wanted
  } else {
    const current = prev?.slug ?? null
    const cleared = 'slug' in data && blank(data.slug)
    const titleChanged = data.titleAr !== undefined && out.titleAr !== prev?.titleAr
    const autoFollow =
      current != null && !prev?.publishedAt && titleChanged && followsTitle(current, prev?.titleAr)
    if (!current || cleared || autoFollow) {
      const base = toSlug(title)
      out.slug = base ? await uniqueSlug(base, others) : null
    } else {
      out.slug = current
    }
  }

  // Publishing: never by reviewers, and only inside the editor's scope.
  const publish = publishes(data, req)
  if (publish && user && !mayPublish(req.user)) fail(req, '_status', errors.publishForbidden)
  // Nobody approves their own work (Doc 2 §3.1): not even the Super Admin publishes an
  // article that credits them (src/editorial/authorship.ts).
  const authors = await authorUsers(req, 'authors' in data ? data.authors : prev?.authors)
  const own = user != null && authors.has(user.id)
  if (publish && own) fail(req, '_status', errors.ownArticle)
  // A withdrawn article (P2-20) stays as it is: no publication, archive or other write to its
  // live row; drafts may still be saved, internally.
  const withdrawn =
    prev?.stage === 'withdrawn' || (prev != null && (await isWithdrawn(req, prev.id)))
  if (withdrawn && (publish || req.context[LIVE_WRITE])) fail(req, '_status', errors.withdrawn)
  // Every published article has a level (Doc 1 §9.2), and with it a periodic review: left
  // blank, the next review falls the level's interval after the last one (or today).
  const level = ('level' in data ? data.level : prev?.level) ?? null
  if (publish && !isArticleLevel(level)) fail(req, 'level', errors.levelRequired)
  // Places an import from Word left for an image or equation are never shown to readers (P6-01).
  if (publish && hasImportMarks('body' in data ? data.body : prev?.body)) {
    fail(req, 'body', errors.importMarks)
  }
  // Review records, the exception and the stage are decisions about the article, not its
  // text: restoring an older version (as the draft or live) keeps the current ones. Payload
  // also leaves out, in a restore, the fields the caller may not write instead of putting
  // the stored values back, which would let a reviewer erase them.
  // The same goes for what the server derives (code, first publication, version, changelog)
  // and the pending correction.
  if (req.context[RESTORING] && prev) {
    out.reviews = prev.reviews ?? []
    out.reviewException = prev.reviewException
    out.stage = prev.stage
    out.code = prev.code
    out.createdBy = relationId(prev.createdBy ?? null)
    out.publishedAt = prev.publishedAt
    out.versionNumber = prev.versionNumber
    out.changelog = prev.changelog ?? []
    out.correction = prev.correction
    out.checklist = prev.checklist
    for (const key of ['reviews', 'reviewException', 'stage', 'correction', 'checklist'] as const) {
      delete data[key]
    }
  }

  // Recorded reviews (Doc 2 table 7): each names its reviewer and who recorded it; a row
  // changed in substance is credited to whoever changed it. Field access has already put
  // back the stored rows for anyone but an editor.
  if (Array.isArray(data.reviews)) {
    const reportChecks: Promise<void>[] = []
    const sameRecord = (a: (typeof data.reviews)[number], b: (typeof data.reviews)[number]) =>
      a.kind === b.kind &&
      relationId(a.reviewer ?? null) === relationId(b.reviewer ?? null) &&
      relationId(a.report ?? null) === relationId(b.report ?? null) &&
      (a.reviewerName?.trim() || null) === (b.reviewerName?.trim() || null) &&
      (a.completedAt ? Date.parse(a.completedAt) : null) ===
        (b.completedAt ? Date.parse(b.completedAt) : null)
    out.reviews = data.reviews.map((row, i) => {
      const reviewerName = row.reviewerName?.trim() || null
      if (relationId(row.reviewer ?? null) == null && !reviewerName) {
        fail(req, `reviews.${i}.reviewer`, errors.reviewerMissing)
      }
      const stored = row.id ? prev?.reviews?.find((r) => r.id === row.id) : undefined
      const reportId = relationId(row.report ?? null)
      if (reportId != null && reportId !== relationId(stored?.report ?? null)) {
        reportChecks.push(
          req.payload
            .findByID({
              collection: 'review-reports',
              id: reportId,
              depth: 0,
              overrideAccess: true,
              req,
              select: { article: true },
            })
            .catch(() => null)
            .then((report) => {
              if (!prev || !report || relationId(report.article) !== prev.id) {
                fail(req, `reviews.${i}.report`, errors.reportOtherArticle)
              }
            }),
        )
      }
      return {
        ...row,
        reviewerName,
        recordedBy:
          stored && sameRecord(stored, row)
            ? relationId(stored.recordedBy ?? null)
            : (user?.id ?? null),
      }
    })
    await Promise.all(reportChecks)
  }
  // Only reviews independent of the authors count, and are declared (Doc 2 §6).
  const reviews = independentReviews(out.reviews ?? prev?.reviews ?? [], authors)
  out.reviewLevel = reviewLevelOf(reviews)

  // An exception to the review minimum: the Super Admin's (field access), with a reason.
  if (data.reviewException !== undefined) {
    const ex = data.reviewException
    const before = prev?.reviewException
    if (ex?.granted) {
      if (!ex.reason?.trim()) fail(req, 'reviewException.reason', errors.exceptionReason)
      const kept = Boolean(before?.granted)
      if (!kept && own) fail(req, 'reviewException.granted', errors.ownException)
      out.reviewException = {
        granted: true,
        reason: ex.reason!.trim(),
        grantedBy: kept ? relationId(before?.grantedBy ?? null) : (user?.id ?? null),
        grantedAt: kept ? (before?.grantedAt ?? null) : new Date().toISOString(),
      }
    } else {
      out.reviewException = { granted: false, reason: null, grantedBy: null, grantedAt: null }
    }
  }
  const excepted = Boolean((out.reviewException ?? prev?.reviewException)?.granted)
  const gateMet = isArticleLevel(level) && meetsReviewGate(level, reviews)

  // The declared stage (Doc 2 table 8). Checked only when it changes, so older articles keep
  // saving; a publish always makes it `published`.
  const published = Boolean(prev?.publishedAt)
  const stage = (data.stage ?? prev?.stage ?? 'draft') as Stage
  if (withdrawn) {
    out.stage = 'withdrawn'
  } else if (publish) {
    out.stage = 'published'
  } else if (stage !== (prev?.stage ?? 'draft') && !discarding) {
    if (stage === 'withdrawn') fail(req, 'stage', errors.stageWithdrawn)
    if (published && !POST_PUBLICATION.includes(stage)) {
      fail(req, 'stage', errors.stageAfterPublication)
    }
    if (!published && !PRE_PUBLICATION.includes(stage)) {
      fail(req, 'stage', errors.stageBeforePublication)
    }
    if (stage === 'approved' && !gateMet && !excepted) {
      fail(
        req,
        'stage',
        isArticleLevel(level) ? errors.reviewGate(ar.articleLevels[level]) : errors.levelRequired,
      )
    }
  }

  // Each publication is a numbered version with a changelog line (Doc 2 §9.1): 1.0 first;
  // then the editor's correction, minor or substantial (with a public reason); an older text
  // put back is announced as such. The correction form is cleared for the next one.
  const republish = publish && Boolean(prev?.publishedAt)
  if (publish) {
    const correction = data.correction ?? prev?.correction ?? {}
    const kind: ChangeKind = !republish
      ? 'first'
      : req.context[RESTORING]
        ? 'restore'
        : correction.kind === 'substantial'
          ? 'substantial'
          : 'minor'
    const reason = kind === 'substantial' ? correction.reason?.trim() || null : null
    if (kind === 'substantial' && !reason) {
      fail(req, 'correction.reason', errors.correctionReason)
    }
    const note =
      (kind !== 'restore' && correction.note?.trim()) ||
      (kind === 'substantial' ? null : t.changeDefaults[kind])
    const version = nextVersion(prev?.versionNumber, kind)
    out.versionNumber = version
    out.changelog = [
      ...(prev?.changelog ?? []),
      { version, date: new Date().toISOString(), kind, note, reason },
    ]
    out.correction = { kind: 'minor', note: null, reason: null }
  }

  // A periodic review is due the level's interval after the last one. Publishing a published
  // article again is a review of it (§9.1): the date moves to today, and the next review
  // with it, unless the editor set either date in this save.
  const changed = (key: 'reviewedAt' | 'reviewDueAt') =>
    key in data && dayOf(data[key]) !== dayOf(prev?.[key])
  if (republish && !changed('reviewedAt')) out.reviewedAt = new Date().toISOString()
  const reviewedAt = out.reviewedAt ?? ('reviewedAt' in data ? data.reviewedAt : prev?.reviewedAt)
  const reviewDueAt = 'reviewDueAt' in data ? data.reviewDueAt : prev?.reviewDueAt
  if (
    publish &&
    isArticleLevel(level) &&
    (!reviewDueAt || (republish && !changed('reviewDueAt')))
  ) {
    const standards = await loadStandards(req.payload, req)
    out.reviewDueAt = reviewDueFrom(
      standards.levels[level],
      reviewedAt ? new Date(reviewedAt) : new Date(),
    )
  }
  // A publish carrying nothing but the status (a scheduled job, the list view's bulk
  // Publish, a bare API call) publishes the latest draft unseen. Refuse it when a reviewer
  // saved that draft: an editor must open it and publish what they reviewed.
  if (publish && prev && req.context[BLIND_PUBLISH]) {
    const editorId = relationId(prev.lastEditedBy ?? null)
    if (editorId != null && !(await isPublisher(req, editorId))) {
      fail(req, '_status', errors.unreviewedDraft)
    }
  }
  // Approving a request publishes the version it submitted, and nothing saved since.
  const reviewed = req.context[REVIEWED_VERSION] as
    { version?: number | null; submittedAt?: string | null } | undefined
  if (publish && prev && reviewed != null) {
    if (!(await draftUnchanged(req, prev.id, reviewed))) {
      fail(req, '_status', ar.revisions.errors.draftChanged)
    }
  }
  // The minimum review before publication, or an exception. A restore puts back a version
  // that was published under the rules of its day.
  if (publish && isArticleLevel(level) && !gateMet && !excepted && !req.context[RESTORING]) {
    fail(req, 'reviews', errors.reviewGate(ar.articleLevels[level]))
  }
  // Credits (Doc 2 §10): the scientific editor, named on the page (whoever publishes, unless
  // chosen), never an author; and the reviewers who consented to be named.
  let editorId = relationId(
    ('scientificEditor' in data ? data.scientificEditor : prev?.scientificEditor) ?? null,
  )
  if (editorId == null && publish && user) editorId = user.id
  if (editorId != null && authors.has(editorId)) {
    fail(req, 'scientificEditor', errors.editorIsAuthor)
  }
  const creditIds = reviews
    .filter((r) => r.credited === true)
    .map((r) => relationId(r.reviewer ?? null))
    .filter((id) => id != null)
  const people = await loadUsers(req, [
    ...new Set([...creditIds, ...(editorId != null ? [editorId] : [])]),
  ])
  if (editorId != null && editorId !== relationId(prev?.scientificEditor ?? null)) {
    const editor = people.find((u) => u.id === editorId)
    if (!editor || editor.active === false || !(await isPublisher(req, editorId))) {
      fail(req, 'scientificEditor', errors.editorNotPublisher)
    }
  }
  out.scientificEditor = editorId
  out.scientificEditorName =
    editorId == null ? null : (people.find((u) => u.id === editorId)?.name ?? null)
  out.creditedReviewers = creditedReviewers(reviews, (id) => people.find((u) => u.id === id)?.name)

  out.lastEditedBy = discarding
    ? relationId(data.lastEditedBy ?? null)
    : (user?.id ?? prev?.lastEditedBy ?? null)

  // Reviewers' changes since the last publication, and who may approve them.
  const pending = [
    ...new Set((prev?.pendingReviewers ?? []).map((r) => relationId(r)).filter((id) => id != null)),
  ] as number[]
  if (publish) {
    // A restore puts an older version live and their changes aside, publishing none of them.
    if (pending.length && user && user.role !== 'superAdmin' && !req.context[RESTORING]) {
      const reviewers = await loadUsers(req, pending)
      const scope = await scopeForRequest(req)
      const nodeId = relationId(
        ('primaryNode' in data ? data.primaryNode : prev?.primaryNode) ?? null,
      )
      const nodePath = nodeId == null ? null : ((await loadNode(req, nodeId))?.path ?? null)
      const approves = (submitter: User | undefined) =>
        can(user, 'revision.approve', {
          scope,
          nodePath,
          submitter: (submitter ?? null) as MatrixUser | null,
        })
      // Someone who is no longer an active reviewer with a supervisor (promoted, deactivated,
      // supervisor removed) has no editor of their own: their changes fall to the scope.
      const orphaned = (r: User | undefined) =>
        !r ||
        r.role !== 'reviewer' ||
        r.active === false ||
        relationId(r.supervisor ?? null) == null
      const mine = (id: number) => {
        const r = reviewers.find((u) => u.id === id)
        return orphaned(r) || approves(r)
      }
      if (!pending.every(mine)) {
        fail(req, '_status', errors.notOwnReviewer)
      }
    }
    // The reviewers whose changes this publish puts live: their open requests are approved.
    // Restoring an older version puts their changes aside instead: the requests stay open,
    // no longer matching the draft, for the editor to close.
    req.context[PUBLISHED_REVIEWERS] = req.context[RESTORING] ? [] : pending
    out.pendingReviewers = []
  } else if (discarding) {
    out.pendingReviewers = []
  } else if (user?.role === 'reviewer') {
    out.pendingReviewers = pending.includes(user.id) ? pending : [...pending, user.id]
  } else {
    out.pendingReviewers = pending
  }

  // Placement: an approved node inside the caller's scope when it changes, and inside their
  // publishing scope whenever the article is published (access also admits articles through
  // the latest draft's placement, which the published row may not share).
  const prevNodeId = relationId(prev?.primaryNode ?? null)
  const nodeId = 'primaryNode' in data ? relationId(data.primaryNode ?? null) : prevNodeId
  const moved = nodeId != null && nodeId !== prevNodeId
  if (nodeId != null && (moved || publish)) {
    const node = await loadNode(req, nodeId)
    if (moved && (!node || node.status !== 'approved')) {
      fail(req, 'primaryNode', errors.nodeNotApproved)
    }
    if (node && user) {
      const ctx = { scope: await scopeForRequest(req), nodePath: node.path }
      if (
        (moved && !can(user, 'article.draft', ctx)) ||
        (publish && !can(user, 'article.publish', ctx))
      ) {
        fail(req, 'primaryNode', errors.outOfScope)
      }
    }
  }
  out.latestNode = nodeId

  // A write to the live row (unpublish, archive, a non-draft save) changes what readers see
  // where the article is published now, which the draft's placement may not share: it needs
  // publishing scope there too.
  if (prev && user && user.role !== 'superAdmin' && req.context[LIVE_WRITE]) {
    const livePath = await livePlacement(req, prev.id)
    if (
      livePath &&
      !can(user, 'article.publish', { scope: await scopeForRequest(req), nodePath: livePath })
    ) {
      fail(req, 'primaryNode', errors.outOfScope)
    }
  }

  // Knowledge links: distinct nodes other than the primary placement; new ones approved.
  if (Array.isArray(data.crossLinks)) {
    const before = new Set((prev?.crossLinks ?? []).map((l) => relationId(l.node)))
    const seen = new Set<number>()
    for (const [i, link] of data.crossLinks.entries()) {
      const id = relationId(link.node)
      if (id == null) continue
      if (id === nodeId) fail(req, `crossLinks.${i}.node`, errors.crossLinkPrimary)
      if (seen.has(id)) fail(req, `crossLinks.${i}.node`, errors.crossLinkDuplicate)
      seen.add(id)
      if (!before.has(id)) {
        const node = await loadNode(req, id)
        if (!node || node.status !== 'approved') {
          fail(req, `crossLinks.${i}.node`, errors.nodeNotApproved)
        }
      }
    }
  }

  // Merging: an archived article may name the live article that replaces it; its addresses
  // then lead there (src/lib/redirects.ts). Unarchiving drops the merge.
  const archived = out.archived ?? prev?.archived ?? false
  const mergedInto = archived
    ? relationId(('mergedInto' in data ? data.mergedInto : prev?.mergedInto) ?? null)
    : null
  if (mergedInto != null && mergedInto !== relationId(prev?.mergedInto ?? null)) {
    const target = mergedInto === prev?.id ? null : await loadLive(req, mergedInto)
    if (!target) fail(req, 'mergedInto', errors.mergeTarget)
  }
  out.mergedInto = mergedInto

  if (publishes(data, req) && !prev?.publishedAt) {
    out.publishedAt = new Date().toISOString()
  }
  if (out.featured === false) {
    out.featuredOrder = null
    out.featuredUntil = null
  }

  return out
}

/**
 * Mirrors the latest placement, and a declared revision, onto the main row. Published saves
 * write them with the row; draft saves only write a version, so this sets the columns
 * directly, inside the request's transaction.
 */
const mirrorToLiveRow: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  const nodeId = relationId(doc.primaryNode ?? null)
  await execute(
    req,
    sql`UPDATE "articles" SET "latest_node_id" = ${nodeId} WHERE "id" = ${doc.id}
        AND "latest_node_id" IS DISTINCT FROM ${nodeId}`,
  )
  // A draft over a published article declares whether it is under revision (Doc 2 table 8):
  // readers see the live row, so the declaration goes there too. Publishing ends it.
  if (doc._status === 'draft') {
    const live = doc.stage === 'underRevision' ? 'underRevision' : 'published'
    await execute(
      req,
      sql`UPDATE "articles" SET "stage" = ${live}::"enum_articles_stage" WHERE "id" = ${doc.id}
          AND "_status" = 'published' AND "stage" IN ('published', 'underRevision')
          AND "stage" IS DISTINCT FROM ${live}::"enum_articles_stage"`,
    )
  }
  return doc
}

/** The slug on the live row before this save, when the article has ever been public. */
const publicSlugKey = (id: number | string) => `mk:articles:publicSlug:${id}`

const liveSlug = async (req: PayloadRequest, id: number) => {
  const row = await req.payload.findByID({
    collection: slug,
    id,
    depth: 0,
    draft: false,
    overrideAccess: true,
    req,
    select: { slug: true, publishedAt: true },
  })
  return row as Pick<Article, 'slug' | 'publishedAt'>
}

/**
 * What the body uses, kept on the article so it can be queried:
 * - every reference the body cites is in the article's references (APA 7: everything cited is
 *   listed), so the bibliography is complete and a cited reference can't be deleted
 *   (`keepCited` on References). Editors may still list works the body doesn't cite;
 * - `bodyMedia` is exactly the images the body's figures and galleries show, so they can't be
 *   deleted (`keepCited` on Media), and an article can't be published while one of them still
 *   waits for an editor's approval: readers could not see it.
 */
/**
 * Links to other articles (P2-24; src/editorial/relations.ts), checked when they change and
 * when the article is published: no link to itself, each article listed once, no new link
 * to an archived or withdrawn article, nothing contradicting what a published article
 * records about this one (when B lists A as broader, A lists B only as narrower), and no
 * circle of upward links. The links of other articles are taken as published. A restore
 * puts back a version published under the rules of its day.
 */
const checkRelations: CollectionBeforeChangeHook<Article> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (req.context[RESTORING] || data.relations === undefined) return data
  const prev = operation === 'update' ? (originalDoc as Article | undefined) : undefined
  const id = prev?.id ?? 0 // a new article: nothing links to it yet
  const own = ownRows(id, data.relations)
  const before = ownRows(id, prev?.relations)
  const changed = JSON.stringify(own) !== JSON.stringify(before)
  if (!own.length || (!changed && !publishes(data, req))) return data

  const at = (to: number) =>
    `relations.${(data.relations ?? []).findIndex((e) => relationId(e.article ?? null) === to)}.article`
  for (const r of own) if (r.to === id) fail(req, at(r.to), ar.relations.errors.self)
  for (const to of duplicates(own)) fail(req, at(to), ar.relations.errors.duplicate)

  const known = new Set(before.map((r) => r.to))
  const [states, published] = await Promise.all([
    articleStates(
      req,
      own.map((r) => r.to),
    ),
    publishedRows(req),
  ])
  for (const r of own) {
    if (!known.has(r.to) && !states.open.has(r.to)) fail(req, at(r.to), ar.relations.errors.closed)
  }
  const theirs = published.filter((r) => r.from !== id)
  for (const r of conflicts(own, theirs)) fail(req, at(r.to), ar.relations.errors.conflict)
  if (closesCircle([...theirs, ...own], id)) fail(req, 'relations', ar.relations.errors.cycle)
  return data
}

const deriveBodyUses: CollectionBeforeChangeHook<Article> = async ({ data, originalDoc, req }) => {
  if (data.body === undefined) return data
  const out: Partial<Article> = { ...data }

  const cited = citedReferenceIds(data.body)
  if (cited.length) {
    const listed = (data.references ?? originalDoc?.references ?? []).map((r) =>
      typeof r === 'object' && r !== null ? r.id : r,
    )
    const have = new Set(listed.map(String))
    const missing = cited.filter((id) => !have.has(String(id))).map(Number)
    if (missing.length) out.references = [...listed, ...missing]
  }

  const media = bodyMediaIds(data.body).map(Number)
  out.bodyMedia = media
  if (media.length && publishes(data, req)) {
    const { totalDocs } = await req.payload.count({
      collection: 'media',
      where: { and: [{ id: { in: media } }, { status: { equals: 'pending' } }] },
      overrideAccess: true,
      req,
    })
    if (totalDocs > 0) fail(req, 'body', errors.pendingFigure)
  }
  return out
}

const CHECKLIST_SIGNED = 'mk:articles:checklistSigned'

type SignedChecklist = {
  version: string
  items: { item: ChecklistItem; method: ReturnType<typeof methodOf> }[]
  signedBy: number | null
  signedAt: string | null
}

/** The items, as table 13 numbers them, for an error: named when few, numbered when many. */
const itemList = (items: ChecklistItem[]) => {
  const number = (item: ChecklistItem) => displayNumber(CHECKLIST_ITEMS.indexOf(item) + 1)
  return items.length > 3
    ? items.map(number).join('، ')
    : items.map((item) => `(${number(item)}) ${ar.checklist.items[item]}`).join('؛ ')
}

const displayNumber = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])

/**
 * The quality checklist (P2-21; Doc 2 §13.1, Appendix A). Editors attest what only a person
 * can judge and sign (field access: publishers only); the server stamps who signed and when,
 * and checks the rest itself. A publication needs every item met and the signature; the
 * signed list is then recorded with the version (`recordChecklist`) and the signature
 * cleared, so each version is signed for. The attestations stay for the editor to review.
 *
 * A reviewer's later changes don't undo the signature: an editor still has to review them
 * before they go live (the blind-publish and reviewed-version checks). A restore puts back a
 * version published under the rules of its day, as the review gate does.
 */
const signChecklist: CollectionBeforeChangeHook<Article> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (req.context[RESTORING]) return data
  const prev = operation === 'update' ? (originalDoc as Article | undefined) : undefined
  const user = req.context[DISCARDING] ? null : activeUser(req.user)
  const before = prev?.checklist
  // A save may send only part of the group (the approve endpoint sends the signature).
  const sent = { ...before, ...data.checklist }
  const attestations = Object.fromEntries(
    ATTESTED_ITEMS.map((item) => [item, sent[item] === true]),
  ) as Record<(typeof ATTESTED_ITEMS)[number], boolean>
  const missing = unattested(attestations)

  let signed = sent.signed === true
  let signedBy = relationId(before?.signedBy ?? null)
  let signedAt = before?.signedAt ?? null
  if (signed && !before?.signed) {
    // A new signature covers every attestation.
    if (missing.length) fail(req, 'checklist.signed', ar.checklist.errors.unattested)
    if (user) {
      const doc = { ...prev, ...data }
      if ((await authorUsers(req, doc.authors)).has(user.id)) {
        fail(req, 'checklist.signed', errors.ownSignature)
      }
    }
    signedBy = user?.id ?? null
    signedAt = new Date().toISOString()
  } else if (signed && missing.length) {
    // An attestation withdrawn after signing withdraws the signature.
    signed = false
  }
  if (!signed) {
    signedBy = null
    signedAt = null
  }
  const out: Partial<Article> = {
    ...data,
    checklist: { ...attestations, signed, signedBy, signedAt },
  }

  // Archiving takes the article off the site: no version for readers, nothing to sign.
  const archived = (data.archived ?? prev?.archived) === true
  if (publishes(data, req) && !archived) {
    const doc = { ...prev, ...data, id: prev?.id } as Partial<Article>
    const auto = await checkArticle(req, doc)
    const lacking = missingItems(auto, attestations, signed)
    if (lacking.length) {
      fail(req, 'checklist', ar.checklist.errors.incomplete(itemList(lacking)))
    }
    req.context[CHECKLIST_SIGNED] = {
      version: data.versionNumber ?? prev?.versionNumber ?? '',
      items: CHECKLIST_ITEMS.map((item) => ({ item, method: methodOf(item) })),
      signedBy,
      signedAt,
    } satisfies SignedChecklist
    out.checklist = { ...attestations, signed: false, signedBy: null, signedAt: null }
  }
  return out
}

/** Keeps the signed checklist with the version just published. */
const recordChecklist: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  const signed = req.context[CHECKLIST_SIGNED] as SignedChecklist | undefined
  if (!signed) return doc
  delete req.context[CHECKLIST_SIGNED]
  await req.payload.create({
    collection: CHECKLISTS_SLUG,
    data: { article: doc.id, ...signed, version: doc.versionNumber ?? signed.version },
    overrideAccess: true,
    req,
  })
  return doc
}

/**
 * The decision log (P2-25): a review exception granted, given a new reason or withdrawn is
 * entered once the editor saves (autosaves pass over the half-typed reason), compared with
 * the last entry for the article rather than the previous save, which an autosave may have
 * changed already.
 */
const logReviewException: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  if (req.context[AUTOSAVING] || req.context[RESTORING]) return doc
  const now = exceptionState(doc.reviewException)
  const {
    docs: [last],
  } = await req.payload.find({
    collection: DECISIONS_SLUG,
    where: {
      and: [
        { article: { equals: doc.id } },
        { kind: { in: ['reviewException', 'reviewExceptionRevoked'] } },
      ],
    },
    sort: '-recordedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
    select: { kind: true, rationale: true },
  })
  const entry = exceptionEntry(
    last
      ? {
          granted: last.kind === 'reviewException',
          reason: last.kind === 'reviewException' ? last.rationale.trim() : null,
        }
      : null,
    now,
  )
  if (!entry) return doc
  const by = activeUser(req.user)?.id ?? null
  const label = doc.code ?? doc.titleAr
  const d = ar.decisions.auto
  await logDecision(
    req,
    entry === 'reviewException'
      ? {
          kind: entry,
          summary: d.exception(label),
          article: doc.id,
          decision: d.exceptionDecision,
          rationale: now.reason!,
          decidedBy: relationId(doc.reviewException?.grantedBy ?? null) ?? by,
          decidedAt: doc.reviewException?.grantedAt ?? new Date().toISOString(),
        }
      : {
          kind: entry,
          summary: d.revoked(label),
          article: doc.id,
          decision: d.revokedDecision,
          rationale: d.revokedRationale,
          decidedBy: by,
          decidedAt: new Date().toISOString(),
        },
  )
  return doc
}

const rememberPublicSlug: CollectionBeforeChangeHook<Article> = async ({
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || !originalDoc?.id) return
  const row = await liveSlug(req, originalDoc.id)
  if (row.publishedAt && row.slug) req.context[publicSlugKey(originalDoc.id)] = row.slug
}

/**
 * Keeps old links working (docs/PLAN.md §5). When a save changes the slug on the live row of
 * an article that has been public, the old address is recorded as a redirect to the article
 * (followed to its current slug when visited). Publishing a slug removes any redirect from
 * that address: the live article wins.
 */
const syncRedirects: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  const before = req.context[publicSlugKey(doc.id)] as string | undefined
  const published = doc._status === 'published' && Boolean(doc.slug)
  if (!published && (!before || before === doc.slug)) return doc
  req.context[AUTO_REDIRECT] = true
  try {
    if (published) {
      await req.payload.delete({
        collection: 'redirects',
        where: { from: { equals: publicPaths.article(doc.slug!) } },
        overrideAccess: true,
        req,
      })
    }
    if (!before || before === doc.slug) return doc
    // Draft saves leave the live row alone; only a slug that left the live row redirects.
    if ((await liveSlug(req, doc.id)).slug === before) return doc
    const data = {
      from: publicPaths.article(before),
      targetType: 'article' as const,
      toArticle: doc.id,
      reason: 'slugChange' as const,
    }
    const { docs } = await req.payload.find({
      collection: 'redirects',
      where: { from: { equals: data.from } },
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
    if (docs[0]) {
      await req.payload.update({
        collection: 'redirects',
        id: docs[0].id,
        data,
        overrideAccess: true,
        req,
      })
    } else {
      await req.payload.create({ collection: 'redirects', data, overrideAccess: true, req })
    }
    return doc
  } finally {
    delete req.context[AUTO_REDIRECT]
  }
}

/**
 * Publishing approves the open revision requests of the reviewers whose changes it put live
 * (the publish itself was checked in `enforceArticle`). A republish of the live row that
 * leaves a reviewer's draft aside approves nothing.
 */
const approveRequests: CollectionAfterChangeHook<Article> = async ({ doc, req }) => {
  const reviewers = req.context[PUBLISHED_REVIEWERS] as number[] | undefined
  delete req.context[PUBLISHED_REVIEWERS]
  if (doc._status !== 'published' || !reviewers?.length) return doc
  const { docs } = await req.payload.find({
    collection: 'revision-requests',
    where: {
      and: [
        { article: { equals: doc.id } },
        { submitter: { in: reviewers } },
        { status: { in: OPEN_STATUSES } },
      ],
    },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
    select: { status: true },
  })
  req.context[APPROVING] = true
  try {
    for (const { id } of docs) {
      await req.payload.update({
        collection: 'revision-requests',
        id,
        data: { status: 'approved' },
        overrideAccess: true,
        req,
      })
    }
  } finally {
    delete req.context[APPROVING]
  }
  return doc
}

/** Hard delete (Super Admin only) takes the article's revision requests and checklists with it. */
const dropRequests: CollectionBeforeDeleteHook = async ({ id, req }) => {
  // A withdrawn article's text is kept as the record (COPE): it is never deleted.
  if (await isWithdrawn(req, Number(id))) {
    throw new ValidationError({
      collection: slug,
      errors: [{ path: '_status', message: errors.withdrawn }],
      req,
    })
  }
  await req.payload.delete({
    collection: 'revision-requests',
    where: { article: { equals: id } },
    overrideAccess: true,
    req,
  })
  await req.payload.delete({
    collection: CHECKLISTS_SLUG,
    where: { article: { equals: id } },
    overrideAccess: true,
    req,
  })
  // Other articles' links to it go with it, in their live rows and versions: the foreign key
  // would only empty them, and an empty link fails the next save of an article that kept it.
  await execute(req, sql`DELETE FROM "articles_relations" WHERE "article_id" = ${Number(id)}`)
  await execute(
    req,
    sql`DELETE FROM "_articles_v_version_relations" WHERE "article_id" = ${Number(id)}`,
  )
}

const approvedNodes: Where = { status: { equals: 'approved' } }
const approvedImages: Where = {
  and: [{ status: { equals: 'approved' } }, { mimeType: { contains: 'image' } }],
}

export const Articles: CollectionConfig = {
  slug,
  labels: { singular: t.singular, plural: t.plural },
  endpoints: [checklistEndpoint],
  admin: {
    useAsTitle: 'titleAr',
    defaultColumns: ['titleAr', 'stage', 'primaryNode', 'level', 'code', 'updatedAt'],
    description: t.description,
    listSearchableFields: ['code', 'titleAr', 'titleEn', 'slug'],
    // The draft as readers will see it (P2-15): a pane beside the form, refreshed on every
    // save and autosave, and a button that opens it in its own tab. The route checks access.
    livePreview: {
      url: ({ data }) => (data?.id ? previewPath(data.id) : null),
      breakpoints: [
        { label: t.previewMobile, name: 'mobile', width: 390, height: 844 },
        { label: t.previewTablet, name: 'tablet', width: 820, height: 1180 },
        { label: t.previewDesktop, name: 'desktop', width: 1440, height: 900 },
      ],
    },
    preview: (doc) => (doc?.id ? previewPath(doc.id as number) : null),
  },
  defaultSort: '-updatedAt',
  access: {
    read,
    readVersions: verifiedStaff,
    create,
    update,
    delete: hardDelete,
  },
  // Readers see published articles without signing in; `read` applies 2FA to staff itself.
  // Writes check 2FA in `verifiedOrServer`, which also lets the scheduled-publish job act
  // for the editor who scheduled it.
  custom: {
    totp: { disableAccessWrapper: { read: true, create: true, update: true, delete: true } },
  },
  versions: {
    drafts: { autosave: { interval: 2000 }, schedulePublish: true },
    // Every published version stays readable and citable (P2-19): never pruned.
    maxPerDoc: 0,
  },
  hooks: {
    beforeOperation: [draftsOnly],
    afterOperation: [hideAuthorsReviews],
    beforeChange: [
      listingOnly,
      enforceArticle,
      checkRelations,
      deriveBodyUses,
      signChecklist,
      checkInfobox,
      rememberPublicSlug,
    ],
    afterChange: [
      mirrorToLiveRow,
      syncRedirects,
      recordChecklist,
      logReviewException,
      approveRequests,
      syncArticle,
    ],
    beforeDelete: [dropRequests],
    afterDelete: [unsyncArticle],
  },
  fields: [
    {
      // The gates the article passes through on its way to readers (P6-08).
      name: 'stagePath',
      type: 'ui',
      admin: {
        disableListColumn: true,
        components: { Field: '/components/admin/articles/StagePath#StagePath' },
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: t.tabs.content,
          fields: [
            { name: 'titleAr', label: t.titleAr, type: 'text', required: true },
            {
              name: 'titleEn',
              label: t.titleEn,
              type: 'text',
              admin: { description: t.titleEnHint },
            },
            {
              name: 'summary',
              label: t.summary,
              type: 'textarea',
              admin: { description: t.summaryHint },
            },
            {
              name: 'leadMedia',
              label: t.leadMedia,
              type: 'upload',
              relationTo: 'media',
              filterOptions: approvedImages,
              validate: newLinksMeet('media', approvedImages),
            },
            { name: 'body', label: t.body, type: 'richText' },
            {
              name: 'infoboxTemplate',
              label: t.infoboxTemplate,
              type: 'relationship',
              relationTo: 'infobox-templates',
              index: true,
              admin: { description: t.infoboxTemplateHint },
            },
            {
              name: 'infobox',
              label: t.infobox,
              labels: { singular: t.infoboxRow, plural: t.infoboxRows },
              type: 'array',
              admin: {
                description: t.infoboxHint,
                components: {
                  RowLabel: '/components/admin/infobox/InfoboxRowLabel#InfoboxRowLabel',
                },
              },
              fields: [
                {
                  name: 'key',
                  label: t.infoboxKey,
                  type: 'text',
                  required: true,
                  admin: {
                    components: {
                      Field: '/components/admin/infobox/InfoboxKeyField#InfoboxKeyField',
                    },
                  },
                },
                { name: 'value', label: t.infoboxValue, type: 'textarea', required: true },
              ],
            },
            {
              name: 'infoboxFill',
              type: 'ui',
              admin: { components: { Field: '/components/admin/infobox/InfoboxFill#InfoboxFill' } },
            },
          ],
        },
        {
          label: t.tabs.classification,
          fields: [
            {
              name: 'primaryNode',
              label: t.primaryNode,
              type: 'relationship',
              relationTo: 'classification-nodes',
              required: true,
              index: true,
              filterOptions: approvedNodes,
              validate: newLinksMeet('classification-nodes', approvedNodes),
              admin: { description: t.primaryNodeHint },
            },
            {
              name: 'primaryDossier',
              label: ar.dossiers.article.primary,
              type: 'relationship',
              relationTo: 'dossiers',
              index: true,
              filterOptions: { status: { in: [...PRODUCTION_STATUSES] } },
              validate: newLinksMeet('dossiers', { status: { in: [...PRODUCTION_STATUSES] } }),
              admin: { description: ar.dossiers.article.primaryHint, allowCreate: false },
            },
            {
              name: 'relatedDossiers',
              label: ar.dossiers.article.related,
              type: 'relationship',
              relationTo: 'dossiers',
              hasMany: true,
              index: true,
              filterOptions: { status: { in: [...PUBLIC_DOSSIER_STATUSES] } },
              validate: newLinksMeet('dossiers', { status: { in: [...PUBLIC_DOSSIER_STATUSES] } }),
              admin: { description: ar.dossiers.article.relatedHint, allowCreate: false },
            },
            {
              name: 'crossLinks',
              label: t.crossLinks,
              labels: { singular: t.crossLink, plural: t.crossLinks },
              type: 'array',
              admin: { description: t.crossLinksHint },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'node',
                      label: t.node,
                      type: 'relationship',
                      relationTo: 'classification-nodes',
                      required: true,
                      index: true,
                      filterOptions: approvedNodes,
                      validate: newLinksMeet('classification-nodes', approvedNodes),
                    },
                    {
                      name: 'type',
                      label: t.linkType,
                      type: 'select',
                      required: true,
                      defaultValue: 'associative',
                      options: LINK_TYPES.map((value) => ({
                        value,
                        label: ar.tree.linkTypes[value],
                      })),
                    },
                  ],
                },
                { name: 'note', label: t.linkNote, type: 'text' },
              ],
            },
            {
              name: 'relations',
              label: t.relations,
              labels: { singular: t.relation, plural: t.relations },
              type: 'array',
              admin: { description: t.relationsHint },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'article',
                      label: ar.relations.article,
                      type: 'relationship',
                      relationTo: 'articles',
                      required: true,
                      index: true,
                      filterOptions: ({ id }) => {
                        const and: Where[] = [{ archived: { not_equals: true } }]
                        if (id != null) and.push({ id: { not_equals: id } })
                        return { and }
                      },
                      admin: { allowCreate: false },
                      // Payload's own check reads the linked article with the caller's
                      // access, which misses a draft when the scheduled-publish job acts
                      // for an editor; `checkRelations` checks the article itself.
                      validate: (value: unknown, { req }: { req: PayloadRequest }) =>
                        value != null || req.t('validation:required'),
                    },
                    {
                      name: 'type',
                      label: ar.relations.type,
                      type: 'select',
                      required: true,
                      defaultValue: 'related',
                      options: RELATION_TYPES.map((value) => ({
                        value,
                        label: ar.relations.types[value],
                      })),
                      admin: { description: ar.relations.typeHint },
                    },
                  ],
                },
                { name: 'note', label: ar.relations.note, type: 'text' },
              ],
            },
            {
              name: 'incomingRelations',
              type: 'ui',
              admin: {
                components: {
                  Field: '@/components/admin/articles/IncomingRelations#IncomingRelations',
                },
              },
            },
            { name: 'keywords', label: t.keywords, type: 'text', hasMany: true },
          ],
        },
        {
          label: t.tabs.sources,
          fields: [
            {
              name: 'authors',
              label: t.authors,
              type: 'relationship',
              relationTo: 'authors',
              hasMany: true,
              index: true,
              admin: { description: t.authorsHint },
            },
            {
              name: 'references',
              label: t.references,
              type: 'relationship',
              relationTo: 'references',
              hasMany: true,
              index: true,
              admin: { description: t.referencesHint },
            },
            // Derived from the body's figures and galleries (deriveBodyUses).
            {
              name: 'bodyMedia',
              type: 'relationship',
              relationTo: 'media',
              hasMany: true,
              index: true,
              access: { create: never, update: never },
              admin: { hidden: true },
            },
          ],
        },
        {
          label: t.tabs.review,
          fields: [
            {
              name: 'reviews',
              label: t.reviews,
              labels: { singular: t.review, plural: t.reviews },
              type: 'array',
              access: { read: reviewRecords, create: reviewRecords, update: reviewRecords },
              admin: { description: t.reviewsHint },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'kind',
                      label: t.reviewKind,
                      type: 'select',
                      required: true,
                      options: REVIEW_KINDS.map((value) => ({
                        value,
                        label: t.reviewKinds[value],
                      })),
                    },
                    {
                      name: 'completedAt',
                      label: t.reviewCompletedAt,
                      type: 'date',
                      required: true,
                      admin: { date: { pickerAppearance: 'dayOnly' } },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'reviewer',
                      label: t.reviewer,
                      type: 'relationship',
                      relationTo: 'users',
                      filterOptions: { active: { not_equals: false } },
                      validate: newLinksMeet('users', { active: { not_equals: false } }),
                    },
                    {
                      name: 'reviewerName',
                      label: t.reviewerName,
                      type: 'text',
                      admin: { description: t.reviewerNameHint },
                    },
                  ],
                },
                { name: 'note', label: t.reviewNote, type: 'textarea' },
                // The confidential report behind the record (P2-23), on this article.
                {
                  name: 'report',
                  label: t.reviewReport,
                  type: 'relationship',
                  relationTo: 'review-reports',
                  admin: { description: t.reviewReportHint, allowCreate: false },
                },
                {
                  name: 'credited',
                  label: t.reviewCredited,
                  type: 'checkbox',
                  defaultValue: false,
                  admin: { description: t.reviewCreditedHint },
                },
                {
                  name: 'recordedBy',
                  label: t.reviewRecordedBy,
                  type: 'relationship',
                  relationTo: 'users',
                  access: { create: never, update: never },
                  admin: { readOnly: true },
                },
              ],
            },
            {
              name: 'changelog',
              label: t.changelog,
              labels: { singular: t.changelogEntry, plural: t.changelog },
              type: 'array',
              access: { create: never, update: never },
              admin: { readOnly: true, description: t.changelogHint, initCollapsed: true },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'version', label: t.changeVersion, type: 'text', required: true },
                    { name: 'date', label: t.changeDate, type: 'date', required: true },
                    {
                      name: 'kind',
                      label: t.changeKind,
                      type: 'select',
                      required: true,
                      options: CHANGE_KINDS.map((value) => ({
                        value,
                        label: t.changeKinds[value],
                      })),
                    },
                  ],
                },
                { name: 'note', label: t.changeNote, type: 'text' },
                { name: 'reason', label: t.changeReason, type: 'textarea' },
              ],
            },
            {
              name: 'reviewException',
              label: t.reviewException,
              type: 'group',
              access: { read: editorsOnly, create: superAdminField, update: superAdminField },
              admin: { description: t.reviewExceptionHint },
              fields: [
                {
                  name: 'granted',
                  label: t.exceptionGranted,
                  type: 'checkbox',
                  defaultValue: false,
                },
                {
                  name: 'reason',
                  label: t.exceptionReason,
                  type: 'textarea',
                  admin: { condition: (_, sibling) => Boolean(sibling?.granted) },
                },
                {
                  name: 'grantedBy',
                  label: t.exceptionGrantedBy,
                  type: 'relationship',
                  relationTo: 'users',
                  admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.granted) },
                },
                {
                  name: 'grantedAt',
                  label: t.exceptionGrantedAt,
                  type: 'date',
                  admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.granted) },
                },
              ],
            },
          ],
        },
        {
          label: t.tabs.credits,
          description: t.creditsHint,
          fields: [
            {
              name: 'scientificEditor',
              label: t.scientificEditor,
              type: 'relationship',
              relationTo: 'users',
              // No filterOptions: Payload would re-check the stored editor with the saving
              // user's access to accounts, which another editor lacks. The hook checks it.
              access: { read: staffOnly, create: publishers, update: publishers },
              admin: { description: t.scientificEditorHint },
            },
            // Derived for the page: the editor's name, and the reviewers who consented.
            {
              name: 'scientificEditorName',
              type: 'text',
              access: { create: never, update: never },
              admin: { hidden: true },
            },
            {
              name: 'creditedReviewers',
              type: 'array',
              access: { create: never, update: never },
              admin: { hidden: true },
              fields: [
                { name: 'name', type: 'text', required: true },
                {
                  name: 'kind',
                  type: 'select',
                  required: true,
                  options: REVIEW_KINDS.map((value) => ({ value, label: t.reviewKinds[value] })),
                },
              ],
            },
            {
              name: 'disclosures',
              label: t.disclosures,
              type: 'group',
              fields: [
                {
                  name: 'coi',
                  label: t.coi,
                  type: 'radio',
                  options: COI_ANSWERS.map((value) => ({ value, label: t.coiAnswers[value] })),
                  admin: { description: t.coiHint, layout: 'vertical' },
                },
                {
                  name: 'coiStatement',
                  label: t.coiStatement,
                  type: 'textarea',
                  access: { read: coiPublic },
                  admin: {
                    description: t.coiStatementHint,
                    condition: (_, sibling) => sibling?.coi === 'declared',
                  },
                },
                {
                  name: 'aiUse',
                  label: t.aiUse,
                  type: 'radio',
                  options: AI_USES.map((value) => ({ value, label: t.aiUses[value] })),
                  admin: { description: t.aiUseHint, layout: 'vertical' },
                },
                {
                  name: 'aiTools',
                  label: t.aiTools,
                  type: 'text',
                  access: { read: staffOnly },
                  admin: {
                    description: t.aiDetailsHint,
                    condition: (_, sibling) => Boolean(sibling?.aiUse) && sibling.aiUse !== 'none',
                  },
                },
                {
                  name: 'aiPurpose',
                  label: t.aiPurpose,
                  type: 'textarea',
                  access: { read: staffOnly },
                  admin: {
                    description: t.aiDetailsHint,
                    condition: (_, sibling) => Boolean(sibling?.aiUse) && sibling.aiUse !== 'none',
                  },
                },
                {
                  name: 'aiStatement',
                  label: t.aiStatement,
                  type: 'textarea',
                  access: { read: aiPublic },
                  admin: {
                    description: t.aiStatementHint,
                    condition: (_, sibling) => sibling?.aiUse === 'substantial',
                  },
                },
              ],
            },
            {
              name: 'acknowledgements',
              label: t.acknowledgements,
              type: 'textarea',
              admin: { description: t.acknowledgementsHint },
            },
          ],
        },
        {
          label: t.tabs.checklist,
          fields: [
            // The sixteen items and where each stands (P2-21).
            {
              name: 'checklistStatus',
              type: 'ui',
              admin: {
                components: {
                  Field: '/components/admin/articles/ChecklistStatus#ChecklistStatus',
                },
              },
            },
            {
              name: 'checklist',
              label: ar.checklist.group,
              type: 'group',
              access: { read: staffOnly, create: publishers, update: publishers },
              admin: { description: ar.checklist.groupHint },
              fields: [
                ...ATTESTED_ITEMS.map((item) => ({
                  name: item,
                  label:
                    (ar.checklist.attest as Partial<Record<string, string>>)[item] ??
                    ar.checklist.items[item],
                  type: 'checkbox' as const,
                  defaultValue: false,
                })),
                {
                  name: 'signed',
                  label: ar.checklist.signed,
                  type: 'checkbox',
                  defaultValue: false,
                  admin: { description: ar.checklist.signedHint },
                },
                {
                  name: 'signedBy',
                  label: ar.checklist.signedBy,
                  type: 'relationship',
                  relationTo: 'users',
                  access: { create: never, update: never },
                  admin: { readOnly: true, condition: (_, sibling) => Boolean(sibling?.signedAt) },
                },
                {
                  name: 'signedAt',
                  label: ar.checklist.signedAt,
                  type: 'date',
                  access: { create: never, update: never },
                  admin: {
                    readOnly: true,
                    date: { pickerAppearance: 'dayAndTime' },
                    condition: (_, sibling) => Boolean(sibling?.signedAt),
                  },
                },
              ],
            },
          ],
        },
        {
          label: t.tabs.seo,
          fields: [
            {
              name: 'seo',
              type: 'group',
              fields: [
                {
                  name: 'title',
                  label: t.seoTitle,
                  type: 'text',
                  admin: { description: t.seoTitleHint },
                },
                {
                  name: 'description',
                  label: t.seoDescription,
                  type: 'textarea',
                  maxLength: 300,
                  admin: { description: t.seoDescriptionHint },
                },
                {
                  name: 'image',
                  label: t.seoImage,
                  type: 'upload',
                  relationTo: 'media',
                  filterOptions: approvedImages,
                  validate: newLinksMeet('media', approvedImages),
                  admin: { description: t.seoImageHint },
                },
              ],
            },
          ],
        },
      ],
    },
    // Sidebar.
    // Reviewers: send the draft to the supervising editor (shown to reviewers only).
    {
      name: 'revisionSubmit',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/revisions/SubmitRevision#SubmitRevision' },
      },
    },
    {
      // What the quality checklist still misses, before anything else in the sidebar (P6-08).
      name: 'checklistBrief',
      type: 'ui',
      admin: {
        position: 'sidebar',
        disableListColumn: true,
        components: { Field: '/components/admin/articles/ChecklistBrief#ChecklistBrief' },
      },
    },
    {
      name: 'level',
      label: t.level,
      type: 'select',
      options: LEVELS.map((value) => ({ value, label: ar.articleLevels[value] })),
      admin: { position: 'sidebar', description: t.levelHint },
    },
    {
      // Puts the level's minimum sections into an empty body (EditorialStandards).
      name: 'levelTemplate',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/components/admin/articles/LevelTemplate#LevelTemplate' },
      },
    },
    {
      name: 'stage',
      label: t.stage,
      type: 'select',
      options: STAGES.map((value) => ({ value, label: t.stages[value] })),
      defaultValue: 'draft',
      index: true,
      access: { create: publishers, update: publishers },
      admin: {
        position: 'sidebar',
        description: t.stageHint,
        components: { Cell: '/components/admin/articles/StageCell#StageCell' },
      },
    },
    // What the next publication of a published article changes; recorded in the changelog
    // and cleared by the publication.
    {
      name: 'correction',
      label: t.correction,
      type: 'group',
      access: { create: publishers, update: publishers },
      admin: {
        position: 'sidebar',
        description: t.correctionHint,
        condition: (data) => Boolean(data?.publishedAt),
      },
      fields: [
        {
          name: 'kind',
          label: t.correctionKind,
          type: 'radio',
          defaultValue: 'minor',
          options: CORRECTION_KINDS.map((value) => ({ value, label: t.correctionKinds[value] })),
        },
        {
          name: 'note',
          label: t.correctionNote,
          type: 'text',
          admin: { description: t.correctionNoteHint },
        },
        {
          name: 'reason',
          label: t.correctionReason,
          type: 'textarea',
          admin: {
            description: t.correctionReasonHint,
            condition: (_, sibling) => sibling?.kind === 'substantial',
          },
        },
      ],
    },
    {
      // Set once or worked out by the system: out of the way until someone needs them (P6-08).
      type: 'collapsible',
      label: t.moreDetails,
      admin: { position: 'sidebar', initCollapsed: true },
      fields: [
        {
          name: 'slug',
          label: t.slug,
          type: 'text',
          unique: true,
          index: true,
          admin: { description: t.slugHint },
        },
        {
          name: 'code',
          label: t.code,
          type: 'text',
          unique: true,
          index: true,
          access: { create: never, update: never },
          admin: { readOnly: true, description: t.codeHint, condition: saved },
        },
        // Derived on each publication (enforceArticle).
        {
          name: 'versionNumber',
          label: t.versionNumber,
          type: 'text',
          index: true,
          access: { create: never, update: never },
          admin: {
            readOnly: true,
            description: t.versionNumberHint,
            condition: (data) => Boolean(data?.versionNumber),
          },
        },
        // Derived from the recorded reviews (enforceArticle): what the article page declares.
        {
          name: 'reviewLevel',
          label: t.reviewLevel,
          type: 'select',
          options: REVIEW_LEVELS.map((value) => ({ value, label: t.reviewLevels[value] })),
          defaultValue: 'none',
          access: { create: never, update: never },
          admin: { readOnly: true, description: t.reviewLevelHint },
        },
        // Derived by the hook.
        {
          name: 'publishedAt',
          label: t.publishedAt,
          type: 'date',
          index: true,
          access: { create: never, update: never },
          admin: {
            readOnly: true,
            condition: (data) => Boolean(data?.publishedAt),
          },
        },
        {
          name: 'reviewedAt',
          label: t.reviewedAt,
          type: 'date',
          admin: { date: { pickerAppearance: 'dayOnly' } },
        },
        {
          name: 'reviewDueAt',
          label: t.reviewDueAt,
          type: 'date',
          index: true,
          admin: {
            description: t.reviewDueAtHint,
            date: { pickerAppearance: 'dayOnly' },
          },
        },
        {
          name: 'featured',
          label: t.featured,
          access: { create: publishers, update: publishers },
          type: 'checkbox',
          defaultValue: false,
          index: true,
        },
        {
          name: 'featuredOrder',
          label: t.featuredOrder,
          access: { create: publishers, update: publishers },
          type: 'number',
          min: 0,
          admin: {
            description: t.featuredOrderHint,
            condition: (data) => Boolean(data?.featured),
          },
        },
        {
          name: 'featuredUntil',
          label: t.featuredUntil,
          access: { create: publishers, update: publishers },
          type: 'date',
          admin: {
            description: t.featuredUntilHint,
            date: { pickerAppearance: 'dayOnly' },
            condition: (data) => Boolean(data?.featured),
          },
        },
        {
          name: 'archived',
          label: t.archived,
          access: { create: publishers, update: publishers },
          type: 'checkbox',
          defaultValue: false,
          index: true,
          admin: { description: t.archivedHint },
        },
        {
          name: 'mergedInto',
          label: t.mergedInto,
          type: 'relationship',
          relationTo: 'articles',
          access: { create: publishers, update: publishers },
          filterOptions: ({ id }) => {
            const and: Where[] = [
              { _status: { equals: 'published' } },
              { archived: { not_equals: true } },
            ]
            if (id) and.push({ id: { not_equals: id } })
            return { and }
          },
          admin: {
            allowCreate: false,
            description: t.mergedIntoHint,
            condition: (data) => Boolean(data?.archived),
          },
        },
      ],
    },
    {
      name: 'titleKey',
      type: 'text',
      index: true,
      access: { create: never, update: never },
      admin: { hidden: true },
    },
    {
      name: 'latestNode',
      type: 'relationship',
      relationTo: 'classification-nodes',
      index: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
    {
      name: 'lastEditedBy',
      type: 'relationship',
      relationTo: 'users',
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
    {
      name: 'pendingReviewers',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: { create: never, update: never, read: staffOnly },
      admin: { hidden: true },
    },
  ],
}
