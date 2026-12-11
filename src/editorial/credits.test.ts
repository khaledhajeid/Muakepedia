import { describe, expect, it } from 'vitest'

import { independentReviews } from './authorship'
import { creditedReviewers } from './credits'

const names: Record<number, string> = { 1: 'سارة', 2: 'خالد' }

describe('credits (Doc 2 §10)', () => {
  it('names only the reviewers who consented, once each, under their most demanding review', () => {
    expect(
      creditedReviewers(
        [
          { kind: 'editorial', reviewer: 1, credited: true },
          { kind: 'external', reviewer: { id: 1 }, credited: true },
          { kind: 'internal', reviewer: 2, credited: false },
          { kind: 'specialist', reviewerName: ' د. منى ', credited: true },
          { kind: 'terminology', reviewerName: '', credited: true },
        ],
        (id) => names[id],
      ),
    ).toEqual([
      { name: 'سارة', kind: 'external' },
      { name: 'د. منى', kind: 'specialist' },
    ])
  })

  it('leaves out reviews by the article’s authors', () => {
    const reviews = [
      { kind: 'editorial', reviewer: 1 },
      { kind: 'internal', reviewer: 2 },
      { kind: 'external', reviewerName: 'محكّم' },
    ]
    expect(independentReviews(reviews, new Set([2]))).toEqual([reviews[0], reviews[2]])
  })
})
