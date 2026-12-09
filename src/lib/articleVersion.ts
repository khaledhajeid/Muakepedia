import { createLocalReq, type Payload } from 'payload'

import { parseVersion, isNotice } from '@/editorial/versions'
import { ARTICLE_CODE } from '@/lib/articleCode'
import { type ArticleView, loadArticleView } from '@/lib/articleView'
import { decodeSegment } from '@/lib/publicPaths'
import type { Article } from '@/payload-types'

type ChangelogEntry = NonNullable<Article['changelog']>[number]

export type FixedVersion = ArticleView & {
  /** The version's text and fields, without anything only staff may read. */
  article: Article
  version: string
  /** When this version was published. */
  publishedOn: string | null
  /** The live article's version: the one readers get at its address. */
  current: string
  /** Correction notices published after this version (Doc 2 §9.1), oldest first. */
  laterNotices: ChangelogEntry[]
}

/** Fields of a version that readers never see (review records, staff bookkeeping). */
const STAFF_ONLY = [
  'reviews',
  'reviewException',
  'correction',
  'pendingReviewers',
  'lastEditedBy',
  'createdBy',
  'latestNode',
] as const

/**
 * A published version of a live article, fixed and citable (P2-19; SEP-style archived
 * versions): `/a/MAA-000123/v/2.0`. Only an article readers can see now (published, not
 * archived) shows its versions; staff-only fields are dropped, and everything the body
 * points to is read as a visitor, so a version never shows what the public could not read.
 */
export async function loadArticleVersion(
  payload: Payload,
  rawCode: string,
  rawVersion: string,
): Promise<FixedVersion | null> {
  const code = decodeSegment(rawCode)?.toUpperCase()
  const version = decodeSegment(rawVersion)
  if (!code || !ARTICLE_CODE.test(code) || !version || !parseVersion(version)) return null

  // As a visitor: the public sees published, unarchived articles only.
  const req = await createLocalReq({}, payload)
  const { docs } = await payload.find({
    collection: 'articles',
    where: { code: { equals: code } },
    limit: 1,
    depth: 0,
    overrideAccess: false,
    req,
  })
  const live = docs[0]
  if (!live || live._status !== 'published' || live.archived) return null

  // Version documents are staff-only; this reads the one published version asked for.
  const found = await payload.findVersions({
    collection: 'articles',
    where: {
      and: [
        { parent: { equals: live.id } },
        { 'version._status': { equals: 'published' } },
        { 'version.versionNumber': { equals: version } },
      ],
    },
    sort: '-updatedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0]?.version as Article | undefined
  if (!doc) return null
  const article = { ...doc, id: live.id } as Article
  for (const key of STAFF_ONLY) delete (article as Partial<Article>)[key]

  const changelog = live.changelog ?? []
  const index = changelog.findIndex((e) => e.version === version)
  const view = await loadArticleView(payload, article, req)
  return {
    ...view,
    article,
    version,
    publishedOn: index >= 0 ? changelog[index].date : (found.docs[0]?.updatedAt ?? null),
    current: live.versionNumber ?? version,
    laterNotices: index >= 0 ? changelog.slice(index + 1).filter((e) => isNotice(e.kind)) : [],
  }
}
