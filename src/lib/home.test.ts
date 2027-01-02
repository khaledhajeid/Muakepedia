import { describe, expect, it } from 'vitest'

import { ar } from '@/i18n/ar'

import { domainIdOf, homeSettings } from './home'

describe('homeSettings', () => {
  it("uses the global's defaults while it has never been saved", () => {
    expect(homeSettings(null)).toEqual({
      title: ar.home.heroTitle,
      text: ar.site.description,
      featuredLimit: 6,
      latestLimit: 6,
      showIndex: true,
      showNewsletter: true,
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
    ).toEqual({
      title: ar.home.heroTitle,
      text: 'نص',
      featuredLimit: 0,
      latestLimit: 24,
      showIndex: true,
      showNewsletter: true,
    })
  })

  it('hides the A–Z teaser only when a saved global turns it off', () => {
    expect(homeSettings({ showIndex: false }).showIndex).toBe(true)
    expect(homeSettings({ updatedAt: '2026-12-01', showIndex: false }).showIndex).toBe(false)
    expect(homeSettings({ updatedAt: '2026-12-01', showIndex: null }).showIndex).toBe(true)
  })

  it('hides the newsletter block only when a saved global turns it off', () => {
    expect(homeSettings({ showNewsletter: false }).showNewsletter).toBe(true)
    expect(homeSettings({ updatedAt: '2026-12-01', showNewsletter: false }).showNewsletter).toBe(
      false,
    )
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
