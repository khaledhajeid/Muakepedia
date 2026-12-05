'use client'

import { createClientFeature } from '@payloadcms/richtext-lexical/client'

import { PasteCleanupPlugin } from './plugin'

export const PasteCleanupClientFeature = createClientFeature({
  plugins: [{ Component: PasteCleanupPlugin, position: 'normal' }],
})
