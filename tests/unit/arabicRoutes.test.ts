import { describe, expect, it } from 'vitest'

import { arabicRewrites, arabicRoutes } from '@/lib/arabicRoutes'

describe('arabicRewrites', () => {
  it('maps both the raw and percent-encoded Arabic path to the internal route', () => {
    const rewrites = arabicRewrites()
    expect(rewrites).toContainEqual({ source: '/بحث', destination: '/search' })
    expect(rewrites).toContainEqual({ source: '/%D8%A8%D8%AD%D8%AB', destination: '/search' })
  })

  it('maps the pages below an Arabic path too', () => {
    const rewrites = arabicRewrites()
    expect(rewrites).toContainEqual({ source: '/التصنيف/:rest+', destination: '/tree/:rest+' })
    expect(rewrites).toContainEqual({
      source: '/%D8%A7%D9%84%D8%AA%D8%B5%D9%86%D9%8A%D9%81/:rest+',
      destination: '/tree/:rest+',
    })
    expect(rewrites).toContainEqual({ source: '/مقالة/:rest+', destination: '/article/:rest+' })
  })

  it('emits four rewrites per Arabic route: both spellings, itself and below it', () => {
    expect(arabicRewrites()).toHaveLength(arabicRoutes.length * 4)
  })
})
