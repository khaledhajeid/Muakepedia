import { describe, expect, it } from 'vitest'

import { meetsReviewGate, reviewerKey, reviewLevelOf, type ReviewRecord } from './review'

const r = (kind: string, reviewerName = kind): ReviewRecord => ({ kind, reviewerName })

describe('meetsReviewGate (Doc 2 table 7)', () => {
  it('A needs scientific editing and an external review', () => {
    expect(meetsReviewGate('A', [r('editorial'), r('specialist')])).toBe(false)
    expect(meetsReviewGate('A', [r('external')])).toBe(false)
    expect(meetsReviewGate('A', [r('editorial'), r('external')])).toBe(true)
  })

  it('B accepts a specialist review, internal or external', () => {
    expect(meetsReviewGate('B', [r('editorial'), r('internal')])).toBe(false)
    expect(meetsReviewGate('B', [r('editorial'), r('specialist')])).toBe(true)
    expect(meetsReviewGate('B', [r('editorial'), r('external')])).toBe(true)
  })

  it('C accepts any review independent of the author after editing', () => {
    expect(meetsReviewGate('C', [r('editorial')])).toBe(false)
    expect(meetsReviewGate('C', [r('internal')])).toBe(false)
    expect(meetsReviewGate('C', [r('editorial'), r('internal')])).toBe(true)
  })

  it('D needs two terminology checks by different people', () => {
    expect(meetsReviewGate('D', [r('terminology', 'أ'), r('terminology', ' أ ')])).toBe(false)
    expect(meetsReviewGate('D', [r('terminology', 'أ'), r('terminology', 'ب')])).toBe(true)
    expect(
      meetsReviewGate('D', [
        { kind: 'terminology', reviewer: 4 },
        { kind: 'terminology', reviewer: { id: 4 } },
      ]),
    ).toBe(false)
    expect(meetsReviewGate('D', null)).toBe(false)
  })
})

describe('reviewLevelOf (§15)', () => {
  it('declares the most demanding review recorded, and nothing unrecorded', () => {
    expect(reviewLevelOf([])).toBe('none')
    expect(reviewLevelOf([r('internal')])).toBe('editorial')
    expect(reviewLevelOf([r('editorial'), r('specialist')])).toBe('specialist')
    expect(reviewLevelOf([r('terminology')])).toBe('none')
    expect(reviewLevelOf([r('terminology', 'أ'), r('terminology', 'ب')])).toBe('terminology')
    expect(reviewLevelOf([r('editorial'), r('external')])).toBe('external')
  })
})

describe('reviewerKey', () => {
  it('tells reviewers apart by account, else by name', () => {
    expect(reviewerKey({ reviewer: 3, reviewerName: 'x' })).toBe('user:3')
    expect(reviewerKey({ reviewerName: '  فلان   الفلاني ' })).toBe('name:فلان الفلاني')
    expect(reviewerKey({})).toBeNull()
  })
})
