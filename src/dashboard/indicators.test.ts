import { describe, expect, it } from 'vitest'

import { type LiveRow, productionOf, qualityOf } from './indicators'

const row = (level: LiveRow['level'], refs: number, publishedAt = '2026-11-02T10:00:00Z') =>
  ({ level, references: Array.from({ length: refs }, (_, i) => i + 1), publishedAt }) as LiveRow

describe('production (Doc 1 §13.2)', () => {
  it('weighs items A=5, B=3, C=2, D=1; items without a level count but weigh nothing', () => {
    const p = productionOf([
      row('A', 0),
      row('A', 0),
      row('B', 0),
      row('C', 0),
      row('D', 0),
      row(null, 0),
    ])
    expect(p.levels).toEqual([
      { level: 'A', items: 2, units: 10 },
      { level: 'B', items: 1, units: 3 },
      { level: 'C', items: 1, units: 2 },
      { level: 'D', items: 1, units: 1 },
    ])
    expect(p).toMatchObject({ items: 6, units: 16, unlevelled: 1 })
  })

  it('counts items published since the first of the month', () => {
    const now = new Date('2026-12-07T12:00:00Z')
    const p = productionOf(
      [
        row('A', 0, '2026-12-01T00:00:00Z'),
        row('B', 0, '2026-11-30T23:59:59Z'),
        { level: 'C' } as LiveRow,
      ],
      now,
    )
    expect(p.thisMonth).toBe(1)
  })

  it('is all zeros with nothing published', () => {
    expect(productionOf([])).toMatchObject({ items: 0, units: 0, unlevelled: 0, thisMonth: 0 })
  })
})

describe('quality: minimum references by level', () => {
  it('compares each levelled article with its level’s minimum (A 10, B 6, C 3, D 1)', () => {
    const q = qualityOf([
      row('A', 10),
      row('A', 9),
      row('B', 6),
      row('C', 2),
      row('D', 1),
      row('D', 0),
      row(null, 20),
    ])
    expect(q.references).toEqual({ met: 3, of: 6, unlevelled: 1 })
  })

  it('treats a missing reference list as none', () => {
    expect(qualityOf([{ level: 'D' } as LiveRow]).references).toEqual({
      met: 0,
      of: 1,
      unlevelled: 0,
    })
  })
})
