import { describe, expect, it } from 'vitest'

import { ar } from '@/i18n/ar'

import { domainIdOf, homeSettings } from './home'

describe('homeSettings', () => {
  it("uses the global's defaults while it has never been saved", () => {
    expect(homeSettings(null)).toEqual({
      title: ar.site.name,
      text: ar.site.description,
      featuredLimit: 6,
      latestLimit: 6,
    })
    expect(homeSettings({ featuredLimit: 0 }).featuredLimit).toBe(6)
  })

  it('uses saved values, within bounds, and falls back for blank text', () => {
    expect(
      homeSettings({
        updatedAt: '2026-12-01',
        heroTitle: '  ',
        heroText: 'نص',
        featuredLimit: 0,
        latestLimit: 99,
      }),
    ).toEqual({ title: ar.site.name, text: 'نص', featuredLimit: 0, latestLimit: 24 })
  })
})

describe('domainIdOf', () => {
  it("reads the first id of a node's path", () => {
    expect(domainIdOf('/3/17/42/')).toBe(3)
    expect(domainIdOf('/3/')).toBe(3)
    expect(domainIdOf(null)).toBeNull()
    expect(domainIdOf('x')).toBeNull()
  })
})
