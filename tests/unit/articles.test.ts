import { describe, expect, it } from 'vitest'

import { ARTICLE_CODE, formatArticleCode } from '@/lib/articleCode'
import { cronAuthorized } from '@/lib/jobsAccess'

describe('formatArticleCode', () => {
  it('pads to six digits and grows past them', () => {
    expect(formatArticleCode(1)).toBe('MAA-000001')
    expect(formatArticleCode(123456)).toBe('MAA-123456')
    expect(formatArticleCode(1234567)).toBe('MAA-1234567')
    expect(formatArticleCode(42)).toMatch(ARTICLE_CODE)
  })

  it('refuses what a sequence never returns', () => {
    for (const n of [0, -1, 1.5, Number.NaN]) expect(() => formatArticleCode(n)).toThrow()
  })
})

describe('cronAuthorized', () => {
  const secret = 'a-very-long-random-secret'

  it('accepts exactly the bearer secret', () => {
    expect(cronAuthorized(`Bearer ${secret}`, secret)).toBe(true)
    expect(cronAuthorized(`Bearer ${secret}x`, secret)).toBe(false)
    expect(cronAuthorized(secret, secret)).toBe(false)
    expect(cronAuthorized(null, secret)).toBe(false)
  })

  it('stays closed without a secret, or with a short one', () => {
    expect(cronAuthorized('Bearer ', '')).toBe(false)
    expect(cronAuthorized('Bearer undefined', undefined)).toBe(false)
    expect(cronAuthorized('Bearer short', 'short')).toBe(false)
  })
})
