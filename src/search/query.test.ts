import { describe, expect, it } from 'vitest'

import {
  exactCodeHit,
  filterClauses,
  MAX_PAGE,
  parseSearchParams,
  type SearchHit,
  searchHref,
} from './query'

describe('parseSearchParams', () => {
  it('keeps checked values and drops the rest', () => {
    expect(
      parseSearchParams({
        q: '  الخلية   الحية ',
        kind: 'article',
        domain: 'MAK-QZA',
        field: 'MAK-QZB',
        level: 'B',
        page: '3',
      }),
    ).toEqual({
      q: 'الخلية الحية',
      kind: 'article',
      domain: 'MAK-QZA',
      field: 'MAK-QZB',
      level: 'B',
      page: 3,
    })
  })

  it('never lets filter syntax through', () => {
    const req = parseSearchParams({
      kind: 'article" OR kind = "node',
      domain: 'MAK-QZA" OR 1=1',
      field: 'x',
      level: 'E',
      page: '-1',
    })
    expect(req).toMatchObject({ kind: null, domain: null, field: null, level: null, page: 1 })
    expect(filterClauses(req)).toEqual([])
  })

  it('takes the first of repeated parameters and caps the query and page', () => {
    const req = parseSearchParams({ q: ['أ'.repeat(300), 'ب'], page: '999' })
    expect(req.q).toHaveLength(200)
    expect(req.page).toBe(MAX_PAGE)
  })

  it('drops a field without its domain and a level outside articles', () => {
    expect(parseSearchParams({ field: 'MAK-QZB' }).field).toBeNull()
    expect(parseSearchParams({ kind: 'concept', level: 'A' }).level).toBeNull()
    expect(parseSearchParams({ level: 'A' }).level).toBe('A')
  })
})

describe('filterClauses', () => {
  const req = { kind: 'article', domain: 'MAK-QZA', field: null, level: 'C' } as const

  it('writes one clause per set facet', () => {
    expect(filterClauses(req)).toEqual(['kind = "article"', 'domain = "MAK-QZA"', 'level = "C"'])
  })

  it('leaves out the facet being counted', () => {
    expect(filterClauses(req, 'domain')).toEqual(['kind = "article"', 'level = "C"'])
  })
})

describe('searchHref', () => {
  it('writes only what is set, page one left out', () => {
    expect(searchHref('/بحث', { q: 'خلية', kind: 'article', page: 1 })).toBe(
      '/بحث?q=%D8%AE%D9%84%D9%8A%D8%A9&kind=article',
    )
    expect(searchHref('/بحث', { domain: 'MAK-QZA', page: 2 })).toBe('/بحث?domain=MAK-QZA&page=2')
    expect(searchHref('/بحث', {})).toBe('/بحث')
  })
})

describe('exactCodeHit', () => {
  const hit = { code: 'MAA-000012', href: '/مقالة/x' } as SearchHit
  it('finds the hit whose code was typed, in any case', () => {
    expect(exactCodeHit(' maa-000012 ', [hit])).toBe(hit)
  })
  it('ignores words and other codes', () => {
    expect(exactCodeHit('خلية', [hit])).toBeNull()
    expect(exactCodeHit('MAA-000013', [hit])).toBeNull()
  })
})
