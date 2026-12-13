import config from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { SITE_SETTINGS_TAG, type ShellSettings, shellSettings } from './siteSettings'

/** Read as a visitor, cached across requests until the Super Admin saves the global. */
export const loadShellSettings = unstable_cache(
  async (): Promise<ShellSettings> => {
    const payload = await getPayload({ config })
    const stored = await payload.findGlobal({
      slug: 'site-settings',
      overrideAccess: false,
      depth: 0,
    })
    return shellSettings(stored)
  },
  ['site-settings-shell'],
  { tags: [SITE_SETTINGS_TAG], revalidate: 3600 },
)
