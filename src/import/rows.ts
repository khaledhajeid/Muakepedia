import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import {
  type Contributor,
  type ContributorRole,
  DETAIL_FIELDS,
  normalizeDoi,
  normalizeIsbn,
  normalizeIssn,
  type ReferenceType,
  TYPE_DETAILS,
  TYPE_REQUIRED,
  URL_REQUIRED,
  validDate,
} from '@/lib/csl'
import { normalizeOrcid } from '@/lib/orcid'

import { COLUMNS, type Matched, optionValue, type SheetKind } from './columns'
import type { Sheet } from './sheet'
import { bodyFromText } from './toLexical'

/*
 * A sheet's rows as documents to create (P6-01), each checked against the collections' own
 * rules so the editor sees what is wrong before anything is saved. The server checks again on
 * every save. A row with a problem is left out; it never goes in half filled.
 */

const t = ar.import.problems

export type Row = {
  line: number
  /** What the editor knows the row by: a name or a title. */
  name: string
  data: Record<string, unknown>
  problems: string[]
  /** Names in the row still to be found in the database (src/import/api.ts). */
  lookups: { node?: string; authors?: string[]; references?: string[] }
  /** What tells this row from one already in the database or the file. */
  keys: string[]
}

/** «أ؛ ب» → [أ, ب]: names and identifiers are separated by semicolons, bars or lines. */
export const splitList = (cell: string) =>
  cell
    .split(/[؛;|\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)

const westernDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf))

/** «العائلة، الاسم»: without a comma the whole name is kept as the family name, not guessed at. */
export function person(name: string, role: ContributorRole): Contributor {
  const [family, ...given] = name.split(/[،,]/).map((x) => x.trim())
  const rest = given.filter(Boolean).join(' ')
  return { role, kind: 'person', family: family || rest, given: family && rest ? rest : null }
}

const isUrl = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value).protocol)
  } catch {
    return false
  }
}

