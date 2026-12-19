import { type LexicalNode, walkBody } from '@/lib/body/outline'
import { publicPaths } from '@/lib/publicPaths'

import type { SearchKind } from './config'
import { fold, stemsOf } from './fold'
import { NO_SYNONYMS, type SynonymMatcher } from './synonyms'

/*
 * Index documents, built from what a visitor reads (the loaders in `./load` do the reading).
 * Pure, so the unit tests pin the shape the search page (P3-13) relies on.
 */

export type SearchDocument = {
  /** `article-12`, `concept-3`, `node-7`. */
  id: string
  kind: SearchKind
  code: string
  href: string
  title: string
  titleEn: string | null
  summary: string | null
  /** L1 and L2 codes of the placement, for the facets. */
  domain: string | null
  field: string | null
  /** The whole placement chain, domain first. */
  nodes: string[]
  /** Article level (A–D); null for other kinds. */
  level: string | null
  /** Unix seconds; null for other kinds. */
  publishedAt: number | null
  s_title: string
  s_names: string
  s_summary: string
  s_body: string
  s_stems: string
  /** Other names of the terms the entry mentions (`./synonyms`). */
  s_syn: string
}

export const docId = (kind: SearchKind, id: number | string) => `${kind}-${id}`

/** Body attributes are cut here: Meilisearch only indexes the first 65,535 words anyway. */
const MAX_BODY_CHARS = 200_000

/** Element types after which the next text starts a new word. */
const BLOCKS = new Set([
  'paragraph',
  'heading',
  'quote',
  'list',
  'listitem',
  'table',
  'tablerow',
  'tablecell',
  'linebreak',
  'tab',
  'block',
  'inlineBlock',
  'horizontalrule',
])

/** The text of a rich-text body, footnotes and captions included, word boundaries kept. */
export function bodyText(state: unknown): string {
  const parts: string[] = []
  walkBody(state, (node: LexicalNode) => {
    if (typeof node.text === 'string') parts.push(node.text)
    else if (node.type && BLOCKS.has(node.type)) parts.push(' ')
  })
  return parts.join('').replace(/\s+/g, ' ').trim().slice(0, MAX_BODY_CHARS)
}

const clean = (values: (string | null | undefined)[]): string[] => [
  ...new Set(values.map((v) => v?.replace(/\s+/g, ' ').trim()).filter((v): v is string => !!v)),
]

type Placement = { codes: string[] }

const placementFields = ({ codes }: Placement) => ({
  domain: codes[0] ?? null,
  field: codes[1] ?? null,
  nodes: codes,
})

function searchable(
  input: { title: string; names: string[]; summary: string; body: string },
  synonyms: SynonymMatcher,
) {
  const s_title = fold(input.title)
  const s_names = fold(input.names.join(' · '))
  const s_summary = fold(input.summary)
  const s_body = fold(input.body)
  const all = [s_title, s_names, s_summary, s_body].join(' . ')
  return { s_title, s_names, s_summary, s_body, s_stems: stemsOf(all), s_syn: synonyms.expand(all) }
}

export type ArticleInput = {
  id: number
  code: string
  slug: string
  titleAr: string
  titleEn?: string | null
  summary?: string | null
  keywords?: string[] | null
  body?: unknown
  level?: string | null
  publishedAt?: string | null
  placement: Placement
}

export function articleDocument(a: ArticleInput, synonyms = NO_SYNONYMS): SearchDocument {
  const summary = a.summary?.trim() || null
  const published = a.publishedAt ? Date.parse(a.publishedAt) : NaN
  return {
    id: docId('article', a.id),
    kind: 'article',
    code: a.code,
    href: publicPaths.article(a.slug),
    title: a.titleAr,
    titleEn: a.titleEn?.trim() || null,
    summary,
    ...placementFields(a.placement),
    level: a.level ?? null,
    publishedAt: Number.isNaN(published) ? null : Math.floor(published / 1000),
    ...searchable(
      {
        title: a.titleAr,
        names: clean([a.titleEn, ...(a.keywords ?? [])]),
        summary: summary ?? '',
        body: bodyText(a.body),
      },
      synonyms,
    ),
  }
}

export type ConceptInput = {
  id: number
  code: string
  nameAr: string
  definition?: string | null
  scopeNote?: string | null
  /** The concept's public terms: Arabic, original-language and abbreviations. */
  terms: { text: string; form: string; usage: string }[]
  placement: Placement
}

export function conceptDocument(c: ConceptInput, synonyms = NO_SYNONYMS): SearchDocument {
  const original = c.terms.find((t) => t.form === 'original' && t.usage === 'preferred')
  return {
    id: docId('concept', c.id),
    kind: 'concept',
    code: c.code,
    href: publicPaths.concept(c.code),
    title: c.nameAr,
    titleEn: original?.text ?? null,
    summary: c.definition?.trim() || null,
    ...placementFields(c.placement),
    level: null,
    publishedAt: null,
    ...searchable(
      {
        title: c.nameAr,
        names: clean(c.terms.map((t) => t.text)).filter((t) => t !== c.nameAr),
        summary: c.definition ?? '',
        body: c.scopeNote ?? '',
      },
      synonyms,
    ),
  }
}

export type NodeInput = {
  id: number
  code: string
  nameAr: string
  nameEn: string
  synonymsAr: string[]
  alternatesEn: string[]
  definition?: string | null
  scope?: string | null
  /** Its own chain, itself last. */
  placement: Placement
}

export function nodeDocument(n: NodeInput, synonyms = NO_SYNONYMS): SearchDocument {
  return {
    id: docId('node', n.id),
    kind: 'node',
    code: n.code,
    href: publicPaths.node(n.code),
    title: n.nameAr,
    titleEn: n.nameEn,
    summary: n.definition?.trim() || null,
    ...placementFields(n.placement),
    level: null,
    publishedAt: null,
    ...searchable(
      {
        title: n.nameAr,
        names: clean([n.nameEn, ...n.synonymsAr, ...n.alternatesEn]),
        summary: n.definition ?? '',
        body: n.scope ?? '',
      },
      synonyms,
    ),
  }
}
