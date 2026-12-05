/**
 * Citations (P2-03): sources are cited in the text, author–date, following APA 7 as adapted
 * by the editorial policy (Doc 2 §5.2): `(الجابري، 1984، ص 25)` or, narratively,
 * `الجابري (1984، ص 25)`. A citation is an inline block in the body pointing at a reference;
 * the in-text form is derived from the reference's CSL item, never typed by hand, so it
 * follows corrections to the reference.
 *
 * A source read only through another (Doc 2 §5.2.3) is cited "as cited in" the source that
 * was actually read: the reference is the intermediate source, the original appears by name
 * and year in the citation only, and never enters the bibliography.
 *
 * Arabic-script references get Arabic forms (`ص`, `وآخرون`, `د.ت`, `نقلًا عن`), others
 * APA's English ones (`p.`, `et al.`, `n.d.`, `as cited in`).
 */

import type { CslItem, CslName } from '@/lib/csl'

export const CITATION_BLOCK = 'citation'

export const LOCATOR_TYPES = ['page', 'paragraph', 'chapter', 'section', 'folio'] as const
export type LocatorType = (typeof LOCATOR_TYPES)[number]

export const CITATION_MODES = ['parenthetical', 'narrative'] as const
export type CitationMode = (typeof CITATION_MODES)[number]

/** Longest locator or volume, in characters ("25–27", "ب", "3/2"). */
export const LOCATOR_MAX_CHARS = 40

/** The fields of a citation block, as stored in the body. */
export type CitationFields = {
  id?: string
  blockType?: string
  reference?: number | string | { id: number | string; csl?: unknown } | null
  mode?: CitationMode | null
  volume?: string | null
  locatorType?: LocatorType | null
  locator?: string | null
  directQuote?: boolean | null
  secondary?: boolean | null
  originalAuthor?: string | null
  originalYear?: string | null
}

type Item = Pick<CslItem, 'title' | 'language' | 'issued' | 'author' | 'editor'>

type Forms = {
  sep: string
  and: (mode: CitationMode) => string
  etAl: string
  noDate: string
  asCitedIn: string
  volume: string
  locators: Record<LocatorType, (value: string) => string>
  letters: string[]
  quote: (title: string) => string
}

const ARABIC: Forms = {
  sep: '، ',
  and: () => ' و',
  etAl: ' وآخرون',
  noDate: 'د.ت',
  asCitedIn: 'نقلًا عن ',
  volume: 'ج ',
  locators: {
    page: (v) => `ص ${v}`,
    paragraph: (v) => `فقرة ${v}`,
    chapter: (v) => `الفصل ${v}`,
    section: (v) => `القسم ${v}`,
    folio: (v) => `ورقة ${v}`,
  },
  letters: ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'],
  quote: (title) => `«${title}»`,
}

const isRange = (v: string) => /[–,]/.test(v)

const LATIN: Forms = {
  sep: ', ',
  and: (mode) => (mode === 'narrative' ? ' and ' : ' & '),
  etAl: ' et al.',
  noDate: 'n.d.',
  asCitedIn: 'as cited in ',
  volume: 'Vol. ',
  locators: {
    page: (v) => `${isRange(v) ? 'pp.' : 'p.'} ${v}`,
    paragraph: (v) => `${isRange(v) ? 'paras.' : 'para.'} ${v}`,
    chapter: (v) => `Chapter ${v}`,
    section: (v) => `Section ${v}`,
    folio: (v) => `${isRange(v) ? 'fols.' : 'fol.'} ${v}`,
  },
  letters: 'abcdefghijklmnopqrstuvwxyz'.split(''),
  quote: (title) => `“${title}”`,
}

const ARABIC_SCRIPT = /[؀-ۿ]/
const ARABIC_SCRIPT_LANGUAGES = new Set(['ar', 'fa'])

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

const nameOf = (n: CslName): string => text(n.family) || text(n.literal) || text(n.given)

function names(item: Item): string[] {
  // APA: an edited work without authors is cited by its editors.
  const list = item.author?.length ? item.author : (item.editor ?? [])
  return list.map(nameOf).filter(Boolean)
}

/** Whether a reference takes Arabic forms: by its language, else by its script. */
export function isArabicReference(item: Item): boolean {
  const lang = text(item.language).toLowerCase()
  if (lang) return ARABIC_SCRIPT_LANGUAGES.has(lang)
  return ARABIC_SCRIPT.test([...names(item), text(item.title)].join(' '))
}

const formsFor = (item: Item) => (isArabicReference(item) ? ARABIC : LATIN)

/** The first few words of the title, quoted: APA's in-text form for a work without authors. */
function shortTitle(title: string, forms: Forms): string {
  const words = title.split(/\s+/).filter(Boolean)
  return forms.quote(words.slice(0, 4).join(' '))
}

/** "الجابري", "حسن وعلي", "حسن وآخرون"; "Smith & Jones", "Smith et al.". */
export function citedAuthors(item: Item, mode: CitationMode = 'parenthetical'): string {
  const forms = formsFor(item)
  const list = names(item)
  if (list.length === 0) return shortTitle(text(item.title), forms)
  if (list.length === 1) return list[0]
  if (list.length === 2) return `${list[0]}${forms.and(mode)}${list[1]}`
  return `${list[0]}${forms.etAl}`
}