/** YYYY-MM-DD only (Excel's own dates arrive so): 3/4/2020 could be either day. */
export function isoDate(value: string): string | null {
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(westernDigits(value))
  if (!m || !validDate(Number(m[1]), Number(m[2]), Number(m[3]))) return null
  return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`
}

export const referenceKey = (title: string, year: unknown) =>
  `title:${normalizeArabic(title)}|${year ?? ''}`

type Cells = (key: string) => string
type Problems = string[]

function whole(cell: string, label: string, problems: Problems): number | undefined {
  if (!cell) return undefined
  const n = Number(westernDigits(cell))
  if (Number.isInteger(n) && n > 0) return n
  problems.push(t.number(label))
  return undefined
}

function identifier(
  cell: string,
  normalize: (v: string) => string | null,
  message: string,
  problems: Problems,
) {
  if (!cell) return undefined
  const value = normalize(cell)
  if (!value) problems.push(message)
  return value ?? undefined
}

const compact = (data: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== ''))

type Built = Pick<Row, 'data' | 'lookups' | 'keys'>

function author(cell: Cells, problems: Problems): Built {
  const orcid = identifier(cell('orcid'), normalizeOrcid, ar.authors.errors.orcidInvalid, problems)
  const email = cell('email').toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push(t.email)
  const nameAr = cell('nameAr')
  return {
    data: compact({
      nameAr,
      nameEn: cell('nameEn'),
      title: cell('title'),
      affiliation: cell('affiliation'),
      bio: cell('bio'),
      orcid,
      email,
    }),
    lookups: {},
    keys: [`name:${normalizeArabic(nameAr)}`, ...(orcid ? [`orcid:${orcid}`] : [])],
  }
}

function reference(cell: Cells, choice: Choice, problems: Problems): Built {
  const errors = ar.references.errors
  const labels = ar.references
  const type = choice('type') as ReferenceType | undefined
  const title = cell('title')
  const year = whole(cell('year'), labels.year, problems)
  const month = whole(cell('month'), labels.month, problems)
  const day = whole(cell('day'), labels.day, problems)
  if (year != null ? !validDate(year, month, day) : month != null || day != null) {
    problems.push(errors.date)
  } else if (year != null && year > new Date().getUTCFullYear() + 1) problems.push(errors.date)

  const details: Record<string, string> = {}
  for (const field of DETAIL_FIELDS) {
    const value = cell(field)
    if (type && !value && TYPE_REQUIRED[type]?.includes(field)) {
      problems.push(t.required(labels[field]))
    }
    // Kept only where the type shows it; the rest would be stored where nobody sees it.
    if (value && type && TYPE_DETAILS[type].includes(field)) details[field] = value
  }

  const doi = identifier(cell('doi'), normalizeDoi, errors.doiInvalid, problems)
  const url = cell('url')
  const archiveUrl = cell('archiveUrl')
  if ((url && !isUrl(url)) || (archiveUrl && !isUrl(archiveUrl))) problems.push(errors.url)
  if (type && URL_REQUIRED.includes(type) && !url) problems.push(t.required(labels.url))
  const accessedCell = cell('accessed')
  const accessed = accessedCell ? isoDate(accessedCell) : null
  if (accessedCell && !accessed) problems.push(t.date(labels.accessed))
  if (type === 'webpage' && url && !accessedCell) problems.push(errors.accessed)

  return {
    data: compact({
      type,
      title,
      contributors: [
        ...splitList(cell('authors')).map((n) => person(n, 'author')),
        ...splitList(cell('organization')).map((name) => ({
          role: 'author',
          kind: 'organization',
          name,
        })),
        ...splitList(cell('editors')).map((n) => person(n, 'editor')),
        ...splitList(cell('translators')).map((n) => person(n, 'translator')),
      ],
      year,
      month,
      day,
      ...details,
      tier: choice('tier'),
      language: choice('language'),
      doi,
      isbn: identifier(cell('isbn'), normalizeIsbn, errors.isbnInvalid, problems),
      issn: identifier(cell('issn'), normalizeIssn, errors.issnInvalid, problems),
      url,
      accessed: accessed ?? undefined,
      archiveUrl,
      note: cell('note'),
    }),
    lookups: {},
    keys: [referenceKey(title, year), ...(doi ? [`doi:${doi}`] : [])],
  }
}

function article(cell: Cells, choice: Choice, problems: Problems): Built {
  const dois = splitList(cell('references')).map((value) => {
    const doi = normalizeDoi(value)
    if (!doi) problems.push(t.referenceDoi(value))
    return doi
  })
  const text = cell('text')
  const titleAr = cell('titleAr')
  return {
    data: compact({
      titleAr,
      titleEn: cell('titleEn'),
      summary: cell('summary'),
      level: choice('level'),
      keywords: cell('keywords')
        .split(/[؛;|\n،,]+/)
        .map((k) => k.trim())
        .filter(Boolean),
      body: text ? bodyFromText(text) : undefined,
    }),
    lookups: {
      node: cell('node').toUpperCase() || undefined,
      authors: splitList(cell('authors')),
      references: dois.filter((d) => d != null),
    },
    keys: [`title:${normalizeArabic(titleAr)}`],
  }
}

type Choice = (key: string) => string | undefined

/**
 * The sheet's rows, checked. `defaults` fills a column left empty (the source tier, chosen once
 * for the rows that don't say).
 */
export function buildRows(
  kind: SheetKind,
  sheet: Sheet,
  matched: Matched,
  defaults: Readonly<Record<string, string>> = {},
): Row[] {
  const seen = new Map<string, number>()
  return sheet.rows.map(({ line, cells }) => {
    const problems: string[] = []
    const cell: Cells = (key) => {
      const at = matched.at.get(key)
      return (at == null ? '' : (cells[at] ?? '').trim()) || (defaults[key] ?? '')
    }
    const column = (key: string) => COLUMNS[kind].find((c) => c.key === key)!
    const choice: Choice = (key) => {
      const { label, options } = column(key)
      const text = cell(key)
      if (!text) return undefined
      const value = optionValue(options!, text)
      if (value == null) problems.push(t.option(label, text))
      return value ?? undefined
    }
    for (const c of COLUMNS[kind]) {
      if (c.required && !cell(c.key)) problems.push(t.required(c.label))
    }
    const built =
      kind === 'authors'
        ? author(cell, problems)
        : kind === 'references'
          ? reference(cell, choice, problems)
          : article(cell, choice, problems)
    const name = cell(kind === 'authors' ? 'nameAr' : kind === 'articles' ? 'titleAr' : 'title')
    if (name) {
      const earlier = built.keys.map((k) => seen.get(k)).find((l) => l != null)
      if (earlier != null) problems.push(t.repeated(earlier))
      for (const key of built.keys) if (!seen.has(key)) seen.set(key, line)
    }
    return { line, name, problems, ...built }
  })
}
