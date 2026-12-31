import { describe, expect, it, vi } from 'vitest'

import { ar } from '@/i18n/ar'

import { arrayBuffer } from '../../tests/helpers/wordFile'
import { checkRows } from './api'
import { COLUMNS, matchColumns, SHEET_KINDS, type SheetKind } from './columns'
import { buildRows, isoDate, person, splitList } from './rows'
import { cellText, decodeCsv, parseCsv, readSheetFile, toSheet } from './sheet'
import { templateFile } from './template'

const encode = (text: string) => arrayBuffer(new TextEncoder().encode(text))
const rowsOf = (kind: SheetKind, table: unknown[][], defaults = {}) => {
  const sheet = toSheet(table)
  return buildRows(kind, sheet, matchColumns(kind, sheet.headers), defaults)
}

describe('reading a sheet', () => {
  it('reads CSV with quotes, line breaks in cells, and semicolons or tabs', () => {
    expect(parseCsv('\uFEFFأ,ب\r\n"س ""ص"", ع","سطر\nسطر"\r\n')).toEqual([
      ['أ', 'ب'],
      ['س "ص", ع', 'سطر\nسطر'],
    ])
    expect(parseCsv('أ;ب\n1,5;2')).toEqual([
      ['أ', 'ب'],
      ['1,5', '2'],
    ])
    expect(parseCsv('أ\tب')).toEqual([['أ', 'ب']])
  })

  it('reads Arabic saved by Excel on Windows, and UTF-16', () => {
    expect(decodeCsv(arrayBuffer(new Uint8Array([0xc7, 0xe1, 0xc7, 0xd3, 0xe3])))).toBe('الاسم')
    expect(decodeCsv(arrayBuffer(new Uint8Array([0xff, 0xfe, 0x27, 0x06])))).toBe('ا')
    expect(decodeCsv(encode('الاسم'))).toBe('الاسم')
  })

  it('keeps each row’s line in the file, leaving out empty ones', () => {
    expect(toSheet([['أ'], [null], ['ب']])).toEqual({
      headers: ['أ'],
      rows: [{ line: 3, cells: ['ب'] }],
    })
    expect(cellText(new Date(Date.UTC(2024, 0, 5)))).toBe('2024-01-05')
  })

  it('refuses old Excel files, damaged ones and empty ones by name', async () => {
    const problem = (data: ArrayBuffer, name: string, expected: string) =>
      expect(readSheetFile(data, name)).rejects.toMatchObject({ problem: expected })
    await problem(arrayBuffer(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), 'a.xls', 'oldFormat')
    await problem(encode('x'), 'a.xlsx', 'unreadable')
    await problem(encode('الاسم\n'), 'a.csv', 'empty')
  })
})

describe('columns and the template', () => {
  it.each(SHEET_KINDS)('every heading of the %s template is recognised', async (kind) => {
    const file = await (await templateFile(kind)).arrayBuffer()
    // Headings only: nothing to import yet.
    await expect(readSheetFile(file, 'a.xlsx')).rejects.toMatchObject({ problem: 'empty' })
    const { default: read } = await import('read-excel-file/universal-single-thread')
    const sheets = await read(file)
    const headers = sheets[0]!.data[0]!.map(String)
    const { at, ignored, missing } = matchColumns(kind, headers)
    expect(ignored).toEqual([])
    expect(missing).toEqual([])
    expect([...at.keys()]).toEqual(COLUMNS[kind].map((c) => c.key))
    if (kind !== 'authors') expect(sheets[1]!.sheet).toBe(ar.import.template.values)
  })

  it('takes spelling variants and English names, and says what it leaves out', () => {
    const { at, ignored, missing } = matchColumns('references', ['العنوان:', 'DOI', 'لون', ' '])
    expect([...at]).toEqual([
      ['title', 0],
      ['doi', 1],
    ])
    expect(ignored).toEqual(['لون'])
    expect(missing.map((c) => c.key)).toEqual(['type'])
  })
})

