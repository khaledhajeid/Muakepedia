import { describe, expect, it } from 'vitest'

import { draw, drawArticles, quarterOf } from './sample'
import { isChecked, unfinished } from './sampleChecks'

const items = Array.from({ length: 20 }, (_, id) => ({ id, level: id < 19 ? 'A' : 'D' }))

describe('the quarterly sample', () => {
  it('draws distinct items, never more than there are', () => {
    const drawn = draw(items, 8)
    expect(new Set(drawn).size).toBe(8)
    expect(draw(items, 50)).toHaveLength(20)
    expect(draw(items, 0)).toEqual([])
    expect(draw([], 5)).toEqual([])
    expect(items.map((i) => i.id)).toEqual([...Array(20).keys()])
  })

  it('gives every item the same chance', () => {
    const times = new Map<number, number>()
    for (let i = 0; i < 4000; i++) {
      for (const { id } of draw(items, 5)) times.set(id, (times.get(id) ?? 0) + 1)
    }
    // 1000 expected each, standard deviation 27.
    for (const { id } of items) expect(Math.abs((times.get(id) ?? 0) - 1000)).toBeLessThan(200)
  })

  it('always holds one article of a level reviewed by yearly sample', () => {
    for (let i = 0; i < 50; i++) {
      const drawn = drawArticles(items, 3, ['D'])
      expect(drawn).toHaveLength(3)
      expect(new Set(drawn).size).toBe(3)
      expect(drawn.some((a) => a.level === 'D')).toBe(true)
    }
    expect(drawArticles(items, 3, ['B'])).toHaveLength(3)
    expect(drawArticles(items, 0, ['D'])).toEqual([])
  })

  it('names the quarter in UTC', () => {
    expect(quarterOf(new Date('2026-12-31T23:59:59Z'))).toBe('2026-Q4')
    expect(quarterOf(new Date('2027-01-01T00:00:00Z'))).toBe('2027-Q1')
    expect(quarterOf(new Date('2027-07-15T00:00:00Z'))).toBe('2027-Q3')
  })

  it('is finished when every row is answered and every error explained', () => {
    const ok = { metadata: 'ok', sources: 'ok', links: 'notApplicable', terminology: 'ok' } as const
    expect(isChecked(ok)).toBe(true)
    expect(isChecked({ ...ok, links: null })).toBe(false)
    const issue = { ...ok, links: 'issue' } as const
    expect(unfinished([ok, issue, { ...issue, note: '  ' }, { ...issue, note: 'رابط' }, {}])).toBe(
      3,
    )
  })
})
