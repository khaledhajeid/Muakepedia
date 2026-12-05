import {
  authorityLink,
  isAuthority,
  type Authority,
  type AuthorityLink,
} from '@/lexical/authorities'
import { renderFormula } from '@/lexical/math'
import { NODE_CODE } from '@/tree/rules'

/*
 * Infobox templates (P2-08, PLAN §5.1 item 4): the key/value card beside an article, shaped by
 * a template the Super Admin configures per kind of subject (a concept, an organism, a chemical
 * compound…). A classification node names the template its articles use, and nodes below it
 * inherit it. Each template row says what one line of the card holds and how it is checked:
 *
 * - text: a short line of plain text;
 * - list: one item per line, shown as a bulleted list (applications, symptoms…);
 * - year: a year, `-500` or `500 ق.م` before the common era;
 * - authority: an identifier in one authority file (src/lexical/authorities.ts), linked to it;
 * - node: a classification code (`MAK-ELS`), linked to that node in the tree;
 * - formula: a chemical formula in mhchem notation, rendered by KaTeX.
 *
 * An article stores rows of `{ key, value }`, the value as text. These pure functions check and
 * normalize them against the template; the collection hooks and the public renderer share them.
 */

export const INFOBOX_KINDS = ['text', 'list', 'year', 'authority', 'node', 'formula'] as const
export type InfoboxKind = (typeof INFOBOX_KINDS)[number]

export const isInfoboxKind = (value: unknown): value is InfoboxKind =>
  INFOBOX_KINDS.includes(value as InfoboxKind)

/** Template row keys: a short camelCase word, stable once articles use it. */
export const INFOBOX_KEY = /^[a-z][a-zA-Z0-9]{0,39}$/

export const TEMPLATE_NAME_MAX_CHARS = 80
export const TEMPLATE_MAX_FIELDS = 30
export const FIELD_LABEL_MAX_CHARS = 60
export const FIELD_HINT_MAX_CHARS = 200
export const TEXT_MAX_CHARS = 300
export const LIST_MAX_ITEMS = 20
export const LIST_ITEM_MAX_CHARS = 150
export const FORMULA_MAX_CHARS = 200
export const YEAR_MIN = -10000

export type InfoboxFieldSpec = {
  key: string
  label: string
  kind: InfoboxKind
  /** The authority file an `authority` row's identifier belongs to. */
  authority?: Authority | null
  required?: boolean | null
  hint?: string | null
}

export type InfoboxRow = { key?: string | null; value?: string | null; id?: string | null }

export type ValueError =
  'empty' | 'tooLong' | 'tooManyItems' | 'itemTooLong' | 'year' | 'authority' | 'node' | 'formula'

export type RowError = {
  index: number
  field: 'key' | 'value'
  error: ValueError | 'unknownKey' | 'duplicate'
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g

/** Arabic-Indic and Persian digits as ASCII digits. */
export const asciiDigits = (value: string): string =>
  value.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf))

/**
 * A year as typed, or null: `1859`, `١٨٥٩`, `-500`, `500 ق.م` / `500 ق م` (before the common
 * era, stored as negative). No year zero, none after the current one.
 */
export function parseYear(value: string, now = new Date()): number | null {
  const text = asciiDigits(value).trim()
  const bce = /^(\d{1,5})\s*ق\.?\s*م\.?$/.exec(text)
  const plain = /^(-?)(\d{1,5})$/.exec(text)
  let year: number
  if (bce) year = -Number(bce[1])
  else if (plain) year = Number(plain[2]) * (plain[1] ? -1 : 1)
  else return null
  if (year === 0 || year < YEAR_MIN || year > now.getFullYear()) return null
  return year
}

/** A list value's items: one per line, leading bullets and blank lines dropped. */
export const listItems = (value: string): string[] =>
  value
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-–—•*·▪]\s*/, '').trim())
    .filter(Boolean)

export type Checked = { ok: true; value: string } | { ok: false; error: ValueError }

/** Checks one value against its template row; on success returns its normalized text. */
export function checkValue(spec: InfoboxFieldSpec, value: unknown): Checked {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return { ok: false, error: 'empty' }
  switch (spec.kind) {
    case 'text': {
      const line = text.replace(/\s+/g, ' ')
      return line.length > TEXT_MAX_CHARS
        ? { ok: false, error: 'tooLong' }
        : { ok: true, value: line }
    }
    case 'list': {
      const items = listItems(text).map((item) => item.replace(/\s+/g, ' '))
      if (!items.length) return { ok: false, error: 'empty' }
      if (items.length > LIST_MAX_ITEMS) return { ok: false, error: 'tooManyItems' }
      if (items.some((item) => item.length > LIST_ITEM_MAX_CHARS)) {
        return { ok: false, error: 'itemTooLong' }
      }
      return { ok: true, value: items.join('\n') }
    }
    case 'year': {
      const year = parseYear(text)
      return year === null ? { ok: false, error: 'year' } : { ok: true, value: String(year) }
    }
    case 'authority': {
      const link = authorityLink(spec.authority, text)
      return link ? { ok: true, value: link.id } : { ok: false, error: 'authority' }
    }
    case 'node': {
      const code = text.toUpperCase()
      return NODE_CODE.test(code) ? { ok: true, value: code } : { ok: false, error: 'node' }
    }
    case 'formula': {
      if (text.length > FORMULA_MAX_CHARS) return { ok: false, error: 'tooLong' }
      return renderFormula(text, { notation: 'chem' }).ok
        ? { ok: true, value: text }
        : { ok: false, error: 'formula' }
    }
  }
}

