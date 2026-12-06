import '@citation-js/plugin-bibtex'
import '@citation-js/plugin-ris'

import { Cite } from '@citation-js/core'

import {
  type Contributor,
  type DetailField,
  normalizeDoi,
  normalizeIsbn,
  normalizeIssn,
  REFERENCE_LANGUAGES,
  REFERENCE_TYPES,
  type ReferenceInput,
  type ReferenceType,
  TYPE_DETAILS,
  validDate,
} from '@/lib/csl'

/*
 * Reference import (P2-09): a pasted DOI, BibTeX entry or RIS record becomes the References
 * form's fields, for the editor to check and save. Every source is first read as CSL-JSON
 * (citation-js for BibTeX/RIS, ./doi.ts for DOIs), then mapped by `fromCsl` onto the
 * collection's structured fields; nothing is saved here.
 *
 * Pasted text is only ever parsed with an explicit format, never handed to citation-js's
 * type detection, which would fetch URLs and Wikidata ids from the server.
 */

/** Longest paste accepted: a long BibTeX entry with its abstract fits easily. */
export const IMPORT_MAX_CHARS = 20_000
const TEXT_MAX_CHARS = 1000

export type ImportKind = 'doi' | 'bibtex' | 'ris'

export type ImportError =
  'empty' | 'tooLong' | 'unrecognized' | 'parse' | 'many' | 'doiNotFound' | 'doiUnavailable'

/** What the editor should check after an import. */
export type ImportWarning = 'type' | 'title'

export type Imported = { data: ReferenceInput; warnings: ImportWarning[] }

/** A CSL-JSON item as found in the wild: every field optional, any shape. */
export type LooseCsl = Record<string, unknown>

/** What the pasted text is, or null. */
export function detectImport(input: string): ImportKind | null {
  const text = input.trim()
  if (!text) return null
  if (/^@\s*[a-z]+\s*[{(]/i.test(text)) return 'bibtex'
  if (/^TY {2}- /m.test(text)) return 'ris'
  if (!/\s/.test(text) && normalizeDoi(text)) return 'doi'
  return null
}

const FORCE_TYPE: Record<Exclude<ImportKind, 'doi'>, string> = {
  bibtex: '@biblatex/text',
  ris: '@ris/file',
}

/** The CSL items in pasted BibTeX or RIS; throws on text the parser can't read. */
export function parseCitationText(text: string, kind: 'bibtex' | 'ris'): LooseCsl[] {
  const cite = new Cite(text, {
    forceType: FORCE_TYPE[kind],
    generateGraph: false,
    strict: false,
    maxChainLength: 10,
    target: '@csl/list+object',
  })
  return cite.data as LooseCsl[]
}

/* Values ------------------------------------------------------------------------------- */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** Plain text from a value: first of a list, entities decoded, tags and angle brackets removed, one line. */
export function clean(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value
  if (typeof first !== 'string' && typeof first !== 'number') return undefined
  // Entities are decoded before tags are stripped, so an encoded tag can't survive as one.
  const decoded = String(first).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1))
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match
    }
    return ENTITIES[code.toLowerCase()] ?? match
  })
  // Strip tags until none is left (one pass could join `<scr<b>ipt>` into a new tag), then
  // drop any stray angle bracket.
  let stripped = decoded
  let previous: string
  do {
    previous = stripped
    stripped = stripped.replace(/<[^<>]*>/g, '')
  } while (stripped !== previous)
  const text = stripped.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
  return text ? text.slice(0, TEXT_MAX_CHARS) : undefined
}

const CSL_TYPES: Record<string, ReferenceType> = {
  ...Object.fromEntries(REFERENCE_TYPES.map((t) => [t, t])),
  'entry-dictionary': 'entry-encyclopedia',
  entry: 'entry-encyclopedia',
  'post-weblog': 'webpage',
  post: 'webpage',
  standard: 'report',
  software: 'dataset',
  classic: 'book',
}