export function citedYear(item: Item, suffix = ''): string {
  const year = item.issued?.['date-parts']?.[0]?.[0]
  const forms = formsFor(item)
  if (year == null) return suffix ? `${forms.noDate}-${suffix}` : forms.noDate
  return `${year}${suffix}`
}

/** Page ranges take an en dash, whatever the editor typed. */
const tidyLocator = (v: string) =>
  v
    .trim()
    .replace(/\s*[-‐‑‒—−]\s*/g, '–')
    .replace(/\s+/g, ' ')

function locatorText(fields: CitationFields, forms: Forms): string {
  const parts: string[] = []
  const volume = text(fields.volume)
  if (volume) parts.push(`${forms.volume}${volume}`)
  const locator = tidyLocator(text(fields.locator))
  if (locator) parts.push(forms.locators[fields.locatorType ?? 'page'](locator))
  return parts.join(forms.sep)
}

/**
 * The in-text citation for a citation block and its reference's CSL item. `suffix` is the
 * year letter that tells apart two works by the same authors in the same year (see
 * `yearSuffixes`).
 */
export function formatCitation(fields: CitationFields, item: Item, suffix = ''): string {
  const forms = formsFor(item)
  const mode = fields.mode ?? 'parenthetical'
  const who = citedAuthors(item, mode)
  const year = citedYear(item, suffix)
  const where = locatorText(fields, forms)
  const original = fields.secondary ? text(fields.originalAuthor) : ''

  if (original) {
    const originalYear = text(fields.originalYear)
    const source = [`${forms.asCitedIn}${who}`, year, where].filter(Boolean).join(forms.sep)
    if (mode === 'narrative') {
      return `${original} (${[originalYear, source].filter(Boolean).join(forms.sep)})`
    }
    return `(${[original, originalYear, source].filter(Boolean).join(forms.sep)})`
  }

  if (mode === 'narrative') return `${who} (${[year, where].filter(Boolean).join(forms.sep)})`
  return `(${[who, year, where].filter(Boolean).join(forms.sep)})`
}

/**
 * Year letters for works whose in-text form would otherwise be identical (APA 7 §8.19):
 * same authors, same year → 2010a, 2010b, ordered by title. Arabic references take Arabic
 * letters (2010أ). Returns the letter by reference id, only for the works that need one.
 */
export function yearSuffixes(refs: { id: number | string; csl: Item }[]): Map<string, string> {
  const groups = new Map<string, { id: string; title: string; forms: Forms }[]>()
  const seen = new Set<string>()
  for (const { id, csl } of refs) {
    const key = String(id)
    if (seen.has(key)) continue
    seen.add(key)
    const group = `${names(csl).join('|') || text(csl.title)}#${citedYear(csl)}`
    const list = groups.get(group) ?? []
    list.push({ id: key, title: text(csl.title), forms: formsFor(csl) })
    groups.set(group, list)
  }
  const out = new Map<string, string>()
  for (const list of groups.values()) {
    if (list.length < 2) continue
    list.sort((a, b) => a.title.localeCompare(b.title, 'ar'))
    list.forEach((r, i) => out.set(r.id, r.forms.letters[i] ?? String(i + 1)))
  }
  return out
}

/* Reading citations out of a body ------------------------------------------------------- */

type LexicalJSON = { type?: string; children?: LexicalJSON[]; fields?: unknown }

const blockType = (node: LexicalJSON) =>
  (node.fields as { blockType?: string } | undefined)?.blockType

/** A citation's reference id, whether stored bare or populated. */
export function referenceId(fields: CitationFields): number | string | null {
  const ref = fields.reference
  if (ref == null || ref === '') return null
  return typeof ref === 'object' ? ref.id : ref
}

/** The body's citations in reading order, including those inside footnotes. */
export function collectCitations(state: unknown): CitationFields[] {
  const out: CitationFields[] = []
  const walk = (node: LexicalJSON | undefined) => {
    if (!node) return
    if (node.type === 'inlineBlock' || node.type === 'block') {
      if (blockType(node) === CITATION_BLOCK) {
        out.push(node.fields as CitationFields)
        return
      }
      // Footnotes hold their own rich text, which may cite.
      for (const value of Object.values((node.fields ?? {}) as Record<string, unknown>)) {
        const root = (value as { root?: LexicalJSON } | null)?.root
        if (root && typeof root === 'object') walk(root)
      }
    }
    node.children?.forEach(walk)
  }
  walk((state as { root?: LexicalJSON } | null)?.root)
  return out
}

/** Ids of the references the body cites, first citation first, without repeats. */
export function citedReferenceIds(state: unknown): (number | string)[] {
  const ids: (number | string)[] = []
  const seen = new Set<string>()
  for (const c of collectCitations(state)) {
    const id = referenceId(c)
    if (id == null || seen.has(String(id))) continue
    seen.add(String(id))
    ids.push(id)
  }
  return ids
}
