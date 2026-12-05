import { describe, expect, it } from 'vitest'

import type { CslItem } from '@/lib/csl'

import {
  citedReferenceIds,
  collectCitations,
  formatCitation,
  isArabicReference,
  yearSuffixes,
} from './citations'

const book = (over: Partial<CslItem> = {}): CslItem => ({
  type: 'book',
  title: 'تكوين العقل العربي',
  language: 'ar',
  author: [{ family: 'الجابري', given: 'محمد عابد' }],
  issued: { 'date-parts': [[1984]] },
  ...over,
})

const en = (over: Partial<CslItem> = {}): CslItem => ({
  type: 'article-journal',
  title: 'Attention and memory',
  language: 'en',
  author: [{ family: 'Smith', given: 'J.' }],
  issued: { 'date-parts': [[2010]] },
  ...over,
})

describe('formatCitation', () => {
  it('cites Arabic works with Arabic forms', () => {
    expect(formatCitation({}, book())).toBe('(الجابري، 1984)')
    expect(formatCitation({ locator: '25' }, book())).toBe('(الجابري، 1984، ص 25)')
    expect(formatCitation({ mode: 'narrative', locator: '25 - 27' }, book())).toBe(
      'الجابري (1984، ص 25–27)',
    )
    expect(formatCitation({ volume: '2', locator: '15' }, book())).toBe(
      '(الجابري، 1984، ج 2، ص 15)',
    )
    expect(formatCitation({ locatorType: 'folio', locator: '12ب' }, book())).toBe(
      '(الجابري، 1984، ورقة 12ب)',
    )
  })

  it('cites other works with APA English forms', () => {
    expect(formatCitation({ locator: '5' }, en())).toBe('(Smith, 2010, p. 5)')
    expect(formatCitation({ locator: '5-9' }, en())).toBe('(Smith, 2010, pp. 5–9)')
    expect(formatCitation({ locatorType: 'paragraph', locator: '4' }, en())).toBe(
      '(Smith, 2010, para. 4)',
    )
    expect(formatCitation({ mode: 'narrative' }, en())).toBe('Smith (2010)')
  })

  it('names two authors, then the first et al.', () => {
    const two = [{ family: 'حسن' }, { family: 'علي' }]
    expect(formatCitation({}, book({ author: two }))).toBe('(حسن وعلي، 1984)')
    expect(formatCitation({}, book({ author: [...two, { family: 'سالم' }] }))).toBe(
      '(حسن وآخرون، 1984)',
    )
    const twoEn = [{ family: 'Smith' }, { family: 'Jones' }]
    expect(formatCitation({}, en({ author: twoEn }))).toBe('(Smith & Jones, 2010)')
    expect(formatCitation({ mode: 'narrative' }, en({ author: twoEn }))).toBe(
      'Smith and Jones (2010)',
    )
    expect(formatCitation({}, en({ author: [...twoEn, { family: 'Lee' }] }))).toBe(
      '(Smith et al., 2010)',
    )
  })

  it('falls back to editors, organizations, the title and "no date"', () => {
    expect(formatCitation({}, book({ author: undefined, editor: [{ family: 'زيد' }] }))).toBe(
      '(زيد، 1984)',
    )
    expect(formatCitation({}, book({ author: [{ literal: 'مجمع اللغة العربية' }] }))).toBe(
      '(مجمع اللغة العربية، 1984)',
    )
    expect(
      formatCitation({}, book({ author: undefined, title: 'كتاب الأغاني الكبير في الأدب' })),
    ).toBe('(«كتاب الأغاني الكبير في»، 1984)')
    expect(formatCitation({}, book({ issued: undefined }))).toBe('(الجابري، د.ت)')
    expect(formatCitation({}, en({ issued: undefined }))).toBe('(Smith, n.d.)')
  })

  it('cites a source read through another "as cited in" the one read (Doc 2 §5.2.3)', () => {
    const via = { secondary: true, originalAuthor: 'ابن خلدون', originalYear: '1377' }
    expect(formatCitation({ ...via, locator: '40' }, book())).toBe(
      '(ابن خلدون، 1377، نقلًا عن الجابري، 1984، ص 40)',
    )
    expect(formatCitation({ ...via, mode: 'narrative' }, book())).toBe(
      'ابن خلدون (1377، نقلًا عن الجابري، 1984)',
    )
    expect(formatCitation({ secondary: true, originalAuthor: 'Rabbitt' }, en())).toBe(
      '(Rabbitt, as cited in Smith, 2010)',
    )
    // The original is ignored unless the citation is marked as secondary.
    expect(formatCitation({ originalAuthor: 'Rabbitt' }, en())).toBe('(Smith, 2010)')
  })

  it('adds the year letter', () => {
    expect(formatCitation({}, book(), 'أ')).toBe('(الجابري، 1984أ)')
    expect(formatCitation({}, en({ issued: undefined }), 'b')).toBe('(Smith, n.d.-b)')
  })
})

describe('isArabicReference', () => {
  it('follows the language, else the script', () => {
    expect(isArabicReference(book())).toBe(true)
    expect(isArabicReference(book({ language: 'fa' }))).toBe(true)
    expect(isArabicReference(book({ language: 'en' }))).toBe(false)
    expect(isArabicReference(book({ language: undefined }))).toBe(true)
    expect(isArabicReference(en({ language: undefined }))).toBe(false)
  })
})

describe('yearSuffixes', () => {
  it('letters same-author, same-year works by title', () => {
    const map = yearSuffixes([
      { id: 1, csl: en({ title: 'Zebra' }) },
      { id: 2, csl: en({ title: 'Apple' }) },
      { id: 3, csl: en({ issued: { 'date-parts': [[2011]] } }) },
      { id: 4, csl: book({ title: 'ب' }) },
      { id: 5, csl: book({ title: 'أ' }) },
      { id: 2, csl: en({ title: 'Apple' }) },
    ])
    expect(Object.fromEntries(map)).toEqual({ '2': 'a', '1': 'b', '5': 'أ', '4': 'ب' })
  })
})

describe('collectCitations', () => {
  const cite = (id: string, reference: unknown) => ({
    type: 'inlineBlock',
    fields: { id, blockType: 'citation', reference },
  })
  const body = {
    root: {
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', text: 'نص' }, cite('a', 7)] },
        {
          type: 'paragraph',
          children: [
            {
              type: 'inlineBlock',
              fields: {
                id: 'f',
                blockType: 'footnote',
                note: {
                  root: {
                    type: 'root',
                    children: [{ type: 'paragraph', children: [cite('b', 9)] }],
                  },
                },
              },
            },
            cite('c', { id: 7, csl: {} }),
            cite('d', null),
          ],
        },
      ],
    },
  }

  it('finds citations in reading order, inside footnotes too', () => {
    expect(collectCitations(body).map((c) => c.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('lists cited reference ids once, populated or not', () => {
    expect(citedReferenceIds(body)).toEqual([7, 9])
    expect(citedReferenceIds(null)).toEqual([])
  })
})