/** The collection's type for a CSL type; `guessed` when it had to fall back. */
function referenceType(item: LooseCsl): { type: ReferenceType; guessed: boolean } {
  const raw = typeof item.type === 'string' ? item.type : ''
  if (CSL_TYPES[raw]) return { type: CSL_TYPES[raw], guessed: false }
  // A CSL `article` is a preprint or working paper: in a journal if it names one.
  if (raw === 'article') {
    return { type: clean(item['container-title']) ? 'article-journal' : 'report', guessed: true }
  }
  return { type: clean(item['container-title']) ? 'chapter' : 'book', guessed: true }
}

function contributor(name: unknown, role: Contributor['role']): Contributor | null {
  if (!name || typeof name !== 'object') return null
  const n = name as Record<string, unknown>
  const family = clean([n['non-dropping-particle'], n.family].map(clean).filter(Boolean).join(' '))
  const given = clean([n.given, n['dropping-particle']].map(clean).filter(Boolean).join(' '))
  if (family) return { role, kind: 'person', family, given: given ?? null }
  const literal = clean(n.literal) ?? clean(n.name)
  if (literal) return { role, kind: 'organization', name: literal }
  return given ? { role, kind: 'person', family: given, given: null } : null
}

const ROLES = ['author', 'editor', 'translator'] as const

/** CSL date parts as year, month and day, dropping parts the calendar doesn't have. */
function issued(value: unknown): Pick<ReferenceInput, 'year' | 'month' | 'day'> {
  const date = (value ?? {}) as { 'date-parts'?: unknown; raw?: unknown; literal?: unknown }
  const parts = Array.isArray(date['date-parts']) ? date['date-parts'][0] : undefined
  const [first, month, day] = (Array.isArray(parts) ? parts : []).map((p) => Number(p))
  const found = /\b(\d{4})\b/.exec(String(date.raw ?? date.literal ?? ''))
  const year = Number.isInteger(first) ? first : found ? Number(found[1]) : NaN
  const latest = new Date().getUTCFullYear() + 1
  if (!Number.isInteger(year) || year! < 1 || year! > latest) return {}
  if (!Number.isInteger(month) || !validDate(year!, month)) return { year }
  if (!Number.isInteger(day) || !validDate(year!, month, day)) return { year, month }
  return { year, month, day }
}

/** The first identifier in a list (`978…, 978…`) that passes its check. */
function firstValid(value: unknown, normalize: (v: string) => string | null): string | null {
  const values = (Array.isArray(value) ? value : [value]).flatMap((v) =>
    typeof v === 'string' ? v.split(/[,;\s]+/) : [],
  )
  for (const v of values) {
    const ok = v && normalize(v)
    if (ok) return ok
  }
  return null
}

