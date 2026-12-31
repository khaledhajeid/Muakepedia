import type { PayloadRequest, TaskConfig, Where } from 'payload'

import { relationId } from '@/access/roles'
import { LINK_CHECKS_SLUG } from '@/links/check'
import { PUBLIC_ARTICLES } from '@/lib/publicArticles'
import { every } from '@/lib/schedule'
import type { Article, Concept, QualitySample, Term } from '@/payload-types'
import { PUBLIC_CONCEPT_STATUSES } from '@/terminology/rules'

import { loadStandards } from './load'
import { checkArticle } from './loadChecklist'
import { draw, drawArticles, quarterOf } from './sample'
import type { ARTICLE_FINDINGS, TERM_FINDINGS } from './sampleChecks'
import { ARTICLE_LEVELS } from './standards'

export const QUALITY_SAMPLES_SLUG = 'quality-samples' as const

type ArticleRow = NonNullable<QualitySample['articles']>[number]
type TermRow = NonNullable<QualitySample['terms']>[number]

const ids = (values: unknown[] | null | undefined) =>
  (values ?? []).map((v) => relationId(v as never)).filter((id): id is number => id != null)

/** Whether a link known to be broken is cited by any of these, or stands in the article's text. */
async function hasBrokenLinks(req: PayloadRequest, references: number[], article?: number) {
  const uses: Where[] = [
    ...(references.length ? [{ references: { in: references } }] : []),
    ...(article != null ? [{ articles: { in: [article] } }] : []),
  ]
  if (!uses.length) return false
  const { totalDocs } = await req.payload.count({
    collection: LINK_CHECKS_SLUG,
    where: { and: [{ status: { equals: 'broken' } }, { or: uses }] },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0
}

async function articleRow(req: PayloadRequest, id: number, now: Date): Promise<ArticleRow> {
  const doc = (await req.payload.findByID({
    collection: 'articles',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Article
  const findings: (typeof ARTICLE_FINDINGS)[number][] = (await checkArticle(req, doc))
    .filter((r) => !r.ok)
    .map((r) => r.item)
  if (await hasBrokenLinks(req, ids(doc.references), id)) findings.push('brokenLinks')
  if (doc.reviewDueAt && doc.reviewDueAt < now.toISOString()) findings.push('reviewOverdue')
  return {
    article: id,
    code: doc.code,
    title: doc.titleAr,
    level: doc.level,
    version: doc.versionNumber,
    findings,
  }
}

async function termRow(req: PayloadRequest, id: number): Promise<TermRow> {
  const doc = (await req.payload.findByID({
    collection: 'terms',
    id,
    depth: 1,
    overrideAccess: true,
    req,
  })) as Term
  const concept = typeof doc.concept === 'object' ? (doc.concept as Concept) : null
  const sources = ids(doc.sources)
  const definition = relationId(concept?.definitionSource ?? null)
  const findings: (typeof TERM_FINDINGS)[number][] = []
  if (!sources.length) findings.push('sources')
  if (!concept?.definition?.trim() || (definition == null && !concept.teamAuthored)) {
    findings.push('definition')
  }
  if (doc.status !== 'documented' && !doc.verification?.secondCheck) findings.push('secondCheck')
  if (await hasBrokenLinks(req, definition == null ? sources : [...sources, definition])) {
    findings.push('brokenLinks')
  }
  return { term: id, code: doc.code, title: doc.text, findings }
}

/** Draws a quarter's sample from everything readers can see now; null when there is nothing. */
export async function drawSample(req: PayloadRequest, now = new Date()) {
  const [articles, terms, standards] = await Promise.all([
    req.payload.find({
      collection: 'articles',
      where: PUBLIC_ARTICLES,
      pagination: false,
      depth: 0,
      select: { level: true },
      overrideAccess: true,
      req,
    }),
    req.payload.find({
      collection: 'terms',
      where: { 'concept.status': { in: [...PUBLIC_CONCEPT_STATUSES] } },
      pagination: false,
      depth: 0,
      select: { code: true },
      overrideAccess: true,
      req,
    }),
    loadStandards(req.payload, req),
  ])
  if (!articles.docs.length && !terms.docs.length) return null
  const sampled = ARTICLE_LEVELS.filter((l) => standards.levels[l].annualSample)
  const articleRows: ArticleRow[] = []
  for (const { id } of drawArticles(articles.docs, standards.sample.articles, sampled)) {
    articleRows.push(await articleRow(req, id, now))
  }
  const termRows: TermRow[] = []
  for (const { id } of draw(terms.docs, standards.sample.terms)) {
    termRows.push(await termRow(req, id))
  }
  return {
    period: quarterOf(now),
    drawnAt: now.toISOString(),
    articlesTotal: articles.docs.length,
    termsTotal: terms.docs.length,
    articles: articleRows,
    terms: termRows,
  }
}

/** Opens the quarter's report, unless the Super Admin already has or nothing is published. */
export async function openQuarterlySample(req: PayloadRequest, now = new Date()) {
  const { totalDocs } = await req.payload.count({
    collection: QUALITY_SAMPLES_SLUG,
    where: { period: { equals: quarterOf(now) } },
    overrideAccess: true,
    req,
  })
  if (totalDocs) return null
  const sample = await drawSample(req, now)
  if (!sample) return null
  return req.payload.create({
    collection: QUALITY_SAMPLES_SLUG,
    data: sample as never,
    context: { sample },
    overrideAccess: true,
    req,
  })
}

/** On the first day of each quarter, after that night's link check. */
export const drawSampleTask: TaskConfig<{ input: object; output: { opened: boolean } }> = {
  slug: 'drawQualitySample',
  schedule: every('0 5 1 1,4,7,10 *'),
  retries: 2,
  handler: async ({ req }) => ({ output: { opened: (await openQuarterlySample(req)) != null } }),
}
