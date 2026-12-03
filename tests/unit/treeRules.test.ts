import { describe, expect, it } from 'vitest'

import { normalizeArabic } from '@/lib/arabicNormalize'
import { linkIssues, NODE_CODE, normalizeCode, placementIssues, type Level } from '@/tree/rules'

describe('NODE_CODE (§9.2)', () => {
  it.each(['MAK-NUR', 'MAK-NSC', 'MAK-ZZZ'])('accepts %s', (code) => {
    expect(NODE_CODE.test(code)).toBe(true)
  })
  it.each(['MAK-NU', 'MAK-NURS', 'mak-nur', 'MAA-NUR', 'MAK-N1R', 'MAK_NUR', ' MAK-NUR', 'MAK-ن'])(
    'rejects %s',
    (code) => {
      expect(NODE_CODE.test(code)).toBe(false)
    },
  )
  it('normalizeCode trims and upper-cases strings only', () => {
    expect(normalizeCode(' mak-nur ')).toBe('MAK-NUR')
    expect(normalizeCode(null)).toBe(null)
  })
})

describe('placementIssues (§4)', () => {
  const parent = (level: Level, status: 'approved' | 'archived' = 'approved') => ({
    id: 1,
    level,
    status,
  })

  it('accepts a domain with no parent, and each level one below its parent', () => {
    expect(placementIssues('L1', null, null)).toEqual([])
    expect(placementIssues('L2', parent('L1'), 'genusSpecies')).toEqual([])
    expect(placementIssues('L5', parent('L4'), 'instance')).toEqual([])
  })

  it.each([
    ['L1', parent('L1'), null, 'rootHasParent'],
    ['L2', null, 'genusSpecies', 'parentRequired'],
    ['L3', parent('L1'), 'wholePart', 'levelMismatch'],
    ['L3', parent('L3'), 'wholePart', 'levelMismatch'],
    ['L2', parent('L1', 'archived'), 'genusSpecies', 'parentArchived'],
    ['L2', parent('L1'), null, 'relationRequired'],
  ] as const)('%s under %o (%s) → %s', (level, p, rel, issue) => {
    expect(placementIssues(level, p, rel).map((i) => i.issue)).toContain(issue)
  })
})

describe('normalizeArabic', () => {
  it.each([
    ['الإحصاء', 'الاحصاء'],
    ['أحياء', 'احياء'],
    ['آداب', 'اداب'],
    ['مُوَاكِب', 'مواكب'],
    ['الحـــوسبة', 'الحوسبه'],
    ['علم الحياة', 'علم الحياه'],
    ['مستوى', 'مستوي'],
    ['  علوم   التمريض ', 'علوم التمريض'],
    ['Nursing Sciences', 'nursing sciences'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeArabic(input)).toBe(expected)
  })
})

describe('linkIssues (§4.4)', () => {
  const end = (id: number, path: string, status: 'approved' | 'archived' = 'approved') => ({
    id,
    path,
    status,
  })

  it('accepts a link across branches', () => {
    expect(linkIssues(end(5, '/1/5/'), end(9, '/2/9/'))).toEqual([])
  })
  it('rejects a self-link', () => {
    expect(linkIssues(end(5, '/1/5/'), end(5, '/1/5/'))).toEqual(['selfLink'])
  })
  it('rejects restating the hierarchy, in either direction', () => {
    expect(linkIssues(end(1, '/1/'), end(5, '/1/5/'))).toContain('hierarchyLink')
    expect(linkIssues(end(5, '/1/5/'), end(1, '/1/'))).toContain('hierarchyLink')
  })
  it('does not confuse ids that share digits', () => {
    expect(linkIssues(end(1, '/1/'), end(15, '/15/'))).toEqual([])
  })
  it('rejects an archived end', () => {
    expect(linkIssues(end(5, '/1/5/'), end(9, '/2/9/', 'archived'))).toEqual(['archivedEnd'])
  })
})