const httpUrl = (value: unknown): string | null => {
  const text = clean(value)
  if (!text) return null
  try {
    const url = new URL(text)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

const ARABIC_SCRIPT = /[؀-ۿ]/

function language(item: LooseCsl, title: string): string | null {
  const lang = clean(item.language)?.toLowerCase().split(/[-_]/)[0]
  if (lang && (REFERENCE_LANGUAGES as readonly string[]).includes(lang)) return lang
  return ARABIC_SCRIPT.test(title) ? 'ar' : null
}

const CSL_KEYS: Record<DetailField, string> = {
  containerTitle: 'container-title',
  collectionTitle: 'collection-title',
  collectionNumber: 'collection-number',
  publisher: 'publisher',
  publisherPlace: 'publisher-place',
  edition: 'edition',
  volume: 'volume',
  issue: 'issue',
  number: 'number',
  page: 'page',
  numberOfPages: 'number-of-pages',
  genre: 'genre',
  archive: 'archive',
  archiveLocation: 'archive_location',
}

/** The References form's fields for a CSL item, only those its type uses. */
export function fromCsl(item: LooseCsl): Imported {
  const warnings: ImportWarning[] = []
  const { type, guessed } = referenceType(item)
  if (guessed) warnings.push('type')

  const title = clean(item.title) ?? ''
  if (!title) warnings.push('title')
  const data: ReferenceInput = { type, title, language: language(item, title) }

  data.contributors = ROLES.flatMap((role) =>
    (Array.isArray(item[role]) ? (item[role] as unknown[]) : [])
      .map((n) => contributor(n, role))
      .filter((c): c is Contributor => c !== null),
  )
  Object.assign(data, issued(item.issued))

  for (const field of TYPE_DETAILS[type]) {
    const value = clean(item[CSL_KEYS[field]])
    if (value) data[field] = field === 'page' ? value.replace(/\s*[-‐‑–—]+\s*/g, '–') : value
  }

  const doi = typeof item.DOI === 'string' ? normalizeDoi(item.DOI) : null
  data.doi = doi
  data.isbn = firstValid(item.ISBN, normalizeIsbn)
  data.issn = firstValid(item.ISSN, normalizeIssn)
  const url = httpUrl(item.URL)
  // A DOI is cited through doi.org; a URL that only points there adds nothing.
  data.url = url && !(doi && /^https?:\/\/(dx\.)?doi\.org\//i.test(url)) ? url : null
  if (data.url && type === 'webpage') {
    const { year, month, day } = issued(item.accessed)
    if (year && month && day) {
      data.accessed = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }
  return { data, warnings }
}

/* Crossref ------------------------------------------------------------------------------ */

const CROSSREF_TYPES: Record<string, string> = {
  'journal-article': 'article-journal',
  'journal-issue': 'article-journal',
  'book-chapter': 'chapter',
  'book-section': 'chapter',
  'book-part': 'chapter',
  'book-track': 'chapter',
  'proceedings-article': 'paper-conference',
  book: 'book',
  monograph: 'book',
  'edited-book': 'book',
  'reference-book': 'book',
  'book-set': 'book',
  'reference-entry': 'entry-encyclopedia',
  dissertation: 'thesis',
  report: 'report',
  'report-component': 'report',
  standard: 'report',
  dataset: 'dataset',
  'posted-content': 'article',
}

/** Kinds of container where Crossref lists the series before the book's own title. */
const IN_BOOK = new Set(['chapter', 'entry-encyclopedia', 'paper-conference'])

/**
 * A Crossref REST `work` (https://api.crossref.org/swagger-ui/index.html) as CSL-JSON.
 * Titles come as lists; for chapters the last container title is the book, a first one the
 * series.
 */
export function crossrefToCsl(work: LooseCsl): LooseCsl {
  const type = CROSSREF_TYPES[String(work.type)] ?? String(work.type ?? '')
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : [v]).map(clean).filter((s): s is string => Boolean(s))
  const [title] = list(work.title)
  const [subtitle] = list(work.subtitle)
  const containers = list(work['container-title'])
  const inBook = IN_BOOK.has(type)
  const hasYear = (date: unknown) => {
    const parts = (date as { 'date-parts'?: unknown[][] } | undefined)?.['date-parts']?.[0]
    return Array.isArray(parts) && parts[0] != null
  }
  const issuedDate = [work.issued, work['published-print'], work['published-online']].find(hasYear)
  const [institution] = Array.isArray(work.institution) ? work.institution : []
  return {
    type,
    title: title && subtitle && !title.includes(subtitle) ? `${title}: ${subtitle}` : title,
    author: work.author,
    editor: work.editor,
    translator: work.translator,
    issued: issuedDate,
    'container-title': inBook ? containers.at(-1) : containers[0],
    'collection-title': inBook && containers.length > 1 ? containers[0] : undefined,
    publisher:
      type === 'thesis'
        ? (clean((institution as LooseCsl)?.name) ?? work.publisher)
        : work.publisher,
    'publisher-place': work['publisher-location'],
    edition: work['edition-number'],
    volume: work.volume,
    issue: work.issue,
    page: work.page,
    genre: type === 'article' ? 'Preprint' : undefined,
    language: work.language,
    DOI: work.DOI,
    ISBN: work.ISBN,
    ISSN: work.ISSN,
    URL: work.URL,
  }
}
