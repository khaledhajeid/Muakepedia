import { describe, expect, it } from 'vitest'

import {
  checkReferences,
  DEFAULT_STANDARDS,
  reviewDueFrom,
  sectionTemplate,
  standardsFrom,
} from './standards'

describe('standardsFrom', () => {
  it('uses the documents’ values until the global is first saved', () => {
    expect(standardsFrom(null)).toBe(DEFAULT_STANDARDS)
    expect(standardsFrom({})).toBe(DEFAULT_STANDARDS)
  })

  it('reads the saved global, a blank interval meaning “on a trigger”', () => {
    const s = standardsFrom({
      updatedAt: '2026-12-09T00:00:00Z',
      a: { minReferences: 12, tierRule: 'half', reviewMonths: null, weight: 6, sections: [] },
      b: { sections: [{ title: ' تعريف ' }, { title: '' }] },
      targetItems: 1200,
      targetDate: '2027-12-31T12:00:00.000Z',
    })
    expect(s.levels.A).toEqual({
      minReferences: 12,
      tierRule: 'half',
      reviewMonths: null,
      annualSample: false,
      sections: [],
      weight: 6,
    })
    expect(s.levels.B.sections).toEqual(['تعريف'])
    expect(s.target).toEqual({ items: 1200, by: '2027-12-31' })
  })
})

describe('checkReferences', () => {
  const A = DEFAULT_STANDARDS.levels.A
  it('needs the count and a majority of tier 1 for A', () => {
    expect(checkReferences(A, Array(10).fill('1'))).toEqual({ count: true, tiers: true })
    expect(checkReferences(A, [...Array(5).fill('1'), ...Array(5).fill('2')])).toEqual({
      count: true,
      tiers: false,
    })
    expect(checkReferences(A, Array(9).fill('1'))).toEqual({ count: false, tiers: true })
  })

  it('counts a reference with no tier as below tier 1', () => {
    expect(checkReferences(DEFAULT_STANDARDS.levels.C, [null, '2', '3']).tiers).toBe(false)
    expect(checkReferences(DEFAULT_STANDARDS.levels.D, [null]).tiers).toBe(false)
  })
})

describe('reviewDueFrom', () => {
  it('adds the level’s months, keeping the day where the month has it', () => {
    const from = new Date('2026-03-15T09:00:00Z')
    expect(reviewDueFrom({ reviewMonths: 12 }, from)).toBe('2027-03-15T00:00:00.000Z')
    expect(reviewDueFrom({ reviewMonths: 18 }, from)).toBe('2027-09-15T00:00:00.000Z')
    expect(reviewDueFrom({ reviewMonths: 1 }, new Date('2026-01-31T00:00:00Z'))).toBe(
      '2026-02-28T00:00:00.000Z',
    )
  })

  it('sets no date for a level reviewed on a trigger', () => {
    expect(reviewDueFrom({ reviewMonths: null }, new Date())).toBeNull()
  })
})

describe('sectionTemplate', () => {
  it('turns each section into an H2 followed by an empty paragraph', () => {
    const body = sectionTemplate(['تعريف', 'السياق'])
    expect(body.root.children.map((n) => n.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
    ])
    expect(body.root.children[0]).toMatchObject({
      tag: 'h2',
      children: [{ type: 'text', text: 'تعريف' }],
    })
  })
})
