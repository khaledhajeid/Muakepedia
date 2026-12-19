import { describe, expect, it } from 'vitest'

import { articleDocument, bodyText, conceptDocument, nodeDocument } from './documents'
import { synonymMatcher } from './synonyms'

const para = (...texts: string[]) => ({
  type: 'paragraph',
  children: texts.map((text) => ({ type: 'text', text })),
})

const body = (...children: unknown[]) => ({ root: { type: 'root', children } })

describe('bodyText', () => {
  it('keeps words apart across blocks, list items and footnotes', () => {
    const state = body(
      para('الخلية'),
      {
        type: 'list',
        children: [
          { type: 'listitem', children: [{ type: 'text', text: 'نواة' }] },
          { type: 'listitem', children: [{ type: 'text', text: 'غشاء' }] },
        ],
      },
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'نص' },
          {
            type: 'inlineBlock',
            fields: { blockType: 'footnote', note: body(para('حاشية')) },
          },
        ],
      },
    )
    expect(bodyText(state)).toBe('الخلية نواة غشاء نص حاشية')
  })

  it('reads nothing from an empty body', () => {
    expect(bodyText(null)).toBe('')
  })
})

describe('articleDocument', () => {
  const doc = articleDocument({
    id: 12,
    code: 'MAA-000012',
    slug: 'الخلية',
    titleAr: 'الخليّة',
    titleEn: 'Cell',
    summary: ' وحدة الحياة. ',
    keywords: ['بيولوجيا', 'Cell'],
    body: body(para('تدرس البيولوجيا والكيمياء الخلايا.')),
    level: 'B',
    publishedAt: '2026-12-01T09:00:00.000Z',
    placement: { codes: ['MAK-LIF', 'MAK-BIO', 'MAK-CEL'] },
  })

  it('shows the text as written and searches it folded', () => {
    expect(doc).toMatchObject({
      id: 'article-12',
      kind: 'article',
      code: 'MAA-000012',
      href: '/مقالة/الخلية',
      title: 'الخليّة',
      titleEn: 'Cell',
      summary: 'وحدة الحياة.',
      s_title: 'الخليه',
      s_names: 'cell · بيولوجيا',
      s_summary: 'وحده الحياه.',
    })
    expect(doc.s_body).toBe('تدرس البيولوجيا والكيمياء الخلايا.')
    expect(doc.s_stems).toBe('الكيمياء')
    expect(doc.s_syn).toBe('')
  })

  it('carries the other names of the terms it mentions', () => {
    const withSynonyms = articleDocument(
      {
        id: 2,
        code: 'MAA-000002',
        slug: 's',
        titleAr: 'تاريخ الحاسوب',
        placement: { codes: [] },
      },
      synonymMatcher([['حاسوب', 'كمبيوتر', 'Computer']]),
    )
    expect(withSynonyms.s_syn).toBe('computer · كمبيوتر')
  })

  it('carries the facets and the date', () => {
    expect(doc).toMatchObject({
      domain: 'MAK-LIF',
      field: 'MAK-BIO',
      nodes: ['MAK-LIF', 'MAK-BIO', 'MAK-CEL'],
      level: 'B',
      publishedAt: Date.parse('2026-12-01T09:00:00.000Z') / 1000,
    })
  })

  it('has no facets without a visible placement', () => {
    const bare = articleDocument({
      id: 1,
      code: 'MAA-000001',
      slug: 's',
      titleAr: 'ع',
      placement: { codes: [] },
    })
    expect(bare).toMatchObject({ domain: null, field: null, nodes: [], publishedAt: null })
  })
})

describe('conceptDocument', () => {
  it('searches all its terms and shows the original preferred one', () => {
    const doc = conceptDocument({
      id: 3,
      code: 'MAC-000003',
      nameAr: 'حاسوب',
      definition: 'آلة',
      scopeNote: 'نطاق',
      terms: [
        { text: 'حاسوب', form: 'arabic', usage: 'preferred' },
        { text: 'كمبيوتر', form: 'arabic', usage: 'alternate' },
        { text: 'Computer', form: 'original', usage: 'preferred' },
      ],
      placement: { codes: ['MAK-TEC'] },
    })
    expect(doc).toMatchObject({
      id: 'concept-3',
      kind: 'concept',
      href: '/t/MAC-000003',
      titleEn: 'Computer',
      summary: 'آلة',
      s_names: 'كمبيوتر · computer',
      s_body: 'نطاق',
      domain: 'MAK-TEC',
      field: null,
      level: null,
    })
  })
})

describe('nodeDocument', () => {
  it('searches its other names and sits in its own chain', () => {
    const doc = nodeDocument({
      id: 7,
      code: 'MAK-BIO',
      nameAr: 'علم الأحياء',
      nameEn: 'Biology',
      synonymsAr: ['البيولوجيا'],
      alternatesEn: ['Life sciences'],
      definition: null,
      scope: null,
      placement: { codes: ['MAK-LIF', 'MAK-BIO'] },
    })
    expect(doc).toMatchObject({
      id: 'node-7',
      href: '/التصنيف/MAK-BIO',
      s_title: 'علم الاحياء',
      s_names: 'biology · البيولوجيا · life sciences',
      summary: null,
      domain: 'MAK-LIF',
      field: 'MAK-BIO',
    })
  })
})
