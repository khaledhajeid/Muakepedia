import { describe, expect, it } from 'vitest'

import {
  closesCircle,
  conflicts,
  countRelations,
  duplicates,
  hasHierarchy,
  inverse,
  meetsRelations,
  ownRows,
  relativeTo,
} from './relations'

describe('article relations (P2-24)', () => {
  it('reads a link from both ends', () => {
    expect(inverse('broader')).toBe('narrower')
    expect(inverse('narrower')).toBe('broader')
    expect(inverse('related')).toBe('related')
    const row = { from: 2, to: 1, type: 'broader' as const }
    expect(relativeTo(row, 2)).toEqual({ other: 1, type: 'broader' })
    expect(relativeTo(row, 1)).toEqual({ other: 2, type: 'narrower' })
    expect(relativeTo(row, 3)).toBeNull()
  })

  it('takes complete entries as links from the article', () => {
    expect(
      ownRows(5, [
        { article: 1, type: 'broader' },
        { article: { id: 2 }, type: 'related' },
        { article: null, type: 'related' },
        { article: 3, type: 'unknown' },
      ]),
    ).toEqual([
      { from: 5, to: 1, type: 'broader' },
      { from: 5, to: 2, type: 'related' },
    ])
  })

  it('counts each other article once, its own entry first', () => {
    const counts = countRelations(
      [
        { from: 1, to: 2, type: 'narrower' },
        { from: 2, to: 1, type: 'broader' }, // the same link, from the other end
        { from: 3, to: 1, type: 'related' },
        { from: 4, to: 5, type: 'related' }, // not about 1
      ],
      1,
    )
    expect(counts).toEqual({ broader: 0, narrower: 1, related: 1, total: 2 })
    expect(hasHierarchy(counts)).toBe(true)
    expect(meetsRelations(counts, null)).toBe(true)
    expect(meetsRelations(counts, 3)).toBe(false)
    expect(meetsRelations({ broader: 0, narrower: 0, related: 4, total: 4 }, 1)).toBe(false)
  })

  it('finds duplicates and contradictions', () => {
    const own = [
      { from: 1, to: 2, type: 'broader' as const },
      { from: 1, to: 3, type: 'related' as const },
      { from: 1, to: 2, type: 'related' as const },
    ]
    expect(duplicates(own)).toEqual([2])
    // 2 says 1 is narrower (consistent with 1 → 2 broader); 3 says 1 is broader (not).
    const theirs = [
      { from: 2, to: 1, type: 'narrower' as const },
      { from: 3, to: 1, type: 'broader' as const },
    ]
    expect(conflicts(own.slice(0, 2), theirs)).toEqual([own[1]])
  })

  it('refuses a circle of upward links through the article', () => {
    // 2 is under 3 and 3 under 1 (recorded downward from 1).
    const others = [
      { from: 2, to: 3, type: 'broader' as const },
      { from: 1, to: 3, type: 'narrower' as const },
    ]
    expect(closesCircle([...others, { from: 1, to: 2, type: 'broader' }], 1)).toBe(true)
    expect(closesCircle([...others, { from: 1, to: 2, type: 'narrower' }], 1)).toBe(false)
    expect(closesCircle([...others, { from: 1, to: 2, type: 'related' }], 1)).toBe(false)
  })
})
