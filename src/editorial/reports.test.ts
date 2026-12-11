import { describe, expect, it } from 'vitest'

import { coiGaps, declaresConflict, retentionCutoff, retentionYears } from './reports'

describe('conflict-of-interest declaration', () => {
  it('asks for details on each «yes» answer only', () => {
    expect(coiGaps({ financial: 'no', relations: 'no', other: 'no' })).toEqual([])
    expect(
      coiGaps({ financial: 'yes', relations: 'yes', relationsDetails: ' زميل ', other: 'yes' }),
    ).toEqual(['financial', 'other'])
    expect(coiGaps({ financial: 'yes', financialDetails: '   ' })).toEqual(['financial'])
    expect(coiGaps(null)).toEqual([])
  })

  it('flags a conflict when any answer is «yes»', () => {
    expect(declaresConflict({ financial: 'no', relations: 'no', other: 'no' })).toBe(false)
    expect(declaresConflict({ other: 'yes' })).toBe(true)
    expect(declaresConflict(undefined)).toBe(false)
  })
})

describe('retention', () => {
  it('accepts whole years from 1 to 100, and nothing else', () => {
    expect(retentionYears(5)).toBe(5)
    for (const v of [null, undefined, 0, -1, 2.5, 101, '5']) expect(retentionYears(v)).toBeNull()
  })

  it('puts the cutoff that many years before now', () => {
    const now = new Date('2026-12-12T02:00:00.000Z')
    expect(retentionCutoff(now, 3).toISOString()).toBe('2023-12-12T02:00:00.000Z')
    expect(now.toISOString()).toBe('2026-12-12T02:00:00.000Z')
  })
})
