import { describe, expect, it } from 'vitest'

import {
  leadName,
  normalizeDoi,
  normalizeIsbn,
  normalizeIssn,
  REFERENCE_TYPES,
  toCsl,
  TYPE_DETAILS,
  TYPE_REQUIRED,
  validDate,
} from '@/lib/csl'

describe('normalizeDoi', () => {
  it('accepts the bare DOI, a doi: prefix or a doi.org URL, and lower-cases it', () => {
    for (const input of [
      '10.1038/NATURE12373',
      'doi:10.1038/nature12373',
      'https://doi.org/10.1038/nature12373',
      'http://dx.doi.org/10.1038/nature12373',
      '  https://www.doi.org/10.1038%2Fnature12373 ',
    ]) {
      expect(normalizeDoi(input)).toBe('10.1038/nature12373')
    }
    expect(normalizeDoi('10.1000.10/abc(def)')).toBe('10.1000.10/abc(def)')
  })

  it('refuses what is not a DOI', () => {
    for (const input of [
      '',
      'nature12373',
      '10.12/x',
      '11.1038/x',
      '10.1038/',
      '10.1038/a b',
      '%E0',
    ]) {
      expect(normalizeDoi(input)).toBeNull()
    }
  })
})

describe('normalizeIsbn', () => {
  it('accepts valid ISBN-13 and ISBN-10, with hyphens, a prefix or Arabic-Indic digits', () => {
    expect(normalizeIsbn('978-0-306-40615-7')).toBe('9780306406157')
    expect(normalizeIsbn('ISBN 0-306-40615-2')).toBe('0306406152')
    expect(normalizeIsbn('0-8044-2957-x')).toBe('080442957X')
    expect(normalizeIsbn('٩٧٨٠٣٠٦٤٠٦١٥٧')).toBe('9780306406157')
  })

  it('refuses a wrong check digit or length', () => {
    expect(normalizeIsbn('978-0-306-40615-8')).toBeNull()
    expect(normalizeIsbn('0-306-40615-3')).toBeNull()
    expect(normalizeIsbn('12345')).toBeNull()
    expect(normalizeIsbn('9770306406157')).toBeNull()
  })
})

describe('normalizeIssn', () => {
  it('checks the check character and stores the hyphenated form', () => {
    expect(normalizeIssn('0028-0836')).toBe('0028-0836')
    expect(normalizeIssn('ISSN 00280836')).toBe('0028-0836')
    expect(normalizeIssn('2049-369x')).toBe('2049-369X')
    expect(normalizeIssn('0028-0837')).toBeNull()
    expect(normalizeIssn('0028-083')).toBeNull()
  })
})

describe('validDate', () => {
  it('knows month lengths and leap years', () => {
    expect(validDate(2024)).toBe(true)
    expect(validDate(2024, 2, 29)).toBe(true)
    expect(validDate(2023, 2, 29)).toBe(false)
    expect(validDate(1900, 2, 29)).toBe(false)
    expect(validDate(2000, 2, 29)).toBe(true)
    expect(validDate(2024, 4, 31)).toBe(false)
    expect(validDate(2024, 13)).toBe(false)
  })

  it('refuses a day without a month', () => {
    expect(validDate(2024, null, 5)).toBe(false)
  })
})

describe('toCsl', () => {
  it('maps a journal article to CSL-JSON, with names by role and date parts', () => {
    expect(
      toCsl({
        type: 'article-journal',
        title: ' Glucose signalling ',
        language: 'en',
        contributors: [
          { role: 'author', kind: 'person', family: 'Smith', given: 'Jane' },
          { role: 'author', kind: 'organization', name: 'WHO' },
          { role: 'translator', kind: 'person', family: 'الخوارزمي' },
          { role: 'author', kind: 'person', family: ' ', given: '' },
        ],
        year: 2020,
        month: 3,
        containerTitle: 'Nature',
        volume: '580',
        issue: '7',
        page: '45–67',
        publisher: 'left out: journals have no publisher here',
        doi: '10.1038/x1',
        issn: '0028-0836',
        url: 'https://example.org/a',
        accessed: '2026-11-30T21:00:00.000Z',
      }),
    ).toEqual({
      type: 'article-journal',
      title: 'Glucose signalling',
      language: 'en',
      author: [{ family: 'Smith', given: 'Jane' }, { literal: 'WHO' }],
      translator: [{ family: 'الخوارزمي' }],
      issued: { 'date-parts': [[2020, 3]] },
      'container-title': 'Nature',
      volume: '580',
      issue: '7',
      page: '45–67',
      DOI: '10.1038/x1',
      ISSN: '0028-0836',
      URL: 'https://example.org/a',
      accessed: { 'date-parts': [[2026, 11, 30]] },
    })
  })

  it('leaves out the date when there is none, and an access date without a URL', () => {
    const item = toCsl({
      type: 'manuscript',
      title: 'مخطوط',
      archive: 'دار الكتب',
      accessed: '2026-01-01',
    })
    expect(item).toEqual({ type: 'manuscript', title: 'مخطوط', archive: 'دار الكتب' })
  })

  it('uses a single name as a literal', () => {
    expect(toCsl({ title: 'x', contributors: [{ given: 'أفلاطون' }] }).author).toEqual([
      { literal: 'أفلاطون' },
    ])
  })
})

describe('type rules', () => {
  it('only require details a type actually shows', () => {
    for (const type of REFERENCE_TYPES) {
      for (const field of TYPE_REQUIRED[type] ?? []) expect(TYPE_DETAILS[type]).toContain(field)
    }
  })
})

describe('leadName', () => {
  it('is the first named contributor', () => {
    expect(leadName([{ family: '' }, { kind: 'organization', name: 'اليونسكو' }])).toBe('اليونسكو')
    expect(leadName([])).toBeUndefined()
  })
})
