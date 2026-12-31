/**
 * Bibliographic references as CSL-JSON (https://citeproc-js.readthedocs.io/en/latest/csl-json/markup.html),
 * the input format of citation-js / citeproc for "Cite this article" and the bibliography
 * (docs/PLAN.md §3.5, §7). The References collection stores structured fields for editing
 * and derives its CSL item from them with `toCsl`.
 */

/** The CSL item types the encyclopedia cites, in the order editors pick from. */
export const REFERENCE_TYPES = [
  'book',
  'chapter',
  'article-journal',
  'paper-conference',
  'thesis',
  'report',
  'entry-encyclopedia',
  'article-newspaper',
  'article-magazine',
  'webpage',
  'dataset',
  'manuscript',
] as const
export type ReferenceType = (typeof REFERENCE_TYPES)[number]

export const CONTRIBUTOR_ROLES = ['author', 'editor', 'translator'] as const
export type ContributorRole = (typeof CONTRIBUTOR_ROLES)[number]

/** Languages offered for a reference (BCP 47); anything else is left unset. */
export const REFERENCE_LANGUAGES = ['ar', 'en', 'fr', 'de', 'es', 'tr', 'fa'] as const

/** Publication details that depend on the type, by their field names in the collection. */
export const DETAIL_FIELDS = [
  'containerTitle',
  'collectionTitle',
  'collectionNumber',
  'publisher',
  'publisherPlace',
  'edition',
  'volume',
  'issue',
  'number',
  'page',
  'numberOfPages',
  'genre',
  'archive',
  'archiveLocation',
] as const
export type DetailField = (typeof DETAIL_FIELDS)[number]

const BOOKISH: DetailField[] = ['publisher', 'publisherPlace', 'edition']

/** Which publication details each type uses; the rest are hidden and left out of CSL. */
export const TYPE_DETAILS: Record<ReferenceType, readonly DetailField[]> = {
  book: [...BOOKISH, 'volume', 'numberOfPages', 'collectionTitle', 'collectionNumber'],
  chapter: ['containerTitle', ...BOOKISH, 'volume', 'page', 'collectionTitle', 'collectionNumber'],
  'article-journal': ['containerTitle', 'volume', 'issue', 'page'],
  'paper-conference': ['containerTitle', 'publisher', 'publisherPlace', 'page'],
  thesis: ['genre', 'publisher', 'publisherPlace', 'numberOfPages'],
  report: ['publisher', 'publisherPlace', 'number', 'collectionTitle', 'genre'],
  'entry-encyclopedia': ['containerTitle', ...BOOKISH, 'volume', 'page'],
  'article-newspaper': ['containerTitle', 'publisherPlace', 'page'],
  'article-magazine': ['containerTitle', 'volume', 'issue', 'page'],
  webpage: ['containerTitle'],
  dataset: ['publisher', 'number', 'genre'],
  manuscript: ['genre', 'archive', 'archiveLocation', 'publisherPlace'],
}

/** Details a type can't be cited without (besides the title). */
export const TYPE_REQUIRED: Partial<Record<ReferenceType, readonly DetailField[]>> = {
  chapter: ['containerTitle'],
  'article-journal': ['containerTitle'],
  'paper-conference': ['containerTitle'],
  'entry-encyclopedia': ['containerTitle'],
  'article-newspaper': ['containerTitle'],
  'article-magazine': ['containerTitle'],
}

/** Types cited by their address: a URL is required. */
export const URL_REQUIRED: readonly ReferenceType[] = ['webpage']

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

export type Contributor = {
  role?: ContributorRole | null
  kind?: 'person' | 'organization' | null
  family?: string | null
  given?: string | null
  name?: string | null
}

export type ReferenceInput = {
  type?: ReferenceType | null
  title?: string | null
  contributors?: Contributor[] | null
  year?: number | null
  month?: number | null
  day?: number | null
  language?: string | null
  doi?: string | null
  isbn?: string | null
  issn?: string | null
  url?: string | null
  accessed?: string | null
  /** A copy in a web archive (Doc 2 §5.2 item 5), for pages that may change or vanish. */
  archiveUrl?: string | null
  /** The periodic check found the address gone (src/links). */
  urlDead?: boolean | null
  note?: string | null
} & { [K in DetailField]?: string | null }

/**
 * Source tiers (Doc 2 §5.1, table 4): 1 peer-reviewed research, official standards and
 * reports, academic books (the basis for core claims); 2 reviews, specialised refereed
 * encyclopedias, refereed proceedings (context; cite the original when possible); 3 science
 * journalism, institutions' sites, expert interviews (context and recent developments, never
 * alone for a core claim). Anonymous sites, social media and unverifiable machine-generated
 * text are not sources at all, and general encyclopedias aren't either.
 */
export const SOURCE_TIERS = ['1', '2', '3'] as const
export type SourceTier = (typeof SOURCE_TIERS)[number]

export type CslName = { family?: string; given?: string; literal?: string }
export type CslDate = { 'date-parts': [number, ...number[]][] }
export type CslItem = {
  type: ReferenceType
  title: string
  language?: string
  issued?: CslDate
  accessed?: CslDate
  author?: CslName[]
  editor?: CslName[]
  translator?: CslName[]
  DOI?: string
  ISBN?: string
  ISSN?: string
  URL?: string
  note?: string
  /** CSL-JSON's slot for data outside the standard variables. */
  custom?: { 'archived-url'?: string; 'url-status'?: 'dead' }
} & Record<string, unknown>

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

