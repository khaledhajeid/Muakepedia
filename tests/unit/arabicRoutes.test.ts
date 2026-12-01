import { describe, expect, it } from 'vitest'

import { arabicRewrites, arabicRoutes } from '@/lib/arabicRoutes'

describe('arabicRewrites', () => {
  it('maps both the raw and percent-encoded Arabic path to the internal route', () => {
    const rewrites = arabicRewrites()
    expect(rewrites).toContainEqual({ source: '/بحث', destination: '/search' })
    expect(rewrites).toContainEqual({ source: '/%D8%A8%D8%AD%D8%AB', destination: '/search' })
  })

  it('emits two rewrites per Arabic route', () => {
    expect(arabicRewrites()).toHaveLength(arabicRoutes.length * 2)
  })
})