export type CheckedRows = {
  rows: InfoboxRow[]
  errors: RowError[]
  /** Template rows marked required that no row fills. */
  missing: InfoboxFieldSpec[]
}

/**
 * Checks an article's rows against its template: every key is one of the template's, at most
 * once, and every value is of its row's kind. Required rows are reported in `missing`; the
 * caller decides when they matter (publishing). Rows come back normalized, in the order given.
 */
export function checkRows(
  fields: readonly InfoboxFieldSpec[],
  rows: readonly InfoboxRow[],
): CheckedRows {
  const byKey = new Map(fields.map((f) => [f.key, f]))
  const seen = new Set<string>()
  const errors: RowError[] = []
  const out = rows.map((row, index) => {
    const key = typeof row.key === 'string' ? row.key.trim() : ''
    const spec = byKey.get(key)
    if (!spec) {
      errors.push({ index, field: 'key', error: 'unknownKey' })
      return row
    }
    if (seen.has(key)) errors.push({ index, field: 'key', error: 'duplicate' })
    seen.add(key)
    const checked = checkValue(spec, row.value)
    if (!checked.ok) {
      errors.push({ index, field: 'value', error: checked.error })
      return { ...row, key }
    }
    return { ...row, key, value: checked.value }
  })
  const missing = fields.filter((f) => f.required && !seen.has(f.key))
  return { rows: out, errors, missing }
}

export type TemplateError = {
  index: number
  field: 'key' | 'authority'
  error: 'key' | 'duplicate' | 'authority'
}

/** A template's own rows: well-formed keys, each once, and an authority on identifier rows. */
export function checkTemplateFields(fields: readonly Partial<InfoboxFieldSpec>[]): TemplateError[] {
  const errors: TemplateError[] = []
  const seen = new Set<string>()
  fields.forEach((f, index) => {
    const key = typeof f.key === 'string' ? f.key : ''
    if (!INFOBOX_KEY.test(key)) errors.push({ index, field: 'key', error: 'key' })
    else if (seen.has(key)) errors.push({ index, field: 'key', error: 'duplicate' })
    seen.add(key)
    if (f.kind === 'authority' && !isAuthority(f.authority)) {
      errors.push({ index, field: 'authority', error: 'authority' })
    }
  })
  return errors
}

export type InfoboxEntry = { key: string; label: string } & (
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'year'; year: number }
  | { kind: 'authority'; link: AuthorityLink }
  | { kind: 'node'; code: string }
  | { kind: 'formula'; source: string }
)

/**
 * What the card shows: one entry per filled template row, in the template's order. Rows that
 * no longer match the template (a row removed from it, a value that fails its kind) are left
 * out rather than shown unchecked. Node codes come back as codes; the renderer links them.
 */
export function resolveInfobox(
  fields: readonly InfoboxFieldSpec[],
  rows: readonly InfoboxRow[],
): InfoboxEntry[] {
  const values = new Map<string, string>()
  for (const row of rows) {
    if (typeof row.key === 'string' && !values.has(row.key) && typeof row.value === 'string') {
      values.set(row.key, row.value)
    }
  }
  const entries: InfoboxEntry[] = []
  for (const spec of fields) {
    const checked = checkValue(spec, values.get(spec.key))
    if (!checked.ok) continue
    const base = { key: spec.key, label: spec.label }
    const value = checked.value
    switch (spec.kind) {
      case 'text':
        entries.push({ ...base, kind: 'text', text: value })
        break
      case 'list':
        entries.push({ ...base, kind: 'list', items: value.split('\n') })
        break
      case 'year':
        entries.push({ ...base, kind: 'year', year: Number(value) })
        break
      case 'authority':
        entries.push({ ...base, kind: 'authority', link: authorityLink(spec.authority, value)! })
        break
      case 'node':
        entries.push({ ...base, kind: 'node', code: value })
        break
      case 'formula':
        entries.push({ ...base, kind: 'formula', source: value })
        break
    }
  }
  return entries
}

/** A year for display: `1859`, or `500 ق.م` before the common era. */
export const formatYear = (year: number): string => (year < 0 ? `${-year} ق.م` : String(year))