describe('rows', () => {
  it('splits names and never guesses a family name', () => {
    expect(splitList('أ؛ ب; ج\nد')).toEqual(['أ', 'ب', 'ج', 'د'])
    expect(person('ابن سينا، الحسين', 'author')).toMatchObject({
      family: 'ابن سينا',
      given: 'الحسين',
    })
    expect(person('أحمد زويل', 'author')).toMatchObject({ family: 'أحمد زويل', given: null })
    expect(isoDate('٢٠٢٤-١-٥')).toBe('2024-01-05')
    expect(isoDate('3/4/2020')).toBeNull()
  })

  it('builds a reference from labels, with the details its type uses', () => {
    const [row] = rowsOf('references', [
      [
        'نوع المرجع',
        'العنوان',
        'المؤلفون',
        'جهة مؤلفة',
        'السنة',
        'المجلة',
        'الناشر',
        'المرتبة',
        'DOI',
      ],
      [
        'مقالة في دورية علمية',
        'Cells',
        'Darwin, Charles; زويل، أحمد',
        'WHO',
        '٢٠٢٠',
        'Nature',
        'يُهمل',
        'الأولى',
        'https://doi.org/10.1000/ABC',
      ],
    ])
    expect(row!.problems).toEqual([])
    expect(row!.data).toMatchObject({
      type: 'article-journal',
      year: 2020,
      containerTitle: 'Nature',
      tier: '1',
      doi: '10.1000/abc',
    })
    expect(row!.data).not.toHaveProperty('publisher')
    expect(row!.data.contributors).toHaveLength(3)
  })

  it('names every problem, and fills the tier chosen for all rows', () => {
    const table = [
      ['النوع', 'العنوان', 'السنة', 'الرابط'],
      ['صفحة ويب', 'صفحة', 'قريبًا', 'example.org'],
      ['شيء', '', '', ''],
      ['كتاب', 'كتاب', '1999', ''],
      ['كتاب', 'كتاب', '1999', ''],
    ]
    const [page, unknown, book, twin] = rowsOf('references', table, { tier: '2' })
    expect(page!.problems).toHaveLength(3)
    expect(unknown!.problems).toHaveLength(2)
    expect(book!.problems).toEqual([])
    expect(book!.data.tier).toBe('2')
    expect(twin!.problems).toEqual([ar.import.problems.repeated(4)])
    expect(rowsOf('references', table)[2]!.problems).toHaveLength(1)
  })

  it('checks authors’ identifiers', () => {
    const [bad, good] = rowsOf('authors', [
      ['الاسم بالعربية', 'معرّف ORCID', 'البريد'],
      ['أ', '0000-0002-1825-0098', 'x'],
      ['ب', 'https://orcid.org/0000-0002-1825-0097', 'A@example.org'],
    ])
    expect(bad!.problems).toHaveLength(2)
    expect(good!.data).toEqual({
      nameAr: 'ب',
      orcid: '0000-0002-1825-0097',
      email: 'a@example.org',
    })
  })
})

describe('checkRows', () => {
  it('resolves names, and reports the missing, ambiguous and existing', async () => {
    const answers: Record<string, unknown[]> = {
      articles: [{ id: 9, titleAr: 'موجودة' }],
      'classification-nodes': [
        { id: 1, code: 'MAK-1', status: 'approved' },
        { id: 2, code: 'MAK-2', status: 'proposed' },
      ],
      authors: [
        { id: 3, nameAr: 'أحمد' },
        { id: 4, nameAr: 'منى' },
        { id: 5, nameAr: 'منى' },
      ],
      references: [{ id: 6, doi: '10.1000/a' }],
    }
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      Response.json({ docs: answers[String(url).split('/').pop()!] }),
    ) as unknown as typeof fetch
    const rows = rowsOf('articles', [
      ['العنوان', 'الموضع', 'المؤلفون', 'المراجع (DOI)', 'النص'],
      ['جديدة', 'mak-1', 'احمد', '10.1000/A', 'سطر\nسطر'],
      ['أخرى', 'MAK-2', 'منى؛ سعاد', '10.1000/zz', ''],
      ['موجودة', '', '', '', ''],
    ])
    const [fresh, faulty, existing] = await checkRows({ base: '/api', fetcher }, 'articles', rows)
    expect(fresh).toMatchObject({
      problems: [],
      data: { primaryNode: 1, authors: [3], references: [6] },
    })
    expect((fresh!.data.body as { root: { children: unknown[] } }).root.children).toHaveLength(2)
    expect(faulty!.problems).toHaveLength(4)
    expect(existing!.existing).toEqual({ id: 9 })
  })
})
