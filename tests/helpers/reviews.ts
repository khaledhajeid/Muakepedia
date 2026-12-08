/** Recorded reviews meeting level C's minimum (Doc 2 table 7), for articles tests publish. */
export const REVIEWED_C = [
  {
    kind: 'editorial' as const,
    reviewerName: 'المحرر العلمي',
    completedAt: '2026-11-01T12:00:00Z',
  },
  { kind: 'internal' as const, reviewerName: 'مراجع داخلي', completedAt: '2026-11-02T12:00:00Z' },
]

/** Level D's double terminology check. */
export const REVIEWED_D = [
  { kind: 'terminology' as const, reviewerName: 'مدقق أول', completedAt: '2026-11-01T12:00:00Z' },
  { kind: 'terminology' as const, reviewerName: 'مدقق ثانٍ', completedAt: '2026-11-02T12:00:00Z' },
]

/** Enough for every level: scientific editing, external peer review, two terminology checks. */
export const REVIEWED_ALL = [
  ...REVIEWED_C.slice(0, 1),
  ...REVIEWED_D,
  {
    kind: 'external' as const,
    reviewerName: 'محكّم خارجي',
    completedAt: '2026-11-03T12:00:00Z',
  },
]
