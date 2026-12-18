import { ar } from '@/i18n/ar'
import { publicPaths } from '@/lib/publicPaths'
import { siteUrl } from '@/lib/siteUrl'

import { formatReference } from './apa'

/*
 * «استشهد بهذه المقالة» (P3-06; docs/PLAN.md §5.1 item 2, Doc 2 §10): how to cite one
 * published version of an article, at its fixed address, so the citation always leads to the
 * text that was read. APA 7 is the house style (Doc 2 §5.2) and comes first; Chicago, MLA,
 * BibTeX and RIS follow for readers whose venue or reference manager asks for them.
 *
 * APA goes through the house formatter (citeproc with the Arabic APA variant). The other
 * four are written here: the entry always has the same shape, citeproc bundles no Chicago or
 * MLA style, and citation-js's BibTeX writer drops non-Latin titles. The article is Arabic,
 * so Chicago and MLA take the Arabic adaptations the house APA uses: Arabic punctuation and
 * «» quotation marks, «و» joined to the next name, Western digits as in the references.
 */

export const CITE_FORMATS = ['apa', 'chicago', 'mla', 'bibtex', 'ris'] as const
export type CiteFormat = (typeof CITE_FORMATS)[number]

export type Citation = {
  /** The citation as copied: plain text (BibTeX and RIS keep their line breaks). */
  text: string
  /** The same with the container title in italics, for display and rich copying. */
  html?: string
}

export type ArticleCitations = {
  /** The fixed address of the version cited. */
  url: string
  version: string
  formats: Record<CiteFormat, Citation>
}

export type CiteInput = {
  code: string
  /** The version cited, `1.2`. */
  version: string
  /** When that version was published (ISO), or null when unknown. */
  date: string | null
  titleAr: string
  /** Authors' names as printed in the byline, in order. */
  authors: readonly string[]
}

const CONTAINER = ar.site.name
const PUBLISHER = ar.site.publisherName

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Collapses whitespace: names and titles come from form fields. */
const clean = (value: string) => value.replace(/\s+/g, ' ').trim()

/** Date parts in the site's time zone, where readers saw the publication. */
function dateParts(iso: string | null): { year: number; month: number; day: number } | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' })
    .format(d)
    .split('-')
    .map(Number)
  return { year: year!, month: month!, day: day! }
}

const MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const
const MONTHS_BIB = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const

/** «4 مايو 2026», with the month names the house APA locale uses. */
const longDate = (p: { year: number; month: number; day: number }) =>
  `${p.day} ${MONTHS_AR[p.month - 1]} ${p.year}`

/** «أ», «أ وب», «أ، ب وج»: Arabic joins the last name with «و» attached. */
function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? ''
  return `${names.slice(0, -1).join('، ')} و${names[names.length - 1]}`
}

/** A sentence ends once: a name or title already ending in a stop takes no second one. */
const stop = (value: string) => (/[.!?؟]$/.test(value) ? value : `${value}.`)

function chicago(p: ParsedInput): Citation {
  // Chicago 17, bibliography entry for an online reference work (14.233): all authors,
  // the entry's title in quotation marks, the work in italics, the version, publisher and
  // date, then the address.
  const lead = p.authors.length ? `${stop(joinNames(p.authors))} ` : ''
  const tail = `${p.versionLabel}. ${PUBLISHER}${p.date ? `، ${longDate(p.date)}` : ''}. `
  return {
    text: `${lead}«${p.title}». في ${CONTAINER}، ${tail}${p.url}.`,
    html: `${escapeHtml(lead)}«${escapeHtml(p.title)}». في <i>${escapeHtml(CONTAINER)}</i>، ${escapeHtml(tail)}${link(p.url)}.`,
  }
}

function mla(p: ParsedInput): Citation {
  // MLA 9: one author, two joined, three or more as the first «وآخرون»; then the core
  // elements separated by commas: container, version, publisher, date, location.
  const names =
    p.authors.length > 2 ? `${p.authors[0]} وآخرون` : p.authors.length ? joinNames(p.authors) : ''
  const lead = names ? `${stop(names)} ` : ''
  const rest = `، ${p.versionLabel}، ${PUBLISHER}${p.date ? `، ${longDate(p.date)}` : ''}، `
  return {
    text: `${lead}«${p.title}». ${CONTAINER}${rest}${p.url}.`,
    html: `${escapeHtml(lead)}«${escapeHtml(p.title)}». <i>${escapeHtml(CONTAINER)}</i>${escapeHtml(rest)}${link(p.url)}.`,
  }
}

