import { describe, expect, it } from 'vitest'

import {
  asciiDigits,
  checkRows,
  checkTemplateFields,
  checkValue,
  formatYear,
  type InfoboxFieldSpec,
  listItems,
  parseYear,
  resolveInfobox,
} from './infobox'

const spec = (kind: InfoboxFieldSpec['kind'], extra: Partial<InfoboxFieldSpec> = {}) =>
  ({ key: 'k', label: 'ل', kind, ...extra }) as InfoboxFieldSpec

const fields: InfoboxFieldSpec[] = [
  { key: 'scientificName', label: 'الاسم العلمي', kind: 'text', required: true },
  { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
  { key: 'coinedIn', label: 'سنة الصياغة', kind: 'year' },
  { key: 'field', label: 'المجال العلمي', kind: 'node' },
  { key: 'uses', label: 'التطبيقات', kind: 'list' },
  { key: 'formula', label: 'الصيغة', kind: 'formula' },
]

describe('parseYear', () => {
  const now = new Date('2026-12-06')
  it('reads common-era years in Latin or Arabic digits', () => {
    expect(parseYear('1859', now)).toBe(1859)
    expect(parseYear('١٨٥٩', now)).toBe(1859)
    expect(parseYear(' ۱۹۰۵ ', now)).toBe(1905)
  })
  it('reads years before the common era as negative', () => {
    expect(parseYear('-500', now)).toBe(-500)
    expect(parseYear('500 ق.م', now)).toBe(-500)
    expect(parseYear('٥٠٠ ق م', now)).toBe(-500)
  })
  it('refuses year zero, future years and anything else', () => {
    expect(parseYear('0', now)).toBeNull()
    expect(parseYear('2027', now)).toBeNull()
    expect(parseYear('-20000', now)).toBeNull()
    expect(parseYear('1859م', now)).toBeNull()
    expect(parseYear('circa 1900', now)).toBeNull()
  })
  it('formats negative years with ق.م', () => {
    expect(formatYear(-500)).toBe('500 ق.م')
    expect(formatYear(1859)).toBe('1859')
  })
})

describe('asciiDigits and listItems', () => {
  it('maps Arabic-Indic and Persian digits', () => {
    expect(asciiDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789 0123456789')
  })
  it('splits lines and drops bullets and blank lines', () => {
    expect(listItems('- الطب\n\n• الزراعة\r\n  * الصناعة  ')).toEqual([
      'الطب',
      'الزراعة',
      'الصناعة',
    ])
  })
})

describe('checkValue', () => {
  it('collapses text to one line and bounds it', () => {
    expect(checkValue(spec('text'), '  نبات\n زهري ')).toEqual({ ok: true, value: 'نبات زهري' })
    expect(checkValue(spec('text'), 'x'.repeat(301))).toEqual({ ok: false, error: 'tooLong' })
    expect(checkValue(spec('text'), '   ')).toEqual({ ok: false, error: 'empty' })
    expect(checkValue(spec('text'), null)).toEqual({ ok: false, error: 'empty' })
  })
  it('normalizes lists and bounds their items', () => {
    expect(checkValue(spec('list'), '- أ\n- ب')).toEqual({ ok: true, value: 'أ\nب' })
    expect(checkValue(spec('list'), '-\n•')).toEqual({ ok: false, error: 'empty' })
    const many = Array.from({ length: 21 }, (_, i) => `بند ${i}`).join('\n')
    expect(checkValue(spec('list'), many)).toEqual({ ok: false, error: 'tooManyItems' })
    expect(checkValue(spec('list'), 'x'.repeat(151))).toEqual({ ok: false, error: 'itemTooLong' })
  })
  it('stores years as signed numbers', () => {
    expect(checkValue(spec('year'), '٥٠٠ ق.م')).toEqual({ ok: true, value: '-500' })
    expect(checkValue(spec('year'), 'قديمًا')).toEqual({ ok: false, error: 'year' })
  })
  it("checks identifiers against the row's authority", () => {
    const mesh = spec('authority', { authority: 'mesh' })
    expect(checkValue(mesh, ' d009369 ')).toEqual({ ok: true, value: 'D009369' })
    expect(checkValue(mesh, 'Q42')).toEqual({ ok: false, error: 'authority' })
    expect(checkValue(spec('authority'), 'D009369')).toEqual({ ok: false, error: 'authority' })
  })
  it('upper-cases classification codes', () => {
    expect(checkValue(spec('node'), 'mak-els')).toEqual({ ok: true, value: 'MAK-ELS' })
    expect(checkValue(spec('node'), 'MAA-000001')).toEqual({ ok: false, error: 'node' })
  })
  it('accepts formulas KaTeX can render as chemistry', () => {
    expect(checkValue(spec('formula'), 'H2SO4')).toEqual({ ok: true, value: 'H2SO4' })
    expect(checkValue(spec('formula'), '\\frac{')).toEqual({ ok: false, error: 'formula' })
    expect(checkValue(spec('formula'), '\\href{javascript:alert(1)}{x}')).toEqual({
      ok: false,
      error: 'formula',
    })
  })
})

describe('checkRows', () => {
  it('normalizes valid rows and keeps their ids', () => {
    const result = checkRows(fields, [
      { id: 'a', key: 'scientificName', value: ' Homo sapiens ' },
      { id: 'b', key: 'mesh', value: 'd009369' },
    ])
    expect(result.errors).toEqual([])
    expect(result.missing).toEqual([])
    expect(result.rows).toEqual([
      { id: 'a', key: 'scientificName', value: 'Homo sapiens' },
      { id: 'b', key: 'mesh', value: 'D009369' },
    ])
  })
  it('reports unknown keys, repeats and bad values by row', () => {
    const { errors } = checkRows(fields, [
      { key: 'colour', value: 'أحمر' },
      { key: 'coinedIn', value: '1900' },
      { key: 'coinedIn', value: '1901' },
      { key: 'mesh', value: 'X1' },
      { key: 'uses', value: '' },
    ])
    expect(errors).toEqual([
      { index: 0, field: 'key', error: 'unknownKey' },
      { index: 2, field: 'key', error: 'duplicate' },
      { index: 3, field: 'value', error: 'authority' },
      { index: 4, field: 'value', error: 'empty' },
    ])
  })
  it('lists required rows nobody filled', () => {
    expect(checkRows(fields, [{ key: 'uses', value: 'أ' }]).missing.map((f) => f.key)).toEqual([
      'scientificName',
    ])
  })
})

describe('checkTemplateFields', () => {
  it('wants camelCase keys, each once, and an authority for identifier rows', () => {
    expect(
      checkTemplateFields([
        { key: 'name', kind: 'text' },
        { key: 'Name', kind: 'text' },
        { key: 'name', kind: 'text' },
        { key: 'mesh', kind: 'authority' },
        { key: 'wikidata', kind: 'authority', authority: 'wikidata' },
      ]),
    ).toEqual([
      { index: 1, field: 'key', error: 'key' },
      { index: 2, field: 'key', error: 'duplicate' },
      { index: 3, field: 'authority', error: 'authority' },
    ])
  })
})

describe('resolveInfobox', () => {
  it("follows the template's order and shapes each kind", () => {
    const entries = resolveInfobox(fields, [
      { key: 'uses', value: 'الطب\nالزراعة' },
      { key: 'formula', value: 'H2O' },
      { key: 'field', value: 'MAK-ELS' },
      { key: 'coinedIn', value: '-300' },
      { key: 'mesh', value: 'D009369' },
      { key: 'scientificName', value: 'Homo sapiens' },
    ])
    expect(entries.map((e) => e.key)).toEqual([
      'scientificName',
      'mesh',
      'coinedIn',
      'field',
      'uses',
      'formula',
    ])
    expect(entries[1]).toMatchObject({
      kind: 'authority',
      link: { name: 'MeSH', id: 'D009369', url: 'https://meshb.nlm.nih.gov/record/ui?ui=D009369' },
    })
    expect(entries[2]).toMatchObject({ kind: 'year', year: -300 })
    expect(entries[3]).toMatchObject({ kind: 'node', code: 'MAK-ELS' })
    expect(entries[4]).toMatchObject({ kind: 'list', items: ['الطب', 'الزراعة'] })
  })
  it('leaves out rows the template no longer has and values that fail their kind', () => {
    const entries = resolveInfobox(fields, [
      { key: 'removed', value: 'قيمة' },
      { key: 'mesh', value: 'not-an-id' },
      { key: 'coinedIn', value: '1900' },
    ])
    expect(entries.map((e) => e.key)).toEqual(['coinedIn'])
  })
})
