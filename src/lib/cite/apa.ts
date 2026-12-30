import '@citation-js/plugin-csl'

import { Cite, plugins } from '@citation-js/core'

import type { CslItem } from '@/lib/csl'

import { LOCALE_AR } from './locale-ar'

/*
 * The house citation style (docs/PLAN.md §2, Doc 2 §5.2): APA 7, adapted for Arabic sources.
 * citation-js formats CSL-JSON with citeproc and the APA 7 style it bundles; two variants are
 * registered from it:
 *
 * - `mk-apa` for sources in other languages: APA 7 as published, except that a web source
 *   with an access date always shows it (Doc 2 §5.2 item 2: changing web sources carry their
 *   access date; APA prints it only for undated pages);
 * - `mk-apa-ar` for Arabic-script sources, rendered with the Arabic CSL locale: Arabic comma
 *   and semicolon, «و» for «&», given names in full (Arabic names don't reduce to initials),
 *   «ط. 2» for the edition, «4 مايو» for day and month, «محرر» for editors and
 *   «اطُّلع عليه في … من» for the access date.
 *
 * Arabic sources come first in a bibliography, then the others (the usual order in Arabic
 * scholarship), each group sorted by the style.
 */

const STYLE = 'mk-apa'
const STYLE_AR = 'mk-apa-ar'

/** Replaces `from` once in `xml`, failing loudly when a style update moved it. */
function patch(xml: string, from: string | RegExp, to: string): string {
  const found = typeof from === 'string' ? xml.includes(from) : from.test(xml)
  if (!found) throw new Error(`APA style patch target not found: ${String(from)}`)
  return xml.replace(from, to)
}

/** Shows the access date whenever there is one, not only for undated web pages. */
const ACCESS_FROM = '<if match="none" variable="issued status">'
const ACCESS_TO = '<if variable="accessed">'

const ARABIC_TERMS = `<locale xml:lang="ar"><terms>
<term name="editor"><single>محرر</single><multiple>محررون</multiple></term>
<term name="editor" form="short"><single>محرر</single><multiple>محررون</multiple></term>
<term name="editor" form="verb">تحرير</term>
<term name="editor" form="verb-short">تحرير</term>
<term name="edition" form="short">ط.</term>
<term name="retrieved">اطُّلع عليه في</term>
<term name="from">من</term>
<term name="page-range-delimiter">–</term>
</terms>
<date form="text"><date-part name="day" suffix=" "/><date-part name="month" suffix=" "/><date-part name="year"/></date>
</locale>`

/** The Arabic variant of the APA style XML (exported for tests). */
export function arabicStyle(apa: string): string {
  let xml = patch(apa, ACCESS_FROM, ACCESS_TO)
  // Given names in full; Arabic comma between names and between family and given name.
  xml = patch(xml, 'initialize-with=". "', 'name-delimiter="، " sort-separator="، "')
  xml = patch(xml, /and="symbol"/g, 'and="text"')
  xml = patch(
    xml,
    '<number form="ordinal" variable="edition"/><label form="short" variable="edition"/>',
    '<label form="short" variable="edition"/><number variable="edition"/>',
  )
  xml = patch(
    xml,
    '<date-part name="month"/><date-part name="day" prefix=" "/>',
    '<date-part name="day" suffix=" "/><date-part name="month"/>',
  )
  // Punctuation the style adds between parts; the data's own is left alone.
  xml = xml.replace(/(delimiter|prefix|suffix)="([^"]*)"/g, (_, attr: string, value: string) =>
    value ? `${attr}="${value.replace(/,/g, '،').replace(/;/g, '؛')}"` : `${attr}=""`,
  )
  return patch(xml, '</info>', `</info>${ARABIC_TERMS}`)
}

let registered = false
function register() {
  if (registered) return
  const config = plugins.config.get('@csl')
  const apa = config.styles.get('apa')
  config.styles.add(STYLE, patch(apa, ACCESS_FROM, ACCESS_TO))
  config.styles.add(STYLE_AR, arabicStyle(apa))
  config.locales.add('ar', LOCALE_AR)
  registered = true
}

const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿ]/
const RTL_LANGUAGES = new Set(['ar', 'fa', 'ur'])

/** Whether a source is cited the Arabic way: its language, else the script of its title. */
export function isArabicSource(item: Pick<CslItem, 'language' | 'title'>): boolean {
  const lang = item.language?.toLowerCase().split('-')[0]
  if (lang) return RTL_LANGUAGES.has(lang)
  return ARABIC_SCRIPT.test(item.title ?? '')
}

const options = (arabic: boolean) =>
  arabic ? { style: STYLE_AR, lang: 'ar' } : { style: STYLE, lang: 'en-US' }

export type FormattedReference = {
  id: string
  /** `rtl` for Arabic sources, `ltr` for the rest. */
  dir: 'rtl' | 'ltr'
  /**
   * citeproc's HTML: `&`, `<` and `>` escaped (not quotes), titles in `<i>`, DOI/URL as links
   * whose addresses `linkSafe` has made quote-free.
   */
  html: string
  text: string
  /** A copy in a web archive, linked after the entry («نسخة مؤرشفة»). */
  archivedUrl?: string
  /** The original address no longer works; `archivedUrl` is what's left of it. */
  originalDead?: boolean
}

