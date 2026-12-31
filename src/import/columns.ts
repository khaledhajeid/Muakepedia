import { ARTICLE_LEVELS } from '@/editorial/standards'
import { ar } from '@/i18n/ar'
import { normalizeArabic } from '@/lib/arabicNormalize'
import { DETAIL_FIELDS, REFERENCE_LANGUAGES, REFERENCE_TYPES, SOURCE_TIERS } from '@/lib/csl'

/*
 * The columns a sheet may have, for each kind of row (P6-01). A heading is recognised by the
 * field's Arabic label, its name in the database or an alias, whatever its spelling variants;
 * the downloadable template (src/import/template.ts) uses the labels.
 */

export const SHEET_KINDS = ['authors', 'references', 'articles'] as const
export type SheetKind = (typeof SHEET_KINDS)[number]

export type Column = {
  key: string
  label: string
  aliases?: readonly string[]
  required?: boolean
  /** The values a cell may hold, by stored value; its Arabic label is accepted too. */
  options?: Readonly<Record<string, string>>
}

const { authors, references, articles } = ar
const c = ar.import.columns

const pick = <K extends string>(keys: readonly K[], labels: Readonly<Record<K, string>>) =>
  Object.fromEntries(keys.map((k) => [k, labels[k]])) as Record<string, string>

const TYPES = pick(REFERENCE_TYPES, references.types)
const LANGUAGES = pick(REFERENCE_LANGUAGES, references.languages)
const TIERS = pick(SOURCE_TIERS, references.tierShort)
const LEVELS = pick(ARTICLE_LEVELS, ar.articleLevels)

export const COLUMNS: Record<SheetKind, readonly Column[]> = {
  authors: [
    { key: 'nameAr', label: authors.nameAr, aliases: c.aliases.nameAr, required: true },
    { key: 'nameEn', label: authors.nameEn, aliases: ['name', 'english name'] },
    { key: 'title', label: authors.title },
    { key: 'affiliation', label: authors.affiliation, aliases: c.aliases.affiliation },
    { key: 'bio', label: authors.bio, aliases: c.aliases.bio },
    { key: 'orcid', label: authors.orcid, aliases: ['orcid id'] },
    { key: 'email', label: authors.email, aliases: c.aliases.email },
  ],
  references: [
    {
      key: 'type',
      label: references.type,
      aliases: c.aliases.type,
      required: true,
      options: TYPES,
    },
    { key: 'title', label: references.title, required: true },
    { key: 'authors', label: c.authors, aliases: c.aliases.authors },
    { key: 'editors', label: c.editors, aliases: ['editors', 'editor'] },
    { key: 'translators', label: c.translators, aliases: ['translators', 'translator'] },
    { key: 'organization', label: c.organization, aliases: ['organization'] },
    { key: 'year', label: references.year, aliases: c.aliases.year },
    { key: 'month', label: references.month },
    { key: 'day', label: references.day },
    ...DETAIL_FIELDS.map((key) => ({
      key,
      label: references[key],
      aliases: key === 'containerTitle' ? c.aliases.containerTitle : undefined,
    })),
    {
      key: 'tier',
      label: references.tier,
      aliases: c.aliases.tier,
      required: true,
      options: TIERS,
    },
    {
      key: 'language',
      label: references.language,
      aliases: c.aliases.language,
      options: LANGUAGES,
    },
    { key: 'doi', label: references.doi, aliases: ['doi'] },
    { key: 'isbn', label: references.isbn, aliases: ['isbn', c.aliases.isbn] },
    { key: 'issn', label: references.issn, aliases: ['issn', c.aliases.issn] },
    { key: 'url', label: references.url, aliases: ['link'] },
    { key: 'accessed', label: references.accessed, aliases: ['access date'] },
    { key: 'archiveUrl', label: references.archiveUrl },
    { key: 'note', label: references.note, aliases: c.aliases.note },
  ],
  articles: [
    { key: 'titleAr', label: articles.titleAr, aliases: c.aliases.titleAr, required: true },
    { key: 'titleEn', label: articles.titleEn, aliases: ['english title'] },
    { key: 'summary', label: articles.summary, aliases: c.aliases.summary },
    { key: 'level', label: c.level, options: LEVELS },
    { key: 'node', label: c.node, aliases: c.aliases.node },
    { key: 'authors', label: c.articleAuthors, aliases: c.aliases.authors },
    { key: 'references', label: c.articleReferences, aliases: ['dois', 'references'] },
    { key: 'keywords', label: articles.keywords, aliases: ['keywords'] },
    { key: 'text', label: articles.body, aliases: c.aliases.text },
  ],
}

/** A heading or choice for comparing: spelling variants, digits, punctuation and case aside. */
export const fold = (value: string) =>
  normalizeArabic(value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) & 0xf))
    .replace(/[\u200e\u200f\u2066-\u2069*:()[\]"'،,./_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export type Matched = {
  /** Where each recognised column is in a row. */
  at: Map<string, number>
  /** Headings that match no column, or one already taken; their cells are left out. */
  ignored: string[]
  /** Required columns the sheet lacks. */
  missing: Column[]
}

export function matchColumns(kind: SheetKind, headers: readonly string[]): Matched {
  const names = new Map<string, string>()
  for (const column of COLUMNS[kind]) {
    for (const name of [column.label, column.key, ...(column.aliases ?? [])]) {
      const key = fold(name)
      if (!names.has(key)) names.set(key, column.key)
    }
  }
  const at = new Map<string, number>()
  const ignored: string[] = []
  headers.forEach((header, i) => {
    if (!header.trim()) return
    const key = names.get(fold(header))
    if (key && !at.has(key)) at.set(key, i)
    else ignored.push(header)
  })
  return {
    at,
    ignored,
    // A sheet without the tier can have it chosen for all its rows (SheetImport).
    missing: COLUMNS[kind].filter((x) => x.required && x.key !== 'tier' && !at.has(x.key)),
  }
}

/** The stored value a cell names, by value or label; null when it names none. */
export function optionValue(options: Readonly<Record<string, string>>, cell: string) {
  const wanted = fold(cell)
  return (
    Object.entries(options).find(
      ([value, label]) => fold(value) === wanted || fold(label) === wanted,
    )?.[0] ?? null
  )
}
