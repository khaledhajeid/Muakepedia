import { isSafeLinkUrl } from '@/lexical/linkUrl'
import type { SiteSetting } from '@/payload-types'

/** Cache tag of the site settings (src/lib/loadSiteSettings.ts); the global's afterChange hook revalidates it. */
export const SITE_SETTINGS_TAG = 'global:site-settings'

export type Social = {
  platform: NonNullable<SiteSetting['socials']>[number]['platform']
  url: string
}

/** What the site shell shows: only what is set, and only safe links. */
export type ShellSettings = {
  email: string | null
  phone: { display: string; href: string } | null
  address: string | null
  socials: Social[]
  banner: string | null
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/
const PHONE = /^\+?[0-9][0-9 ]{5,19}$/

/**
 * The settings as the shell renders them. Values are re-checked here though the global
 * validates them on save (defence in depth): an email or phone that isn't one is left out,
 * and a social link must be https.
 */
export function shellSettings(stored: Partial<SiteSetting> | null | undefined): ShellSettings {
  const email = text(stored?.contactEmail)
  const phone = text(stored?.phone)
  return {
    email: email && EMAIL.test(email) ? email : null,
    phone:
      phone && PHONE.test(phone)
        ? { display: phone.replace(/\s+/g, ' '), href: `tel:${phone.replace(/\s+/g, '')}` }
        : null,
    address: text(stored?.address),
    socials: (stored?.socials ?? []).flatMap(({ platform, url }) => {
      const href = text(url)
      return href && href.startsWith('https://') && isSafeLinkUrl(href)
        ? [{ platform, url: href }]
        : []
    }),
    banner: stored?.banner?.enabled ? text(stored.banner.text) : null,
  }
}