/** Year suffixes for same-author, same-year works, in abjad order as Arabic writes them. */
const ABJAD = 'أبجدهوزحطيكلمنسعفصقرشتثخذضظغ'

/**
 * Arabic touches citeproc can't make: «و» joins the name after it («والسيد», not «و السيد»),
 * and year suffixes are Arabic letters («2021أ», not «2021a»).
 */
const arabizeText = (value: string) =>
  value
    .replace(/(^|[\s(،])و (?=[^\s<])/g, '$1و')
    .replace(/\b(\d{4})([a-z])\b/g, (match, year: string, letter: string) => {
      const abjad = ABJAD[letter.charCodeAt(0) - 97]
      return abjad ? `${year}${abjad}` : match
    })

/** Links, tags, addresses and DOIs are left exactly as they are. */
const UNTOUCHED = /<a\b[^>]*>[\s\S]*?<\/a>|<[^>]*>|https?:\/\/[^\s<]+|\b10\.\d{4,9}\/[^\s<]+/gi

const arabize = (value: string) => {
  let out = ''
  let last = 0
  for (const m of value.matchAll(UNTOUCHED)) {
    out += arabizeText(value.slice(last, m.index)) + m[0]
    last = m.index + m[0].length
  }
  return out + arabizeText(value.slice(last))
}

const withId = (item: CslItem, index: number) => ({
  ...item,
  id: String(item.id ?? `ref-${index}`),
})

/** Strips citeproc's wrapper `<div class="csl-entry">…</div>` and trailing whitespace. */
const entryHtml = (html: string) =>
  html
    .trim()
    .replace(/^<div[^>]*class="csl-entry"[^>]*>/, '')
    .replace(/<\/div>$/, '')
    .trim()

/**
 * citeproc writes a DOI or URL into `href="…"` escaping only `&`, `<` and `>`, so a quote in
 * one would end the attribute. The References hooks already refuse or encode quotes; this
 * makes the formatter safe on its own for any CSL item it is given.
 */
function linkSafe(item: CslItem): CslItem {
  const quoteFree = (value: string) => value.replace(/["'\s]/g, (c) => encodeURIComponent(c))
  return {
    ...item,
    ...(typeof item.DOI === 'string' && { DOI: quoteFree(item.DOI) }),
    ...(typeof item.URL === 'string' && { URL: quoteFree(item.URL) }),
  }
}

function formatGroup(items: CslItem[], arabic: boolean): FormattedReference[] {
  if (!items.length) return []
  const cite = new Cite(items.map(linkSafe))
  const opts = { ...options(arabic), asEntryArray: true as const }
  const html = cite.format('bibliography', { ...opts, format: 'html', hyperlinks: true })
  const text = new Map(cite.format('bibliography', { ...opts, format: 'text' }))
  const custom = new Map(items.map((i) => [String(i.id), i.custom]))
  return (html as [string, string][]).map(([id, entry]) => ({
    ...(custom.get(id)?.['archived-url'] && {
      archivedUrl: custom.get(id)!['archived-url'],
      ...(custom.get(id)!['url-status'] === 'dead' && { originalDead: true }),
    }),
    id,
    dir: arabic ? 'rtl' : 'ltr',
    html: arabic ? arabize(entryHtml(entry)) : entryHtml(entry),
    text: arabic ? arabize((text.get(id) ?? '').trim()) : (text.get(id) ?? '').trim(),
  }))
}

/** A bibliography in house style: Arabic sources first, then the others. */
export function formatBibliography(items: readonly CslItem[]): FormattedReference[] {
  register()
  const all = items.map(withId)
  return [
    ...formatGroup(
      all.filter((i) => isArabicSource(i)),
      true,
    ),
    ...formatGroup(
      all.filter((i) => !isArabicSource(i)),
      false,
    ),
  ]
}

/** One reference in house style. */
export function formatReference(item: CslItem): FormattedReference {
  return formatBibliography([item])[0]!
}

/**
 * An in-text citation, `(الخطيب وآخرون، 2020، ص 50)` or `(Darwin & Wallace, 1858)`, styled by
 * the source's language. `items` are all the sources the article cites, so same-author,
 * same-year works get their a/b suffixes; `locator` is a page.
 */
export function formatCitation(
  items: readonly CslItem[],
  id: string,
  locator?: string,
): string | null {
  register()
  const all = items.map(withId)
  const item = all.find((i) => i.id === id)
  if (!item) return null
  const arabic = isArabicSource(item)
  const group = all.filter((i) => isArabicSource(i) === arabic)
  const cite = new Cite(group)
  // The group's other sources are passed as citations around this one, so citeproc
  // registers them and disambiguates (2021a, 2021b) as the bibliography does.
  const others = group.filter((i) => i.id !== id).map((i) => i.id)
  const text = cite
    .format('citation', {
      ...options(arabic),
      format: 'text',
      entry: locator ? { id, locator, label: 'page' as const } : id,
      citationsPre: others.length ? [others] : [],
      citationsPost: [],
    })
    .trim()
  return arabic ? arabize(text) : text
}
