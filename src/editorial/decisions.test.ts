import { describe, expect, it } from 'vitest'

import { decidedInPast, exceptionEntry, exceptionState, mayRecord } from './decisions'

describe('editorial decision log (P2-25)', () => {
  it('lets the Super Admin record policy exceptions and editors complaints and follow-ups', () => {
    expect(mayRecord('superAdmin', 'policyException')).toBe(true)
    expect(mayRecord('superAdmin', 'complaint')).toBe(true)
    expect(mayRecord('editor', 'policyException')).toBe(false)
    expect(mayRecord('editor', 'complaint')).toBe(true)
    expect(mayRecord('editor', 'followUp')).toBe(true)
    expect(mayRecord('reviewer', 'complaint')).toBe(false)
    // Entered by the server only.
    for (const kind of ['reviewException', 'reviewExceptionRevoked', 'withdrawal'] as const) {
      expect(mayRecord('superAdmin', kind)).toBe(false)
    }
  })

  it('enters a review exception when granted, given a new reason, or withdrawn', () => {
    const granted = exceptionState({ granted: true, reason: ' سبب ' })
    expect(granted).toEqual({ granted: true, reason: 'سبب' })
    expect(exceptionState({ granted: false, reason: 'بقايا' })).toEqual({
      granted: false,
      reason: null,
    })
    expect(exceptionEntry(null, granted)).toBe('reviewException')
    expect(exceptionEntry(granted, granted)).toBeNull()
    expect(exceptionEntry(granted, { granted: true, reason: 'سبب آخر' })).toBe('reviewException')
    expect(exceptionEntry(granted, { granted: false, reason: null })).toBe('reviewExceptionRevoked')
    expect(exceptionEntry(null, { granted: false, reason: null })).toBeNull()
    expect(
      exceptionEntry({ granted: false, reason: null }, { granted: false, reason: null }),
    ).toBeNull()
  })

  it('refuses decisions dated in the future', () => {
    const now = new Date('2026-12-13T12:00:00Z')
    expect(decidedInPast('2026-12-01', now)).toBe(true)
    expect(decidedInPast('2026-12-14T06:00:00Z', now)).toBe(true) // clock drift
    expect(decidedInPast('2026-12-20', now)).toBe(false)
    expect(decidedInPast('not a date', now)).toBe(false)
  })
})