const link = (url: string) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`

const BIB_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
}

/**
 * Escapes BibTeX's special characters in a field value, in one pass so no escape is itself
 * escaped again (the braces of `\\textbackslash{}`).
 */
const bibValue = (value: string) =>
  value.replace(/[\\~^{}%&#$_]/g, (c) => BIB_ESCAPES[c] ?? `\\${c}`)

function bibtex(p: ParsedInput): Citation {
  // Each name braced so BibTeX takes it whole: Arabic names don't split into first and last.
  const fields: [string, string][] = []
  if (p.authors.length)
    fields.push(['author', `{${p.authors.map((a) => `{${bibValue(a)}}`).join(' and ')}}`])
  fields.push(['title', `{${bibValue(p.title)}}`])
  fields.push(['howpublished', `{${bibValue(CONTAINER)}}`])
  fields.push(['publisher', `{${bibValue(PUBLISHER)}}`])
  if (p.date) {
    fields.push(['year', `{${p.date.year}}`])
    fields.push(['month', MONTHS_BIB[p.date.month - 1]!])
  }
  fields.push(['version', `{${bibValue(p.version)}}`])
  // The address is ASCII (code and version), read verbatim by biblatex.
  fields.push(['url', `{${p.url}}`])
  fields.push(['langid', '{arabic}'])
  const key = `${p.code}-v${p.version}`.replace(/[^A-Za-z0-9.-]/g, '')
  return {
    text: `@misc{${key},\n${fields.map(([k, v]) => `  ${k} = ${v},`).join('\n')}\n}`,
  }
}

function ris(p: ParsedInput): Citation {
  const pad = (n: number) => String(n).padStart(2, '0')
  const lines: [string, string][] = [['TY', 'ENCYC']]
  for (const a of p.authors) lines.push(['AU', a])
  lines.push(['TI', p.title], ['T2', CONTAINER], ['PB', PUBLISHER])
  if (p.date) {
    lines.push(['PY', String(p.date.year)])
    lines.push(['DA', `${p.date.year}/${pad(p.date.month)}/${pad(p.date.day)}/`])
  }
  lines.push(['ET', p.version], ['LA', 'ar'], ['UR', p.url], ['ER', ''])
  return { text: lines.map(([tag, value]) => `${tag}  - ${value}`.trimEnd()).join('\n') }
}

type ParsedInput = {
  code: string
  version: string
  versionLabel: string
  title: string
  authors: string[]
  date: { year: number; month: number; day: number } | null
  url: string
}

/** The citations of one version of an article, in every format the cite leaf offers. */
export function articleCitations(input: CiteInput): ArticleCitations {
  const url = new URL(publicPaths.articleVersion(input.code, input.version), siteUrl()).href
  const p: ParsedInput = {
    code: input.code,
    version: input.version,
    versionLabel: `الإصدار ${input.version}`,
    title: clean(input.titleAr),
    authors: input.authors.map(clean).filter(Boolean),
    date: dateParts(input.date),
    url,
  }
  const apa = formatReference({
    id: p.code,
    type: 'entry-encyclopedia',
    language: 'ar',
    title: p.title,
    'container-title': CONTAINER,
    publisher: PUBLISHER,
    version: p.version,
    ...(p.authors.length && { author: p.authors.map((literal) => ({ literal })) }),
    ...(p.date && { issued: { 'date-parts': [[p.date.year, p.date.month, p.date.day]] } }),
    URL: url,
  })
  return {
    url,
    version: p.version,
    formats: {
      apa: { text: apa.text, html: apa.html },
      chicago: chicago(p),
      mla: mla(p),
      bibtex: bibtex(p),
      ris: ris(p),
    },
  }
}

/** When a version was published: its changelog entry, else the first publication. */
export function versionDate(article: {
  versionNumber?: string | null
  publishedAt?: string | null
  changelog?: readonly { version: string; date: string }[] | null
}): string | null {
  const entry = article.changelog?.find((e) => e.version === article.versionNumber)
  return entry?.date ?? article.publishedAt ?? null
}