/** A contributor as a CSL name, or undefined when it has no name. */
export function cslName(c: Contributor): CslName | undefined {
  if (c.kind === 'organization') {
    const literal = text(c.name)
    return literal ? { literal } : undefined
  }
  const family = text(c.family)
  const given = text(c.given)
  if (!family) return given ? { literal: given } : undefined
  return given ? { family, given } : { family }
}

/** A `YYYY-MM-DD…` (or Date) as CSL date parts, in UTC. */
function dateParts(value: string): CslDate | undefined {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return undefined
  return { 'date-parts': [[d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]] }
}

/** The CSL-JSON item for a reference: only the details its type uses, empty values left out. */
export function toCsl(ref: ReferenceInput): CslItem {
  const type = ref.type ?? 'book'
  const item: CslItem = { type, title: text(ref.title) ?? '' }

  const language = text(ref.language)
  if (language) item.language = language

  for (const role of CONTRIBUTOR_ROLES) {
    const names = (ref.contributors ?? [])
      .filter((c) => (c.role ?? 'author') === role)
      .map(cslName)
      .filter((n): n is CslName => Boolean(n))
    if (names.length) item[role] = names
  }

  if (ref.year) {
    const parts: [number, ...number[]] = [ref.year]
    if (ref.month) {
      parts.push(ref.month)
      if (ref.day) parts.push(ref.day)
    }
    item.issued = { 'date-parts': [parts] }
  }

  for (const field of TYPE_DETAILS[type]) {
    const value = text(ref[field])
    if (value) item[CSL_KEYS[field]] = value
  }

  const doi = text(ref.doi)
  if (doi) item.DOI = doi
  const isbn = text(ref.isbn)
  if (isbn) item.ISBN = isbn
  const issn = text(ref.issn)
  if (issn) item.ISSN = issn
  const url = text(ref.url)
  if (url) {
    item.URL = url
    const accessed = ref.accessed ? dateParts(ref.accessed) : undefined
    if (accessed) item.accessed = accessed
    const archived = text(ref.archiveUrl)
    // Said to readers only beside a copy, and only when the entry shows this address (not a DOI).
    const dead = ref.urlDead && !doi
    if (archived) {
      item.custom = { 'archived-url': archived, ...(dead && { 'url-status': 'dead' as const }) }
    }
  }
  const note = text(ref.note)
  if (note) item.note = note

  return item
}

/** The first contributor's display name: family name, organization, or a single name. */
export function leadName(contributors: Contributor[] | null | undefined): string | undefined {
  for (const c of contributors ?? []) {
    const name = cslName(c)
    if (name) return name.family ?? name.literal
  }
  return undefined
}

/* Identifiers --------------------------------------------------------------------------- */

const ARABIC_DIGITS = /[٠-٩۰-۹]/g
const westernDigits = (value: string) =>
  value.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf))

/**
 * DOIs (https://www.doi.org/the-identifier/resources/handbook/2_numbering): `10.<registrant>/<suffix>`.
 * Accepts the bare DOI, a `doi:` prefix or a doi.org URL; stores the bare form, lower-cased
 * (DOIs are case-insensitive), so the same work can't be entered twice.
 */
export function normalizeDoi(value: string): string | null {
  let doi = value.trim()
  try {
    doi = decodeURIComponent(doi)
  } catch {
    return null
  }
  doi = doi
    .replace(/^doi:\s*/i, '')
    .replace(/^(https?:\/\/)?(dx\.)?(www\.)?doi\.org\//i, '')
    .toLowerCase()
  // No real DOI holds a double quote; refusing it keeps the DOI safe inside an href.
  return /^10\.\d{4,9}(\.\d+)*\/[^\s"]+$/.test(doi) ? doi : null
}

export const doiUrl = (doi: string) => `https://doi.org/${doi}`

/** ISBN-10 or ISBN-13 with a valid check digit; stored as bare digits (hyphens and spaces out). */
export function normalizeIsbn(value: string): string | null {
  const isbn = westernDigits(value)
    .replace(/^isbn(-1[03])?:?\s*/i, '')
    .replace(/[\s-]/g, '')
    .toUpperCase()
  if (/^\d{9}[\dX]$/.test(isbn)) {
    const sum = [...isbn].reduce((s, c, i) => s + (c === 'X' ? 10 : Number(c)) * (10 - i), 0)
    return sum % 11 === 0 ? isbn : null
  }
  if (/^97[89]\d{10}$/.test(isbn)) {
    const sum = [...isbn].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0)
    return sum % 10 === 0 ? isbn : null
  }
  return null
}

/** ISSN `NNNN-NNNC` with a valid check character; stored hyphenated. */
export function normalizeIssn(value: string): string | null {
  const issn = westernDigits(value)
    .replace(/^issn:?\s*/i, '')
    .replace(/[\s-]/g, '')
    .toUpperCase()
  if (!/^\d{7}[\dX]$/.test(issn)) return null
  const sum = [...issn.slice(0, 7)].reduce((s, c, i) => s + Number(c) * (8 - i), 0)
  const check = (11 - (sum % 11)) % 11
  return (check === 10 ? 'X' : String(check)) === issn[7]
    ? `${issn.slice(0, 4)}-${issn.slice(4)}`
    : null
}

/** Whether a date exists in the (proleptic Gregorian) calendar. */
export function validDate(year: number, month?: number | null, day?: number | null): boolean {
  if (!Number.isInteger(year)) return false
  if (month == null) return day == null
  if (!Number.isInteger(month) || month < 1 || month > 12) return false
  if (day == null) return true
  if (!Number.isInteger(day) || day < 1) return false
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!
  return day <= days
}
