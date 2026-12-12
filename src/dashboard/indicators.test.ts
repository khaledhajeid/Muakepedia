import { describe, expect, it } from 'vitest'

import { DEFAULT_STANDARDS as S } from '@/editorial/standards'
import type { SourceTier } from '@/lib/csl'

import { linksOf, type LiveRow, productionOf, qualityOf, signedKey } from './indicators'

/** An article of `level` citing references 1…`refs`. */
const row = (level: LiveRow['level'], refs: number, publishedAt = '2026-11-02T10:00:00Z') =>
  ({ level, references: Array.from({ length: refs }, (_, i) => i + 1), publishedAt }) as LiveRow

/** References 1–50, each in the first tier unless `overrides` says otherwise. */
const tiers = (overrides: Record<number, SourceTier | null> = {}) =>
  new Map<number, SourceTier | null>(
    Array.from({ length: 50 }, (_, i) => [i + 1, i + 1 in overrides ? overrides[i + 1] : '1']),
  )

describe('production (Doc 1 §13.2)', () => {
  it('weighs items A=5, B=3, C=2, D=1; items without a level count but weigh nothing', () => {
    const p = productionOf(
      [row('A', 0), row('A', 0), row('B', 0), row('C', 0), row('D', 0), row(null, 0)],
      S,
    )
    expect(p.levels).toEqual([
      { level: 'A', weight: 5, items: 2, units: 10 },
      { level: 'B', weight: 3, items: 1, units: 3 },
      { level: 'C', weight: 2, items: 1, units: 2 },
      { level: 'D', weight: 1, items: 1, units: 1 },
    ])
    expect(p).toMatchObject({ items: 6, units: 16, unlevelled: 1, target: S.target })
  })

  it('uses the weights in force', () => {
    const standards = { ...S, levels: { ...S.levels, A: { ...S.levels.A, weight: 8 } } }
    expect(productionOf([row('A', 0)], standards).units).toBe(8)
  })

  it('counts items published since the first of the month', () => {
    const now = new Date('2026-12-07T12:00:00Z')
    const p = productionOf(
      [
        row('A', 0, '2026-12-01T00:00:00Z'),
        row('B', 0, '2026-11-30T23:59:59Z'),
        { level: 'C' } as LiveRow,
      ],
      S,
      now,
    )
    expect(p.thisMonth).toBe(1)
  })

  it('is all zeros with nothing published', () => {
    expect(productionOf([], S)).toMatchObject({ items: 0, units: 0, unlevelled: 0, thisMonth: 0 })
  })
})

describe('quality: minimum references and tiers by level', () => {
  it('compares each levelled article with its level’s minimum (A 10, B 6, C 3, D 1)', () => {
    const q = qualityOf(
      [
        row('A', 10),
        row('A', 9),
        row('B', 6),
        row('C', 2),
        row('D', 1),
        row('D', 0),
        row(null, 20),
      ],
      S,
      tiers(),
    )
    expect(q.references).toEqual({ met: 3, of: 6, unlevelled: 1, fewer: 3, tiers: 1 })
  })

  it('applies the tier rule: A mostly tier 1, B half, C one, D tiers 1–2 only', () => {
    // References 1–5 tier 1, 6–10 tier 2: exactly half.
    const half = tiers({ 6: '2', 7: '2', 8: '2', 9: '2', 10: '2' })
    expect(qualityOf([row('A', 10)], S, half).references).toMatchObject({ met: 0, tiers: 1 })
    expect(qualityOf([row('B', 10)], S, half).references).toMatchObject({ met: 1, tiers: 0 })
    const noneFirst = tiers({ 1: '2', 2: '3', 3: null })
    expect(qualityOf([row('C', 3)], S, noneFirst).references).toMatchObject({ met: 0, tiers: 1 })
    expect(qualityOf([row('D', 1)], S, tiers({ 1: '2' })).references.met).toBe(1)
    expect(qualityOf([row('D', 2)], S, tiers({ 2: '3' })).references.met).toBe(0)
  })

  it('treats a missing reference list as none', () => {
    expect(qualityOf([{ level: 'D' } as LiveRow], S, tiers()).references).toEqual({
      met: 0,
      of: 1,
      unlevelled: 0,
      fewer: 1,
      tiers: 1,
    })
  })
})

describe('quality: checklist passed (P2-21)', () => {
  it('counts live articles whose current version has a signed checklist', () => {
    const live = (id: number, versionNumber: string) =>
      ({ id, versionNumber, level: 'C', references: [] }) as unknown as LiveRow
    const rows = [live(1, '1.1'), live(2, '2.0'), live(3, '1.0')]
    // Article 1 was signed for an older version only; article 3 has none.
    const signed = new Set([signedKey(1, '1.0'), signedKey(2, '2.0')])
    expect(qualityOf(rows, S, tiers(), signed).checklist).toEqual({ met: 1, of: 3 })
    expect(qualityOf([], S, tiers()).checklist).toEqual({ met: 0, of: 0 })
  })

  describe('minimum semantic links (P2-24)', () => {
    const art = (id: number, relations: { article: number; type: string }[] = []) =>
      ({ id, relations }) as unknown as LiveRow

    it('counts links from both ends, between published articles only', () => {
      // 2 is below 1; 3 is related to 1 only; 4 links to an unpublished article (99).
      const rows = [
        art(1),
        art(2, [{ article: 1, type: 'broader' }]),
        art(3, [{ article: 1, type: 'related' }]),
        art(4, [{ article: 99, type: 'broader' }]),
      ]
      expect(linksOf(rows, null)).toEqual({ met: 2, of: 4 })
      expect(linksOf(rows, 2)).toEqual({ met: 1, of: 4 })
    })
  })
})
